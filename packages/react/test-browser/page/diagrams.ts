// The diagram half of the test page (spec 004 T042, T043, research R6): the four diagram
// plugins drawn with their engines' browser builds, through the browser host and the real
// output path. Served only by run.mjs to a headless browser; never exported.
import * as core from "@playmd/core";
import { createBrowserHost, defaultDarkTheme, defaultLightTheme } from "@playmd/core";
import { d2Plugin } from "@playmd/plugin-d2";
import { echartsPlugin } from "@playmd/plugin-echarts";
import { graphvizPlugin } from "@playmd/plugin-graphviz";
import { mermaidPlugin } from "@playmd/plugin-mermaid";
import { MarkdownAsync, type Plugin } from "@playmd/react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
	drawCorpus,
	droppedBy,
	pathologicalBlock,
	section,
} from "../../../core/test/fixtures/diagram-corpus.mjs";
import d2Fixture from "../../../plugin-d2/test/fixtures/diagrams.md?raw";
import echartsFixture from "../../../plugin-echarts/test/fixtures/diagrams.md?raw";
import graphvizFixture from "../../../plugin-graphviz/test/fixtures/diagrams.md?raw";
import mermaidFixture from "../../../plugin-mermaid/test/fixtures/diagrams.md?raw";

type EngineName = "graphviz" | "d2" | "echarts" | "mermaid";

const engines: Record<
	EngineName,
	{ plugin: Plugin; fixture: string; language: "dot" | "d2" | "echarts" | "mermaid" }
> = {
	graphviz: { plugin: graphvizPlugin(), fixture: graphvizFixture, language: "dot" },
	d2: { plugin: d2Plugin(), fixture: d2Fixture, language: "d2" },
	echarts: { plugin: echartsPlugin(), fixture: echartsFixture, language: "echarts" },
	mermaid: { plugin: mermaidPlugin(), fixture: mermaidFixture, language: "mermaid" },
};
const allPlugins = Object.values(engines).map((engine) => engine.plugin);

declare global {
	interface Window {
		__result?: unknown;
	}
}

function engineOf(params: URLSearchParams): (typeof engines)[EngineName] {
	const name = params.get("fixture");
	if (name !== "graphviz" && name !== "d2" && name !== "echarts" && name !== "mermaid") {
		throw new Error(`unknown fixture ${String(name)}`);
	}
	return engines[name];
}

async function render(stage: HTMLElement, children: string, dark: boolean): Promise<void> {
	const theme = dark ? defaultDarkTheme : defaultLightTheme;
	const element = await MarkdownAsync({
		children,
		plugins: allPlugins,
		theme,
		host: createBrowserHost({ theme }),
	});
	const root = createRoot(stage);
	flushSync(() => root.render(element));
}

/** Labels (`text` contents) and `foreignObject` count of one SVG, read without drawing it. */
function readSvg(svg: string): { labels: string[]; foreignObjects: number } {
	const document = new DOMParser().parseFromString(svg, "image/svg+xml");
	return {
		labels: [...document.querySelectorAll("text")].map((text) => text.textContent ?? ""),
		foreignObjects: document.querySelectorAll("foreignObject").length,
	};
}

const slowDrawMs = 3_000;

// One edge per line, every node linked to nodes far behind it: the dense case for each layout.
const mermaidTypes: Record<string, (i: number) => string> = {
	flowchart: (i) => `  n${i} --> n${(i * 13) % 97}\n`,
	"stateDiagram-v2": (i) => `  s${i} --> s${(i * 13) % 97}\n`,
	classDiagram: (i) => `  C${i} --> C${(i * 13) % 97}\n`,
};

/**
 * Median time of Mermaid drawing each diagram type with a growing number of edges, the plugin's
 * caps aside (T036). Keyed "<type> <edges>"; a draw that is refused ends that type.
 */
async function timeMermaid(): Promise<Record<string, number | string>> {
	const kind = engines.mermaid.plugin.blockKinds[0];
	if (!kind || typeof kind.draw !== "function") throw new Error("no mermaid kind");
	const times: Record<string, number | string> = {};
	for (const [type, unit] of Object.entries(mermaidTypes)) {
		for (const edges of [25, 50, 100, 150, 200, 300]) {
			const runs: number[] = [];
			for (let run = 0; run < 4; run++) {
				let body = `${type === "flowchart" ? "flowchart LR" : type}\n`;
				for (let i = 0; i < edges; i++) body += unit(i);
				body += `  run${run}\n`;
				const input = { source: body, attributes: {}, display: "block" as const, line: 1 };
				const before = performance.now();
				const poster = await kind.draw(body, { theme: defaultLightTheme, side: "browser", input });
				const spent = performance.now() - before;
				if (poster.format !== "svg") {
					times[`${type} ${edges}`] =
						`not drawn: ${poster.format === "invalid" ? poster.reason : poster.format}`;
					runs.length = 0;
					break;
				}
				// One draw past the limit is enough to stop this type: the next sizes only take longer.
				if (spent > slowDrawMs) {
					times[`${type} ${edges}`] = `over ${slowDrawMs} ms (${spent.toFixed(0)} ms)`;
					runs.length = 0;
					break;
				}
				// The first run warms the engine up.
				if (run > 0) runs.push(spent);
			}
			if (runs.length === 0) break;
			const median = runs.toSorted((a, b) => a - b)[Math.floor(runs.length / 2)] ?? Number.NaN;
			times[`${type} ${edges}`] = median;
			if (median > slowDrawMs) break;
		}
	}
	return times;
}

/** Runs one diagram mode of the page; `window.__result` holds what run.mjs reads. */
export async function runDiagramMode(
	mode: string,
	params: URLSearchParams,
	stage: HTMLElement,
): Promise<void> {
	if (mode === "diagram") {
		// One section of one fixture, as a reader sees it. A click on the fixtures' kept `https:`
		// links would leave the page; only those are stopped, so any other link still acts.
		document.addEventListener(
			"click",
			(event) => {
				const link = (event.target as Element | null)?.closest?.("a");
				const href = link?.getAttribute("href") ?? link?.getAttribute("xlink:href");
				if (href?.startsWith("https://example.com/")) event.preventDefault();
			},
			true,
		);
		const engine = engineOf(params);
		await render(stage, section(engine.fixture, params.get("section") ?? "valid"), false);
	} else if (mode === "corpus") {
		const engine = engineOf(params);
		const files = await drawCorpus(core, engine.plugin, engine.fixture, "browser");
		const svgs = Object.fromEntries(
			Object.entries(files).map(([name, svg]) => [name, readSvg(svg)]),
		);
		window.__result = { files, dropped: droppedBy(core, files), svgs };
	} else if (mode === "pathological") {
		const engine = engineOf(params);
		const kind = engine.plugin.blockKinds[0];
		if (kind === undefined) throw new Error("no kind");
		const block = pathologicalBlock(engine.fixture, engine.language, kind);
		const before = performance.now();
		await render(stage, block, false);
		const settledMs = performance.now() - before;
		const picture = stage.querySelector(".playmd-block");
		window.__result = {
			settledMs,
			length: block.length,
			shown: picture?.querySelector(":scope > svg")
				? "drawn"
				: picture?.querySelector(".playmd-fallback")
					? "fallback"
					: picture?.querySelector(".playmd-error")
						? `error: ${picture.textContent?.slice(0, 120)}`
						: (picture?.outerHTML ?? "nothing").slice(0, 200),
		};
	} else if (mode === "mermaid-time") {
		window.__result = await timeMermaid();
	} else {
		throw new Error(`unknown mode ${mode}`);
	}
}
