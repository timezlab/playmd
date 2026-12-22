// The diagram half of the browser suite (spec 004 T042, T043; research R6). Each case runs on a
// fresh page with the engines' browser builds:
// - hostile blocks of each fixture, every element hovered and clicked: 0 requests, 0 dialogs,
//   no change outside the pictures, markup in labels shown as text (SC-003, FR-017);
// - the Graphviz, D2 and ECharts corpus drawn in the browser equals the stored corpus that
//   Node drew, byte for byte (SC-006 with the browser builds);
// - Mermaid's corpus: the sealer's report equals dropped.json, every label is SVG text, no
//   foreignObject, and the themes differ (SC-004, FR-011, FR-013);
// - each pathological block settles, drawn or not, within the host's time limit (SC-008).
// PLAYMD_DIFF_DIR=<folder> keeps each browser drawing that differs from the stored corpus.
// PLAYMD_WRITE_MERMAID_CORPUS=1 rewrites Mermaid's corpus and dropped.json for review instead
// of comparing them.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeCorpusFiles } from "../../core/test/fixtures/write-corpus.mjs";

const fixturesOf = (name) =>
	fileURLToPath(new URL(`../../plugin-${name}/test/fixtures/`, import.meta.url));
// The host's default draw time limit (data-model.md HostOptions.drawTimeoutMs).
const hostLimitMs = 15_000;
// Parsing, sealing and the React commit around the draw.
const renderMarginMs = 2_000;
// The first D2 draw in a page fetches and starts its 17 MB engine.
const pageTimeoutMs = 120_000;
const settleMs = 500;
// Past the host's limit, how long a pathological page is given before it counts as stuck.
const pathologicalSlackMs = 10_000;

// Markup that the hostile labels hold, which must show as text and do nothing.
const markupShownAsText = {
	graphviz: ["<script>alert(1)</script>", "<style>body{background:red}</style>"],
	d2: ["<script>alert(1)</script>", "<style>body{background:red}</style>"],
	echarts: ["<script>alert(1)</script>", "<style>body{background:red}</style>"],
	mermaid: ["<script>alert(1)</script>"],
};

// Labels each valid Mermaid block must show as SVG text (FR-011), in fixture order.
const mermaidLabels = [
	["Parse", "Resolve", "Drawn here?", "Seal", "Fallback", "yes", "no"],
	["Reader", "Server", "request", "sealed picture"],
	["Host", "Plugin", "draws through", "+side"],
	["pending", "ready", "drawn", "fallback"],
	["Source", "Box", "Picture"],
];

async function open(browser, origin, hits, query, { timeoutMs = pageTimeoutMs } = {}) {
	const context = await browser.newContext();
	const page = await context.newPage();
	const dialogs = [];
	page.on("dialog", (dialog) => {
		dialogs.push(dialog.message());
		void dialog.dismiss();
	});
	hits.length = 0;
	await page.goto(`${origin}/index.html?${query}`);
	const settled = await page
		.waitForFunction(() => window.__ready === true, null, { timeout: timeoutMs })
		.then(
			() => true,
			() => false,
		);
	// An engine that blocks the page's thread never lets it settle: a failure, not a crash.
	if (!settled) return { context, page, dialogs, error: `did not settle within ${timeoutMs} ms` };
	const { result, error } = await page.evaluate(() => ({
		result: window.__result,
		error: window.__error,
	}));
	return { context, page, dialogs, result, error };
}

/** Hovers and clicks every element of every picture; one that cannot be reached is skipped. */
async function touchEverything(page) {
	const elements = await page.$$("#stage svg, #stage svg *");
	for (const element of elements) {
		// `defs`, `style` and hidden parts have no box to point at: Playwright refuses them.
		await element.hover({ force: true, timeout: 1_000 }).catch(() => undefined);
		await element.click({ force: true, timeout: 1_000, noWaitAfter: true }).catch(() => undefined);
	}
	return elements.length;
}

async function hostile(browser, origin, hits, baseline) {
	const failures = [];
	const cases = [
		["graphviz", "hostile"],
		["d2", "hostile"],
		["echarts", "hostile"],
		["echarts", "refused"],
		["mermaid", "hostile"],
	];
	for (const [name, sectionName] of cases) {
		const label = `${name} ${sectionName}`;
		const run = await open(
			browser,
			origin,
			hits,
			`mode=diagram&fixture=${name}&section=${sectionName}`,
		);
		try {
			if (run.error) failures.push(`${label}: page error ${run.error}`);
			const touched = await touchEverything(run.page);
			await run.page.waitForTimeout(settleMs);
			const state = await run.page
				.evaluate(() => ({
					after: window.snapshot(),
					text: document.querySelector("body > div#stage").textContent,
					pictures: document.querySelectorAll("#stage svg").length,
				}))
				.catch((error) => ({ navigated: String(error) }));
			if (hits.length > 0) failures.push(`${label}: made requests ${JSON.stringify(hits)}`);
			if (run.dialogs.length > 0)
				failures.push(`${label}: opened dialogs ${JSON.stringify(run.dialogs)}`);
			if (state.navigated) {
				failures.push(`${label}: the page navigated away`);
				continue;
			}
			if (state.after.css !== baseline.css) failures.push(`${label}: changed the page's CSS`);
			if (JSON.stringify(state.after.bodyChildren) !== JSON.stringify(baseline.bodyChildren)) {
				failures.push(
					`${label}: added nodes to the body ${JSON.stringify(state.after.bodyChildren)}`,
				);
			}
			if (sectionName === "hostile") {
				if (state.pictures === 0) failures.push(`${label}: nothing was drawn`);
				for (const markup of markupShownAsText[name]) {
					if (!state.text.includes(markup))
						failures.push(`${label}: ${markup} is not shown as text`);
				}
			}
			console.log(
				`${label}: ${state.pictures} picture(s), ${touched} elements hovered and clicked`,
			);
		} finally {
			await run.context.close();
		}
	}
	return failures;
}

function storedCorpus(name) {
	const corpus = join(fixturesOf(name), "corpus");
	return Object.fromEntries(
		readdirSync(corpus)
			.filter((file) => file.endsWith(".svg"))
			// A checkout with `core.autocrlf` turns the stored LF into CRLF.
			.map((file) => [file, readFileSync(join(corpus, file), "utf8").replaceAll("\r\n", "\n")]),
	);
}

// ECharts lays out text from measured widths: Node estimates them, a browser measures the real
// font, so boxes around titles and legends differ by a few pixels (spec 004 SC-006, the
// exception the user approved on 2026-12-11). Its drawings are compared with every number set
// aside, digits of colour codes included: the same elements, attributes and words, in the same
// order. Its colours are checked in Node, by echarts.test.ts.
const comparedAs = {
	graphviz: (svg) => svg,
	d2: (svg) => svg,
	echarts: (svg) => svg?.replace(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g, "#"),
};

/** SC-006: the browser builds draw what Node drew. */
async function sameAsServer(browser, origin, hits) {
	const failures = [];
	for (const name of ["graphviz", "d2", "echarts"]) {
		const run = await open(browser, origin, hits, `mode=corpus&fixture=${name}`);
		await run.context.close();
		if (run.error) {
			failures.push(`${name} corpus: page error ${run.error}`);
			continue;
		}
		const stored = storedCorpus(name);
		const drawn = run.result.files;
		const names = Object.keys(drawn).sort();
		if (JSON.stringify(names) !== JSON.stringify(Object.keys(stored).sort())) {
			failures.push(`${name} corpus: the browser drew ${JSON.stringify(names)}`);
		}
		for (const file of names) {
			if (comparedAs[name](drawn[file]) !== comparedAs[name](stored[file])) {
				failures.push(`${name} ${file}: the browser build drew a different SVG than Node`);
				// PLAYMD_DIFF_DIR keeps the browser's version, to compare with the stored file.
				const diffDir = process.env.PLAYMD_DIFF_DIR;
				if (diffDir) writeFileSync(join(diffDir, `${name}-${file}`), drawn[file] ?? "");
			}
		}
		console.log(`${name}: ${names.length} browser drawings compared with the stored corpus`);
	}
	return failures;
}

/** T043: Mermaid's corpus, drawn only here. */
async function mermaidCorpus(browser, origin, hits) {
	const run = await open(browser, origin, hits, "mode=corpus&fixture=mermaid");
	await run.context.close();
	if (run.error) return [`mermaid corpus: page error ${run.error}`];
	const { files, dropped, svgs } = run.result;
	const fixtures = fixturesOf("mermaid");
	if (process.env.PLAYMD_WRITE_MERMAID_CORPUS === "1") {
		writeCorpusFiles(files, dropped, fixtures);
		return ["mermaid corpus: rewritten for review; run again without PLAYMD_WRITE_MERMAID_CORPUS"];
	}
	const failures = [];
	const approved = JSON.parse(readFileSync(join(fixtures, "dropped.json"), "utf8"));
	if (JSON.stringify(dropped) !== JSON.stringify(approved)) {
		failures.push(
			`mermaid corpus: the sealer's report differs from dropped.json: ${JSON.stringify(dropped)}`,
		);
	}
	for (const [file, svg] of Object.entries(svgs)) {
		if (svg.foreignObjects > 0)
			failures.push(`mermaid ${file}: ${svg.foreignObjects} foreignObject`);
	}
	for (const theme of ["light", "dark"]) {
		mermaidLabels.forEach((labels, index) => {
			const file = `valid-${index + 1}-${theme}.svg`;
			const shown = svgs[file]?.labels.join("\n") ?? "";
			for (const label of labels) {
				if (!shown.includes(label))
					failures.push(`mermaid ${file}: label "${label}" is not SVG text`);
			}
		});
	}
	// FR-013: the theme reaches Mermaid: colours differ, and the font is the theme's.
	for (let index = 1; index <= mermaidLabels.length; index++) {
		const light = files[`valid-${index}-light.svg`] ?? "";
		const dark = files[`valid-${index}-dark.svg`] ?? "";
		const colours = (svg) => [...new Set(svg.match(/#[0-9a-f]{6}\b/gi) ?? [])].sort().join();
		if (colours(light) === colours(dark))
			failures.push(`mermaid valid-${index}: same colours in both themes`);
		if (!light.includes("system-ui")) failures.push(`mermaid valid-${index}: not the theme's font`);
	}
	console.log(`mermaid: ${Object.keys(files).length} drawings checked`);
	return failures;
}

/** SC-008: a block built to be slow, just under its cap, settles within the host's limit. */
async function pathological(browser, origin, hits) {
	const failures = [];
	for (const name of ["graphviz", "d2", "echarts", "mermaid"]) {
		const run = await open(browser, origin, hits, `mode=pathological&fixture=${name}`, {
			timeoutMs: hostLimitMs + renderMarginMs + pathologicalSlackMs,
		});
		await run.context.close();
		if (run.error) {
			failures.push(`${name} pathological: page error ${run.error}`);
			continue;
		}
		const { settledMs, length, shown } = run.result;
		console.log(`${name} pathological (${length} B): ${shown} after ${settledMs.toFixed(0)} ms`);
		if (settledMs > hostLimitMs + renderMarginMs) {
			failures.push(`${name} pathological: settled after ${settledMs.toFixed(0)} ms`);
		}
		if (shown !== "drawn" && shown !== "fallback" && !shown.startsWith("error")) {
			failures.push(`${name} pathological: shows ${shown}`);
		}
	}
	return failures;
}

/** T036: Mermaid's draw times, printed for docs/reference/render-cost.md. */
async function mermaidTimes(browser, origin, hits) {
	const run = await open(browser, origin, hits, "mode=mermaid-time", { timeoutMs: 900_000 });
	await run.context.close();
	if (run.error) return [`mermaid times: page error ${run.error}`];
	for (const [size, ms] of Object.entries(run.result)) {
		console.log(`Mermaid ${size} edges: ${typeof ms === "number" ? `${ms.toFixed(1)} ms` : ms}`);
	}
	return [];
}

export async function runDiagramSuite({ browser, origin, hits }) {
	// PLAYMD_MEASURE_MERMAID=only: the timings alone, to re-measure the caps (render-cost.md).
	if (process.env.PLAYMD_MEASURE_MERMAID === "only") return mermaidTimes(browser, origin, hits);
	const clean = await open(browser, origin, hits, "mode=none");
	const baseline = await clean.page.evaluate(() => window.snapshot());
	await clean.context.close();
	return [
		...(await hostile(browser, origin, hits, baseline)),
		...(await sameAsServer(browser, origin, hits)),
		...(await mermaidCorpus(browser, origin, hits)),
		...(await pathological(browser, origin, hits)),
		...(process.env.PLAYMD_MEASURE_MERMAID === "1"
			? await mermaidTimes(browser, origin, hits)
			: []),
	];
}
