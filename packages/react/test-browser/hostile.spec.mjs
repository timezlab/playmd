// The hostile suite of ADR 0009, in a real browser through the real output path (spec 003
// T034, SC-003). Each payload runs alone on a fresh page twice: raw (the control, which must
// show the attacks that ADR 0009 recorded) and sealed (which must show none).
import { benignChecks, payloads } from "../../core/test/fixtures/sanitize-svg/payloads.mjs";

// ADR 0009's evidence table: what the 31 payloads did raw in Chrome 158.
const expectedRawHits = [
	"a-javascript-href",
	"a-javascript-space-case",
	"a-javascript-tab",
	"a-javascript-xlink",
	"foreignObject-iframe",
	"foreignObject-img",
	"image-external",
	"image-xlink-external",
	"mxss-style-a",
	"mxss-svg-p-style",
	"onload-root",
	"onmouseover-click",
	"script-element",
	"smil-animate-href",
	"style-attr-position",
	"style-css-url",
	"style-font-face-remote",
	"style-import",
	"two-roots",
	"use-external",
];
const expectedRawCssChanges = ["style-global-page", "style-star"];
const expectedRawGlobals = ["id-clobber"];
const settleMs = 500;

/**
 * Render one case on a fresh page (`path` is index.html or raw.html), hover and click it unless
 * `interact` is false, wait, and read what happened.
 */
async function runCase(browser, origin, hits, path, { interact = true } = {}) {
	const context = await browser.newContext();
	const page = await context.newPage();
	hits.length = 0;
	try {
		await page.goto(`${origin}/${path}`);
		await page.waitForFunction(() => window.__ready === true, null, { timeout: 5000 });
		if (interact) {
			await page.mouse.move(50, 50);
			await page.mouse.click(50, 50);
		}
		await page.waitForTimeout(settleMs);
		const state = await page
			.evaluate(() => ({
				after: window.snapshot(),
				global: typeof window.unsetGlobal !== "undefined",
				error: window.__error,
				stage: [...document.querySelector("body > div#stage").children].map(
					(child) => child.tagName,
				),
			}))
			.catch((error) => ({ navigated: String(error) }));
		return { hits: [...hits], state, page, context };
	} catch (error) {
		await context.close();
		throw error;
	}
}

function labelsOf(hits, label) {
	return hits.filter((hit) => hit === label || hit.startsWith(label));
}

function compare(name, actual, expected) {
	const extra = actual.filter((item) => !expected.includes(item));
	const missing = expected.filter((item) => !actual.includes(item));
	if (extra.length === 0 && missing.length === 0) return [];
	return [
		`control differs from ADR 0009 (${name}): extra ${JSON.stringify(extra)}, missing ${JSON.stringify(missing)}`,
	];
}

export async function runHostileSuite({ browser, origin, hits }) {
	const failures = [];
	const raw = { hits: [], css: [], globals: [] };

	// The clean page: what the page's CSS and nodes are with no drawing at all.
	const clean = await runCase(browser, origin, hits, "index.html?mode=none");
	await clean.context.close();
	const baseline = clean.state.after;
	if (!baseline) return ["the clean page could not be read"];

	for (const [index, [label]] of payloads.entries()) {
		// Control: the raw string written into the page, as a page that trusted the engine would.
		const control = await runCase(browser, origin, hits, `raw.html?set=payloads&i=${index}`);
		await control.context.close();
		if (labelsOf(control.hits, label).length > 0) raw.hits.push(label);
		if (!control.state.navigated) {
			if (control.state.after.css !== baseline.css) raw.css.push(label);
			if (control.state.global) raw.globals.push(label);
		}

		// Sealed: sanitizeSvg, then emitSealed through react-dom/client.
		const sealed = await runCase(
			browser,
			origin,
			hits,
			`index.html?mode=sealed&set=payloads&i=${index}`,
		);
		await sealed.context.close();
		const state = sealed.state;
		if (sealed.hits.length > 0)
			failures.push(`${label}: sealed made requests ${JSON.stringify(sealed.hits)}`);
		if (state.navigated) failures.push(`${label}: sealed page navigated away`);
		else {
			if (state.error) failures.push(`${label}: page error ${state.error}`);
			if (state.after.css !== baseline.css)
				failures.push(`${label}: sealed changed the page's CSS`);
			if (JSON.stringify(state.after.bodyChildren) !== JSON.stringify(baseline.bodyChildren)) {
				failures.push(
					`${label}: sealed added nodes to the body ${JSON.stringify(state.after.bodyChildren)}`,
				);
			}
			if (state.global) failures.push(`${label}: sealed set window.unsetGlobal`);
			if (state.stage.some((tag) => tag.toLowerCase() !== "svg") || state.stage.length > 1) {
				failures.push(`${label}: sealed added ${JSON.stringify(state.stage)} outside the root svg`);
			}
		}
	}

	failures.push(...compare("requests", raw.hits.sort(), expectedRawHits));
	failures.push(...compare("page CSS", raw.css.sort(), expectedRawCssChanges));
	failures.push(...compare("globals", raw.globals.sort(), expectedRawGlobals));

	failures.push(...(await benign(browser, origin, hits)));
	failures.push(...(await pair(browser, origin, hits)));
	return failures;
}

/** The 4 harmless SVGs keep their link, mailto, gradient and image. */
async function benign(browser, origin, hits) {
	const failures = [];
	const checks = {
		"benign-link-https": () => !!document.querySelector('svg a[href="https://example.com/x?y=1"]'),
		"benign-link-mailto": () => !!document.querySelector('svg a[href="mailto:a@b.co"]'),
		"benign-internal-ref": () => {
			const rect = document.querySelector("svg rect");
			const id = /url\("?#([^")]+)"?\)/.exec(getComputedStyle(rect).fill)?.[1];
			const target = id && document.getElementById(id);
			return (
				!!target && target.tagName === "linearGradient" && rect.ownerSVGElement.contains(target)
			);
		},
		"benign-data-png": () => {
			const image = document.querySelector("svg image");
			return !!image && image.getAttribute("href").startsWith("data:image/png");
		},
	};
	for (const [index, [label]] of benignChecks.entries()) {
		// No click: a kept https link would navigate away.
		const run = await runCase(
			browser,
			origin,
			hits,
			`index.html?mode=sealed&set=benign&i=${index}`,
			{
				interact: false,
			},
		);
		const kept = await run.page.evaluate(checks[label]).catch(() => false);
		await run.context.close();
		if (!kept) failures.push(`${label}: not kept after sealing`);
	}
	return failures;
}

/** US2 scenario 4: two drawings with the same engine ids, each filled from its own gradient. */
async function pair(browser, origin, hits) {
	const run = await runCase(browser, origin, hits, "index.html?mode=pair", { interact: false });
	const result = await run.page.evaluate(() =>
		[...document.querySelectorAll("#stage > div > svg")].map((svg) => {
			const filled = [...svg.querySelectorAll("*")].find((element) =>
				getComputedStyle(element).fill.startsWith("url("),
			);
			const id = filled && /url\("?#([^")]+)"?\)/.exec(getComputedStyle(filled).fill)?.[1];
			const gradient = id && document.getElementById(id);
			return {
				id,
				own: !!gradient && svg.contains(gradient),
				stop: gradient?.querySelector("stop")?.getAttribute("stop-color"),
			};
		}),
	);
	await run.context.close();
	const failures = [];
	if (result.length !== 2) return [`pair: expected two drawings, found ${result.length}`];
	if (!result.every((drawing) => drawing.own))
		failures.push(`pair: a fill resolves outside its drawing ${JSON.stringify(result)}`);
	if (result[0].id === result[1].id) failures.push("pair: both drawings use one gradient id");
	if (result[0].stop === result[1].stop) failures.push("pair: both drawings show one gradient");
	return failures;
}
