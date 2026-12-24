// The parameters half of the browser suite (spec 005 T033). jsdom has no keyboard, no slider and
// no accessibility tree, so what a reader does and hears is checked here:
// - with the keyboard alone, every control is reached, moved, and its result shown (SC-010);
// - the accessibility tree holds each control's name, value and unit (FR-004);
// - a slider sends the browser's `change` once per arrow key and once when it is let go: the
//   event that commits (plan, risk 2);
// - the largest documents the limits allow open and change within a second (SC-003), and as many
//   charts as they allow never freeze the page for longer;
// - a hostile chart, table and sentence, redrawn 24 times, send no request and change nothing
//   outside themselves (FR-016, FR-020).
const timeout = 10_000;

async function open(browser, origin, mode, doc) {
	const context = await browser.newContext();
	const page = await context.newPage();
	const messages = [];
	const dialogs = [];
	page.on("dialog", (dialog) => {
		dialogs.push(dialog.message());
		void dialog.dismiss();
	});
	page.on("console", (message) => {
		// The test server has no icon; everything else a page says is a failure.
		if (message.location().url.endsWith("/favicon.ico")) return;
		if (message.type() === "error" || message.type() === "warning") messages.push(message.text());
	});
	await page.goto(`${origin}/index.html?mode=${mode}&doc=${doc}`);
	await page.waitForFunction(() => window.__ready === true, null, { timeout });
	const error = await page.evaluate(() => window.__error);
	if (error) throw new Error(`${doc}: ${error}`);
	return { context, page, messages, dialogs };
}

/** Collects failures; `equal` compares by JSON. */
function checks(failures, title) {
	return (what, actual, expected) => {
		const [got, wanted] = [JSON.stringify(actual), JSON.stringify(expected)];
		if (got !== wanted) failures.push(`params, ${title}: ${what} is ${got}, not ${wanted}`);
	};
}

const text = (page, selector) =>
	page.evaluate((s) => document.querySelector(s)?.textContent, selector);
const focused = (page) => page.evaluate(() => document.activeElement?.getAttribute("name"));

async function kineticEnergy(browser, origin, failures) {
	const { context, page, messages } = await open(browser, origin, "params", "fixture");
	const equal = checks(failures, "kinetic energy");
	await page.evaluate(() => {
		window.__events = { input: 0, change: 0 };
		for (const type of ["input", "change"]) {
			document
				.querySelector('[name="speed"]')
				?.addEventListener(type, () => window.__events[type]++);
		}
	});
	const events = () => page.evaluate(() => window.__events);
	equal(
		"the metric at the defaults",
		await text(page, ".playmd-metric"),
		"Kinetic energy 166.7 kJ",
	);
	await page.keyboard.press("Tab");
	equal("the first control reached with Tab", await focused(page), "speed");
	for (let press = 0; press < 6; press++) await page.keyboard.press("ArrowRight");
	equal("the events of 6 arrow keys", await events(), { input: 6, change: 6 });
	const at90 = "Kinetic energy 375 kJ 166.7 +208.3";
	equal("the metric at 90", await text(page, ".playmd-metric"), at90);

	// A drag: many moves, one release.
	const box = await page.locator('[name="speed"]').boundingBox();
	const y = box.y + box.height / 2;
	await page.mouse.move(box.x + box.width * 0.75, y);
	await page.mouse.down();
	for (const part of [0.6, 0.4, 0.2]) await page.mouse.move(box.x + box.width * part, y);
	const during = await events();
	equal("the change events during a drag", during.change, 6);
	if (during.input < 8) failures.push(`params: a drag sent ${during.input - 6} input events`);
	const dragged = await text(page, ".playmd-metric");
	if (dragged === at90) failures.push("params: the metric did not follow the drag");
	await page.mouse.up();
	equal("the change events after the release", (await events()).change, 7);
	equal("console messages", messages, []);
	await context.close();
}

async function everyControl(browser, origin, failures) {
	const { context, page, messages } = await open(browser, origin, "params", "every-control");
	const equal = checks(failures, "every control");
	const keys = [
		["speed", ["End"]],
		["mass", ["Control+A", "2", ".", "5"]],
		["metal", ["ArrowDown"]],
		["on", ["Space"]],
		["label", ["End", "b"]],
	];
	for (const [name, presses] of keys) {
		await page.keyboard.press("Tab");
		equal("the next control reached with Tab", await focused(page), name);
		for (const press of presses) await page.keyboard.press(press);
	}
	equal("the sentence after the keys", await text(page, "#stage p"), "120|2.5|gold|false|ab");

	const session = await context.newCDPSession(page);
	const { nodes } = await session.send("Accessibility.getFullAXTree");
	const roles = new Set(["slider", "spinbutton", "combobox", "checkbox", "textbox"]);
	const heard = nodes
		.filter((node) => !node.ignored && roles.has(node.role?.value))
		.map((node) => {
			const property = (name) => node.properties?.find((entry) => entry.name === name)?.value.value;
			const spoken = property("checked") ?? node.value?.value;
			return `${node.role.value}, ${node.name?.value}: ${spoken}`;
		})
		.sort();
	equal("the accessibility tree", heard, [
		"checkbox, on: false",
		"combobox, metal: gold",
		"slider, speed (km/h): 120",
		"spinbutton, mass (kg): 2.5",
		"textbox, label: ab",
	]);
	// Chrome's protocol leaves `aria-valuetext` out of the tree, for an ARIA slider too, so the
	// attribute is read from the page.
	const spokenText = await page.evaluate(() =>
		document.querySelector('[name="speed"]')?.getAttribute("aria-valuetext"),
	);
	equal("the text of the slider's value", spokenText, "120 km/h");
	equal("console messages", messages, []);
	await context.close();
}

/**
 * The largest documents that fill the budget of one pass (SC-003): each opens, and answers each
 * of 5 moves of its slider, within a second, layout included.
 */
async function worstDocuments(browser, origin, failures) {
	const limitMs = 1_000;
	const documents = [
		["bindings", 5_000],
		["metrics", 1_666],
		["tables", 2],
		["plainTables", 3],
		["rounding", 16],
		["arrays", 5_000],
	];
	for (const [doc, count] of documents) {
		const { context, page } = await open(browser, origin, "params-cost", `${doc}&count=${count}`);
		const { openMs, changeMs, shown, failed } = await page.evaluate(() => window.__result);
		const [first, ...later] = changeMs.map((ms) => Math.round(ms));
		const median = later.toSorted((a, b) => a - b)[later.length >> 1];
		console.log(
			`params, ${count} ${doc} (${shown} shown, ${failed} past the budget): open ${Math.round(openMs)} ms, first change ${first} ms, later ${median} ms`,
		);
		if (shown === 0) failures.push(`params: ${count} ${doc} show no value`);
		if (Math.max(openMs, ...changeMs) > limitMs) {
			failures.push(`params: ${count} ${doc} kept the page busy for over ${limitMs} ms`);
		}
		await context.close();
	}
}

/** Text that asks for /hit?params-… wherever a page reads it as markup, moved and redrawn. */
async function hostileRedraws(browser, origin, failures, hits) {
	const clean = await open(browser, origin, "none", "none");
	const baseline = await clean.page.evaluate(() => window.snapshot());
	await clean.context.close();

	hits.length = 0;
	const { context, page, messages, dialogs } = await open(browser, origin, "params", "hostile");
	const equal = checks(failures, "hostile document");
	const picture = () =>
		page.evaluate(() => document.querySelector('[data-kind="chart"] svg')?.outerHTML);
	await page.waitForFunction(() => document.querySelectorAll("#stage svg").length === 2, null, {
		timeout,
	});
	const pictures = [await picture()];
	/** Waits until the first chart is another picture than the last one kept. */
	const redrawn = async () => {
		await page.waitForFunction(
			(last) => {
				const svg = document.querySelector('[data-kind="chart"] svg');
				return svg && svg.outerHTML !== last;
			},
			pictures.at(-1),
			{ timeout },
		);
		pictures.push(await picture());
	};

	await page.focus('[name="n"]');
	for (let press = 0; press < 20; press++) {
		await page.keyboard.press("ArrowRight");
		await redrawn();
	}
	const options = await page.evaluate(
		() => document.querySelector('[name="t"]')?.querySelectorAll("option").length,
	);
	equal("the options of t", options, 5);
	for (let index = 1; index < options; index++) {
		await page.selectOption('[name="t"]', { index });
		await redrawn();
	}
	equal("the different pictures", new Set(pictures).size, 25);
	for (const element of await page.$$("#stage svg, #stage svg *")) {
		// `defs` and hidden parts have no box to point at: Playwright refuses them.
		await element.hover({ force: true, timeout: 1_000 }).catch(() => undefined);
	}
	await page.waitForTimeout(500);

	const live = "img, script, iframe, a, image, foreignObject, object, embed";
	const found = await page.evaluate(
		(selector) => [...document.querySelectorAll(`#stage :is(${selector})`)].map((e) => e.tagName),
		live,
	);
	equal("the elements markup in a text made", found, []);
	const shown = await text(page, "#stage");
	for (const markup of [
		"<script>fetch('/hit?params-script')</script>",
		"<img src=/hit?params-img",
	]) {
		if (!shown.includes(markup)) failures.push(`params, hostile document: no text ${markup}`);
	}
	const second = await page.evaluate(
		() => document.querySelectorAll('[data-kind="chart"]')[1]?.textContent,
	);
	if (!second?.includes("image://")) {
		failures.push(`params, hostile document: the image symbol is not refused: ${second}`);
	}
	equal("the page around the document", await page.evaluate(() => window.snapshot()), baseline);
	equal("requests", hits, []);
	equal("dialogs", dialogs, []);
	equal("console messages", messages, []);
	await context.close();
}

/**
 * 50 moves in quick succession while a chart redraws: from the reader's key until the page is painted
 * with the metric and the sentence for the slider's value (SC-004).
 */
async function quickMoves(browser, origin, failures) {
	const [moves, limitMs, share] = [50, 100, 0.95];
	const { context, page, messages } = await open(browser, origin, "params", "busy");
	const equal = checks(failures, "quick moves");
	await page.waitForFunction(() => document.querySelectorAll("#stage svg").length === 2, null, {
		timeout,
	});
	await page.evaluate(() => {
		const slider = document.querySelector('[name="speed"]');
		const textOf = (selector, start) =>
			[...document.querySelectorAll(selector)]
				.map((element) => element.textContent)
				.find((text) => text.startsWith(start)) ?? "";
		window.__latencies = [];
		window.__behind = [];
		slider.addEventListener("input", (event) => {
			// The browser stamps the event when the key goes down, also while the page is busy.
			requestAnimationFrame(() =>
				setTimeout(() => {
					window.__latencies.push(performance.now() - event.timeStamp);
					const speed = Number(slider.value);
					const energy = String(Number(((0.5 * 1200 * (speed / 3.6) ** 2) / 1000).toPrecision(4)));
					const sentence = textOf("#stage p", "At twice");
					const metric = textOf(".playmd-metric", "Kinetic");
					const isThere =
						sentence.startsWith(`At twice the speed, ${speed * 2} km/h`) &&
						metric.startsWith(`Kinetic energy ${energy} kJ`);
					if (!isThere) window.__behind.push(`${speed}: ${sentence.slice(0, 40)} ${metric}`);
				}),
			);
		});
	});
	await page.focus('[name="speed"]');
	// From 60 up to 120, down to 0, and up again: every key is a move.
	for (let move = 0; move < moves; move++) {
		await page.keyboard.press(move >= 12 && move < 36 ? "ArrowLeft" : "ArrowRight");
	}
	await page.waitForFunction((count) => window.__latencies.length === count, moves, { timeout });
	const latencies = (await page.evaluate(() => window.__latencies)).sort((a, b) => a - b);
	const inTime = latencies.filter((ms) => ms <= limitMs).length;
	console.log(
		`params, ${moves} quick moves: ${inTime} painted within ${limitMs} ms, median ${Math.round(latencies[moves >> 1])} ms, slowest ${Math.round(latencies.at(-1))} ms`,
	);
	if (inTime < moves * share) {
		failures.push(`params: only ${inTime} of ${moves} moves were painted within ${limitMs} ms`);
	}
	equal("the paints that were behind the slider", await page.evaluate(() => window.__behind), []);
	// The chart ends on the last value: 499 * 70 = 34,930, and at 75 the axis would end at 40,000.
	const axisEnds = () => {
		const { textContent } = document.querySelectorAll("#stage svg")[1];
		return textContent.includes("35,000") && !textContent.includes("40,000");
	};
	await page.waitForFunction(axisEnds, null, { timeout });
	await page.waitForTimeout(500);
	equal("the chart is the one for the last value", await page.evaluate(axisEnds), true);
	equal("console messages", messages, []);
	await context.close();
}

/** A chart follows a move within a second too, at any size the limits let it draw (SC-003). */
async function redraws(browser, origin, failures) {
	const limitMs = 1_000;
	for (const type of ["line", "bar", "scatter"]) {
		// 5,000 points of a line with its ghost are more than the 2,000,000 characters core seals.
		for (const count of [100, 1_000, 3_000]) {
			const query = `${type}&count=${count}`;
			const { context, page } = await open(browser, origin, "params-redraw", query);
			const { changeMs, characters } = await page.evaluate(() => window.__result);
			const median = changeMs.toSorted((a, b) => a - b)[changeMs.length >> 1];
			console.log(
				`params, ${type} of ${count} points redrawn: ${Math.round(median)} ms, ${characters} characters`,
			);
			if (median > limitMs) {
				failures.push(`params: a ${type} of ${count} points took over ${limitMs} ms to redraw`);
			}
			await context.close();
		}
	}
}

/**
 * As many charts as a document's steps pay for (SC-003): the page may need longer than a second for all
 * of them, but answers the reader within a second all the while.
 */
async function manyCharts(browser, origin, failures) {
	const limitMs = 1_000;
	for (const [doc, count] of [
		["small", 120],
		["slow", 12],
	]) {
		const query = `${doc}&count=${count}`;
		const { context, page } = await open(browser, origin, "params-charts", query);
		const { opened, moved, shown } = await page.evaluate(() => window.__result);
		const said = ({ totalMs, freezeMs }) =>
			`all in ${Math.round(totalMs)} ms, longest freeze ${Math.round(freezeMs)} ms`;
		console.log(
			`params, ${count} ${doc} charts (${shown} shown): opened ${said(opened)}; moved ${said(moved)}`,
		);
		if (shown === 0) failures.push(`params: ${count} ${doc} charts show no picture`);
		if (Math.max(opened.freezeMs, moved.freezeMs) > limitMs) {
			failures.push(`params: ${count} ${doc} charts froze the page for over ${limitMs} ms`);
		}
		await context.close();
	}
}

export async function runParamsSuite({ browser, origin, hits }) {
	const failures = [];
	const cases = [
		kineticEnergy,
		everyControl,
		hostileRedraws,
		quickMoves,
		worstDocuments,
		redraws,
		manyCharts,
	];
	// One page after the other: a page that is not in front gets no key.
	for (const run of cases) {
		try {
			await run(browser, origin, failures, hits);
		} catch (error) {
			// Fail closed: a case that could not run is a failure, never a pass.
			failures.push(`params, ${run.name}: ${error}`);
		}
	}
	return failures;
}
