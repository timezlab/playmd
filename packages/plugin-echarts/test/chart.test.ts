import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	type BoundBody,
	createServerHost,
	type DrawnBlockKind,
	defaultLightTheme,
	isSealed,
	toHast,
} from "@playmd/core";
import { toHtml } from "hast-util-to-html";
import { describe, expect, it } from "vitest";
import { blocks, dataOf } from "../../core/test/block-helpers.js";
import { staticParamsPlugin } from "../../plugin-params/src/index.js";
import { echartsPlugin } from "../src/index.js";

const adversarial: {
	readonly charts: readonly {
		readonly name: string;
		readonly chart: object;
		readonly reason: string;
	}[];
} = JSON.parse(
	readFileSync(
		join(import.meta.dirname, "../../plugin-params/test/fixtures/adversarial.json"),
		"utf8",
	),
);

// The `chart` kind (spec 005 contracts/public-api.md, "@playmd/plugin-echarts"; FR-020, FR-024):
// an ECharts option with formulas, which a binder evaluates and `bind` checks again.

const chart = echartsPlugin().blockKinds.find((kind) => kind.name === "chart") as DrawnBlockKind;

const parse = (source: string) =>
	chart.parse({ source, attributes: {}, display: "block", line: 1 });
const bind = (body: Partial<BoundBody> & { value: unknown }) => {
	if (!chart.bind) throw new Error("not bindable");
	return chart.bind({ compare: false, ...body });
};

const line = (data: unknown, more: object = {}) => ({
	xAxis: { type: "category", data: ["a", "b"] },
	yAxis: { type: "value" },
	series: [{ type: "line", data, ...more }],
});

interface Spec {
	readonly series: readonly Record<string, unknown>[];
}
const seriesOf = (result: ReturnType<typeof bind>) => {
	if (!result.ok) throw new Error(result.reason);
	return (result.spec as Spec).series;
};

describe("the body as written", () => {
	it("is JSON that may hold formulas, kept as it is for the binder", () => {
		const option = line({ $: "range(2)" });
		expect(parse(JSON.stringify(option))).toEqual({ ok: true, spec: option });
	});

	it.each([
		["not json", "the body is not JSON"],
		["[1]", "the body must be a JSON object: an ECharts option"],
		['{"graphic":[]}', "graphic would make the chart load an image or a map"],
		['{"series":[{"type":"map","map":"x"}]}', "series[0].map would make"],
		['{"__proto__":{"a":1}}', "__proto__ would reach an object's prototype"],
		['{"series":[{"symbol":"image://http://x"}]}', "series[0].symbol is an image:// URL"],
		['{"title":{"sublink":"x","backgroundUrl":"y"}}', "title.backgroundUrl is a URL"],
	])("refuses %s, like an echarts block", (source, reason) => {
		expect(parse(source)).toMatchObject({ ok: false, reason: expect.stringContaining(reason) });
	});
});

describe("the body after its formulas", () => {
	it("is the option that is drawn", () => {
		expect(bind({ value: line([1, 2]) })).toEqual({ ok: true, spec: line([1, 2]) });
	});

	it("is checked again: a formula may have made what the text did not show", () => {
		expect(bind({ value: line([1, 2], { symbol: "image://http://x/a.png" }) })).toEqual({
			ok: false,
			reason: "series[0].symbol is an image:// URL, which the chart would load",
		});
	});

	it("is checked at the defaults too, which the ghost series draw", () => {
		const image = line([1, 2], { symbol: "image://http://x/a.png" });
		expect(bind({ value: line([1, 2]), compare: true, baseline: image })).toEqual({
			ok: false,
			reason: "series[0].symbol is an image:// URL, which the chart would load",
		});
	});

	it("is held to the size of an echarts block", () => {
		const value = line(Array.from({ length: 60_000 }, (_, index) => index % 10));
		expect(bind({ value })).toEqual({
			ok: false,
			reason:
				"the option has 120,107 characters after its formulas; a chart can have at most 100,000",
		});
	});
});

describe("compare=baseline", () => {
	const compared = (value: unknown, baseline?: unknown) =>
		bind({ value, compare: true, ...(baseline ? { baseline } : {}) });

	it("adds nothing while nothing differs", () => {
		expect(seriesOf(compared(line([1, 2])))).toHaveLength(1);
	});

	it.each(["line", "bar", "scatter"])(
		"adds a faint, silent copy with the default data to a %s series",
		(type) => {
			const [live, ghost, ...rest] = seriesOf(
				compared(line([1, 2], { type, name: "n" }), line([3, 4], { type, name: "n" })),
			);
			expect(rest).toEqual([]);
			expect(live).toEqual({ type, name: "n", data: [1, 2] });
			expect(ghost).toMatchObject({
				type,
				name: "n",
				data: [3, 4],
				silent: true,
				itemStyle: { opacity: 0.3 },
			});
		},
	);

	it("copies only the series that changed", () => {
		const two = (data: number[]) => ({
			...line([1, 2]),
			series: [
				{ type: "line", data: [1, 2] },
				{ type: "line", data },
			],
		});
		const series = seriesOf(compared(two([5, 6]), two([7, 8])));
		expect(series.map(({ data }) => data)).toEqual([
			[1, 2],
			[5, 6],
			[7, 8],
		]);
	});

	it("copies a stack whole, on a stack of its own", () => {
		const stacked = (data: number[]) => ({
			...line([1, 2]),
			series: [
				{ type: "bar", stack: "s", data: [1, 2] },
				{ type: "bar", stack: "s", data },
			],
		});
		const series = seriesOf(compared(stacked([5, 6]), stacked([7, 8])));
		expect(series.map(({ stack, data }) => [stack, data])).toEqual([
			["s", [1, 2]],
			["s", [5, 6]],
			["s (default)", [1, 2]],
			["s (default)", [7, 8]],
		]);
	});

	it("reads a single series that is not in a list", () => {
		const single = (data: number[]) => ({ ...line([]), series: { type: "line", data } });
		expect(seriesOf(compared(single([1]), single([2])))).toHaveLength(2);
	});

	it.each([
		["pie", 'compare=baseline works with line, bar and scatter series, not "pie"'],
		[undefined, "compare=baseline works with line, bar and scatter series, not one without a type"],
	])("refuses a %s series, also while nothing differs", (type, reason) => {
		expect(compared({ series: [{ type, data: [1] }] })).toEqual({ ok: false, reason });
	});

	it("draws the copy in the colour of its series", async () => {
		if (typeof chart.draw !== "function") throw new Error("not drawn");
		const bound = compared(line([1, 2]), line([3, 4]));
		if (!bound.ok) throw new Error(bound.reason);
		const poster = await chart.draw(bound.spec, {
			theme: defaultLightTheme,
			side: "server",
			input: { source: "", attributes: {}, display: "block", line: 1 },
		});
		if (poster.format !== "svg") throw new Error("no svg");
		const blue = defaultLightTheme.palette.blue?.text ?? "";
		const lines = [...poster.text.matchAll(/<path [^>]*fill="none"[^>]*>/g)]
			.map(([path]) => path)
			.filter((path) => path.includes(`stroke="${blue}"`));
		expect(lines).toHaveLength(2);
		expect(lines.filter((path) => path.includes('stroke-opacity="0.3"'))).toHaveLength(1);
	});
});

describe("a chart in a document", () => {
	const fence = (info: string, body: unknown) =>
		`\`\`\`${info}\n${JSON.stringify(body)}\n\`\`\`\n\n`;
	const parameters = fence("params", { n: { type: "number", default: 2 } });
	const render = (children: string, plugins = [staticParamsPlugin(), echartsPlugin()]) =>
		toHast({ children, plugins, host: createServerHost() });

	it("is drawn at the defaults, sealed like every picture", async () => {
		const tree = await render(
			`${parameters}${fence("chart {compare=baseline}", line({ $: "range(2) * n" }))}`,
		);
		const found = blocks(tree)[1];
		expect(isSealed(dataOf(found).poster)).toBe(true);
		expect(toHtml(tree)).toContain("<svg");
	});

	it("draws the same picture as an echarts block with the same option", async () => {
		const plain = blocks(await render(fence("echarts", line([0, 2]))))[0];
		const bound = blocks(await render(fence("chart", line({ $: "range(2) * 2" }))))[0];
		const svg = (element: typeof plain) =>
			toHtml(element?.children ?? []).replaceAll(/pm-\w+/g, "");
		expect(svg(bound)).toContain("<svg");
		expect(svg(bound)).toBe(svg(plain));
	});

	it.each([
		[line({ $: "range(rat)" }), "chart", 'series[0].data: unknown name "rat"'],
		[line([1], { symbol: { $: '"image://x"' } }), "chart", "series[0].symbol is an image:// URL"],
		[line([1]), "chart {color=red}", 'chart takes no attribute "color"'],
		[line({ $: "1", b: 1 }), "chart", 'series[0].data: a formula is {"$": "text"}'],
	])("shows an error box, never a picture: %#", async (body, info, reason) => {
		const html = toHtml(await render(`${parameters}${fence(info, body)}`));
		expect(html).toContain(reason);
		expect(html).not.toContain("<svg");
	});

	// The value of a parameter reaches the option from a control or from the page's address.
	it.each(adversarial.charts.map(({ name, chart, reason }) => [name, chart, reason] as const))(
		"refuses %s, whatever a reader sets",
		async (_name, body, reason) => {
			const text = (x: number) =>
				fence("params", { x: { type: "number", default: x } }) + fence("chart", body);
			const html = toHtml(await render(text(1e7)));
			expect(html).toContain(reason);
			expect(html).not.toContain("<svg");
		},
	);

	it("shows its source, and why, without a plugin that evaluates formulas", async () => {
		const html = toHtml(await render(fence("chart", line([1])), [echartsPlugin()]));
		expect(html).toContain("needs a plugin that evaluates formulas");
		expect(html).not.toContain("<svg");
	});
});
