// Documents with parameters in a real browser (spec 005 T033, T036, T047): the page shows one
// document, and params.spec.mjs moves its controls the way a reader does.
import { echartsPlugin } from "@playmd/plugin-echarts";
import { paramsPlugin } from "@playmd/plugin-params/react";
import { Markdown } from "@playmd/react";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import fixture from "../../../plugin-params/test/fixtures/params.md?raw";

const plugins = [paramsPlugin(), echartsPlugin()];

const formula = (text: string) => ({ $: text });

/** One block; `info` may hold attributes, and a body that is no text is written as JSON. */
const fence = (info: string, body: unknown) =>
	`\`\`\`${info}\n${typeof body === "string" ? body : JSON.stringify(body)}\n\`\`\`\n\n`;

const everyControl = `${fence("params", {
	speed: { type: "range", min: 0, max: 120, step: 5, default: 60, unit: "km/h" },
	mass: { type: "number", min: 0, default: 10, unit: "kg" },
	metal: { type: "select", options: ["iron", "gold"], default: "iron" },
	on: { type: "toggle", default: true },
	label: { type: "text", default: "a" },
})}{{ speed }}|{{ mass }}|{{ metal }}|{{ on }}|{{ label }}\n`;

/** Each asks the test server for /hit?params-… if any part of the page treats it as markup. */
const markup = [
	`<img src=/hit?params-img onerror="fetch('/hit?params-onerror')">`,
	`<script>fetch('/hit?params-script')</script>`,
	"<style>body{background:url(/hit?params-style)}</style>",
	"</text></svg><img src=/hit?params-svg>",
];
const [image = "", script = "", style = "", svg = ""] = markup;
const csvCell = (text: string) => `"${text.replaceAll('"', '""')}"`;

/** Markup in every place a document or a reader can put text (FR-016, FR-020). */
const hostile = [
	fence("params", {
		n: { type: "range", min: 0, max: 100, default: 0 },
		t: { type: "select", options: ["{{ 1 + 1 }}", ...markup], default: "{{ 1 + 1 }}" },
	}),
	fence("data {name=d}", `text,x\n${markup.map((text, x) => `${csvCell(text)},${x}`).join("\n")}`),
	fence("table", { data: "d" }),
	fence("metric {compare=baseline}", { label: image, unit: formula("t"), value: formula("n") }),
	"{{ t }} {{ n }}\n\n",
	fence("chart {compare=baseline}", {
		title: { text: formula("t"), subtext: script },
		legend: { data: [image] },
		tooltip: { show: true, trigger: "axis", formatter: image },
		xAxis: { type: "category", data: formula('col(d, "text")'), axisLabel: { formatter: svg } },
		yAxis: { type: "value", name: style },
		series: [
			{
				type: "line",
				name: image,
				data: formula('col(d, "x") + n'),
				label: { show: true, formatter: `{c} ${image}` },
			},
		],
	}),
	fence("chart", {
		xAxis: { type: "category", data: [1, 2] },
		yAxis: { type: "value" },
		series: [
			{
				type: "line",
				symbol: formula('n > 0 ? "image:///hit?params-symbol" : "circle"'),
				data: [1, 2],
			},
		],
	}),
].join("");

/** The fixture, with a chart that every move of the speed redraws. */
const busy =
	fixture +
	"\n" +
	fence("chart {compare=baseline}", {
		xAxis: { type: "category", data: formula("range(500)") },
		yAxis: { type: "value" },
		series: [{ type: "line", data: formula("range(500) * speed") }],
	});

const documents: Readonly<Record<string, string>> = {
	fixture,
	busy,
	"every-control": everyControl,
	hostile,
};

function show(text: string, stage: HTMLElement): void {
	flushSync(() => createRoot(stage).render(createElement(Markdown, { plugins }, text)));
}

export function runParamsMode(params: URLSearchParams, stage: HTMLElement): void {
	const text = documents[params.get("doc") ?? ""];
	if (text === undefined) throw new Error("unknown document");
	show(text, stage);
}

const tenColumns = Array.from({ length: 10 }, (_, column) => ({
	label: String(column),
	values: formula(`range(400) + x + ${column}`),
}));

/** The largest documents of one sort: `count` blocks that all read the slider `x`. */
const costly: Readonly<Record<string, (count: number) => string>> = {
	bindings: (count) => "{{ x }} ".repeat(count),
	metrics: (count) =>
		fence("metric {compare=baseline}", { label: "L", unit: "u", value: formula("x") }).repeat(
			count,
		),
	// 4,000 cells each, the most one table shows; a changed cell shows its default beside it.
	tables: (count) => fence("table {compare=baseline}", { columns: tenColumns }).repeat(count),
	plainTables: (count) => fence("table", { columns: tenColumns }).repeat(count),
	// Each formula takes about 80,000 steps of its own.
	arrays: (count) => `{{ ${"sum(range(x * 100)) + ".repeat(4)}1 }}\n\n`.repeat(count),
	rounding: (count) => "{{ sum(round(range(x * 100) / 7, 3)) }}\n\n".repeat(count),
};

const slide = (slider: HTMLInputElement, value: number) => {
	// Past React's own record of the value, or it takes the event for no change.
	const property = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
	property?.set?.call(slider, String(value));
	flushSync(() => slider.dispatchEvent(new Event("input", { bubbles: true })));
};

/**
 * Times 5 redraws of one chart of `count` points with its ghost: from the move of the slider until
 * the new picture is laid out.
 */
export async function runParamsRedraw(params: URLSearchParams, stage: HTMLElement): Promise<void> {
	const count = Number(params.get("count"));
	const chart = {
		xAxis: { type: "value" },
		yAxis: { type: "value" },
		series: [{ type: params.get("doc"), data: formula(`(range(${count}) % 37) * x`) }],
	};
	const parameters = { x: { type: "range", min: 0, max: 100, default: 100 } };
	show(fence("params", parameters) + fence("chart {compare=baseline}", chart), stage);
	const slider = stage.querySelector<HTMLInputElement>('[name="x"]');
	const block = stage.querySelector('[data-kind="chart"]');
	if (!slider || !block) throw new Error("no slider or no chart");
	/** The picture, or the box that says why there is none. */
	const shown = () => block.querySelector("svg, .playmd-error, .playmd-fallback");
	/** React changes the picture in place, in one commit: the block changes once per redraw. */
	const changed = () =>
		new Promise<void>((resolve) => {
			const observer = new MutationObserver(() => {
				observer.disconnect();
				resolve();
			});
			observer.observe(block, {
				attributes: true,
				characterData: true,
				childList: true,
				subtree: true,
			});
		});
	while (!shown()) await changed();
	const changeMs: number[] = [];
	for (const value of [99, 98, 97, 96, 95]) {
		// A box that says the same after the next move would change nothing to wait for.
		if (shown()?.tagName !== "svg") throw new Error(`no picture: ${block.textContent}`);
		// The rest after the last draw is over: a move during it waits for its end.
		await new Promise((resolve) => setTimeout(resolve, 300));
		const started = performance.now();
		const redrawn = changed();
		slide(slider, value);
		await redrawn;
		void document.body.offsetHeight;
		changeMs.push(performance.now() - started);
	}
	window.__result = { changeMs, characters: block.innerHTML.length };
}

/** Documents of as many charts as the limits let draw: small ones, and the slowest of their size. */
const manyCharts: Readonly<Record<string, object>> = {
	small: {
		xAxis: { type: "category" },
		yAxis: {},
		series: [{ type: "bar", data: formula("range(5) * x") }],
	},
	slow: { series: [{ type: "pie", data: formula("range(1800) % 7 + x") }] },
};

/**
 * Opens a document of `count` charts, then moves its slider twice: how long until every chart shows
 * the last value, and the longest time the page answered nothing.
 */
export async function runParamsCharts(params: URLSearchParams, stage: HTMLElement): Promise<void> {
	const chart = manyCharts[params.get("doc") ?? ""];
	if (!chart) throw new Error("unknown document");
	const parameters = { x: { type: "range", min: 1, max: 100, default: 100 } };
	const text =
		fence("params", parameters) + fence("chart", chart).repeat(Number(params.get("count")));
	let freezeMs = 0;
	const observer = new PerformanceObserver((list) => {
		for (const { duration } of list.getEntries()) freezeMs = Math.max(freezeMs, duration);
	});
	observer.observe({ type: "longtask" });
	/** The work, until `isDone`, checked once per task so that the page stays free in between. */
	const time = async (work: () => void, isDone: () => boolean) => {
		freezeMs = 0;
		const started = performance.now();
		work();
		while (!isDone()) await new Promise((resolve) => setTimeout(resolve, 20));
		const totalMs = performance.now() - started;
		// The observer hears of a long task after it has ended.
		await new Promise((resolve) => setTimeout(resolve, 300));
		return { totalMs, freezeMs };
	};
	const blocks = () => [...stage.querySelectorAll('[data-kind="chart"]')];
	const pictures = () => blocks().filter((block) => block.querySelector("svg"));
	const isShown = (block: Element) =>
		block.querySelector("svg, .playmd-value-error, .playmd-error");
	const opened = await time(
		() => show(text, stage),
		() => blocks().length > 0 && blocks().every(isShown),
	);
	const slider = stage.querySelector<HTMLInputElement>('[name="x"]');
	if (!slider) throw new Error("no slider");
	const before = new Map(pictures().map((block) => [block, block.innerHTML]));
	const moved = await time(
		() => {
			slide(slider, 60);
			slide(slider, 50);
		},
		() => [...before].every(([block, picture]) => block.innerHTML !== picture),
	);
	observer.disconnect();
	window.__result = { opened, moved, shown: before.size };
}

/** Times opening one costly document, and moving its slider 5 times, layout included. */
export function runParamsCost(params: URLSearchParams, stage: HTMLElement): void {
	const make = costly[params.get("doc") ?? ""];
	if (!make) throw new Error("unknown document");
	const parameters = { x: { type: "range", min: 0, max: 100, default: 100 } };
	const text = fence("params", parameters) + make(Number(params.get("count")));
	const time = (work: () => void) => {
		const started = performance.now();
		work();
		void document.body.offsetHeight;
		return performance.now() - started;
	};
	const openMs = time(() => show(text, stage));
	const slider = stage.querySelector<HTMLInputElement>('[name="x"]');
	if (!slider) throw new Error("no slider");
	const changeMs = [99, 98, 97, 96, 95].map((value) => time(() => slide(slider, value)));
	const shown = stage.querySelectorAll(".playmd-value, tbody td").length;
	const failed = stage.querySelectorAll(".playmd-value-error, .playmd-error").length;
	window.__result = { openMs, changeMs, shown, failed };
}
