// The /params page of the docs app as a reader gets it (spec 005 T052):
// - the HTML, with no script run: each control at its default, every result, both tables and one
//   sealed svg for the chart (FR-028);
// - in Chromium: results follow the keyboard, a reload and a router refresh keep them, a link to a
//   heading still works, and Back does not walk through the values (SC-001, FR-026);
// - no message about hydration, with and without values in the address (SC-006);
// - no code of ECharts before the first picture that needs it (FR-030).
const timeoutMs = 10_000;
const settleMs = 500;
const atDefaults = "Kinetic energy 166.7 kJ";
const at90 = "Kinetic energy 375 kJ 166.7 +208.3";

export function checkParamsHtml(page) {
	const failures = [];
	const expect = (condition, message) => {
		if (!condition) failures.push(`/params, HTML: ${message}`);
	};
	// The page's scripts hold the document too, as data for the browser.
	const html = page.replaceAll(/<script[\s\S]*?<\/script>/g, "");
	const text = html.replaceAll(/<svg[\s\S]*?<\/svg>/g, "").replaceAll(/<[^>]+>/g, "");
	for (const [name, value] of [
		["speed", "60"],
		["mass", "1200"],
	]) {
		const input = new RegExp(`<input[^>]*name="${name}"[^>]*>`).exec(html)?.[0] ?? "";
		expect(input.includes(` value="${value}"`), `the control ${name} is not at ${value}: ${input}`);
	}
	expect(/<option[^>]*selected=""[^>]*>2025</.test(html), "the select year is not at 2025");
	for (const shown of [atDefaults, "120 km/h, the energy", "Revenue in 2025 245.3"]) {
		expect(text.includes(shown), `no text "${shown}"`);
	}
	const tables = html.split('<table class="playmd-table">').length - 1;
	expect(tables === 2, `${tables} tables, expected 2`);
	for (const cell of ["41.67", "666.7", "120.5", "South"]) {
		expect(html.includes(`<td>${cell}</td>`), `no table cell ${cell}`);
	}
	const charts = html.split('<div class="playmd-block" data-kind="chart">').slice(1);
	expect(
		charts.length === 1 && charts[0].startsWith("<svg"),
		`${charts.length} charts, expected 1 svg`,
	);
	expect(!/playmd-(value-)?error|playmd-fallback|\{\{/.test(html), "an error, a source box or {{");
	return failures;
}

/** Every script the page asked for, as text. */
export function collectScripts(page) {
	const waiting = [];
	page.on("response", (response) => {
		if (response.request().resourceType() !== "script") return;
		waiting.push(response.text().then((text) => ({ url: response.url(), text })));
	});
	return async () => (await Promise.allSettled(waiting)).flatMap((entry) => entry.value ?? []);
}

/** What `read` gives once `accepts` takes it, or the last thing it gave. */
async function until(read, accepts) {
	const deadline = Date.now() + timeoutMs;
	for (;;) {
		const now = await read();
		if (accepts(now) || Date.now() > deadline) return now;
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
}

export async function checkParamsBrowser(browser, origin, echartsSignature) {
	const failures = [];
	const equal = (what, actual, expected) => {
		const [got, wanted] = [JSON.stringify(actual), JSON.stringify(expected)];
		if (got !== wanted) failures.push(`/params, browser: ${what} is ${got}, not ${wanted}`);
	};
	// Low enough that the last heading can be scrolled to the top.
	const context = await browser.newContext({ viewport: { width: 800, height: 240 } });
	const page = await context.newPage();
	const messages = [];
	const listen = (to) => {
		to.on("console", (message) => {
			// The app has no icon; everything else a page says is a failure.
			if (message.location().url.endsWith("/favicon.ico")) return;
			if (["error", "warning"].includes(message.type())) messages.push(message.text());
		});
		to.on("pageerror", (error) => messages.push(String(error)));
	};
	listen(page);
	const scripts = collectScripts(page);
	const echartsScripts = async () =>
		(await scripts()).filter(({ text }) => text.includes(echartsSignature)).length;

	const metric = () => page.locator(".playmd-metric").first().textContent();
	const address = () => page.evaluate(() => location.hash);
	const untilAddress = (hash) => until(address, (now) => now === hash);
	const press = async (name, key, times = 1) => {
		await page.focus(`[name="${name}"]`);
		for (let count = 0; count < times; count++) await page.keyboard.press(key);
	};
	/** The lines of the chart. Not its HTML: a browser writes a style that React set in its own way. */
	const picture = () =>
		page.evaluate(() =>
			[...document.querySelectorAll('[data-kind="chart"] svg path')]
				.map((path) => path.getAttribute("d"))
				.join(),
		);
	/** At the top of the window, or a little below it where the page ends. */
	const isHeadingOnTop = (of) =>
		of.evaluate(() => {
			const { top } = document.getElementById("data").getBoundingClientRect();
			return top > -1 && top < 20;
		});

	await page.goto(`${origin}/params`, { waitUntil: "networkidle" });
	const entries = await page.evaluate(() => history.length);
	equal("the metric of a page just opened", await metric(), atDefaults);
	const opened = await picture();
	await press("speed", "ArrowRight", 6);
	equal("the metric at 90 km/h", await metric(), at90);
	equal("the address after the release", await untilAddress("#p.speed=90"), "#p.speed=90");
	if ((await scripts()).length === 0) failures.push("/params: no script was seen");
	equal("the scripts with ECharts before a chart changes", await echartsScripts(), 0);

	await press("mass", "ArrowRight");
	const redrawn = await until(picture, (now) => now !== opened);
	equal("the chart follows the mass", redrawn !== opened, true);
	if ((await echartsScripts()) === 0) failures.push("/params: no script with ECharts was seen");
	await press("mass", "ArrowLeft");
	equal("the chart back at the default is the server's", (await picture()) === opened, true);
	await untilAddress("#p.speed=90");
	equal("the history entries", await page.evaluate(() => history.length), entries);

	// Next.js writes the address it knows when its router refreshes. Before the reload, after which it
	// knows the new one in any case; and after the last write that may still wait, which would hide it.
	await page.waitForTimeout(settleMs);
	const refreshed = page.waitForResponse((response) => response.url().includes("_rsc="));
	await page.evaluate(() => window.next.router.refresh());
	await (await refreshed).finished();
	await page.waitForTimeout(settleMs);
	equal("the address after a router refresh", await address(), "#p.speed=90");
	equal("the metric after a router refresh", await metric(), at90);

	await page.reload({ waitUntil: "networkidle" });
	equal("the metric after a reload", await metric(), at90);

	// What a click on a link to a heading does.
	await page.evaluate(() => {
		location.hash = "data";
	});
	const both = "#data&p.speed=90";
	equal("the address after a link to a heading", await untilAddress(both), both);
	equal("the metric after a link to a heading", await metric(), at90);
	equal("the heading is on top after its link", await isHeadingOnTop(page), true);
	await page.goBack();
	equal("the address after Back", await untilAddress("#p.speed=90"), "#p.speed=90");
	equal("the metric after Back", await metric(), at90);
	await page.close();

	const second = await context.newPage();
	listen(second);
	await second.goto(`${origin}/params#data&p.speed=30&p.mass=99999`, { waitUntil: "networkidle" });
	equal(
		"the metric of a link with a value out of range",
		await second.locator(".playmd-metric").first().textContent(),
		"Kinetic energy 41.67 kJ 166.7 -125",
	);
	equal("the heading a link names is on top", await isHeadingOnTop(second), true);
	equal("console messages", messages, []);
	await context.close();
	return failures;
}
