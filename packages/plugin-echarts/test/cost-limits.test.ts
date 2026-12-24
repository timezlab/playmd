import type { DrawnBlockKind, ParseResult } from "@playmd/core";
import { describe, expect, it } from "vitest";
import { echartsPlugin } from "../src/index.js";

// What keeps one chart from holding the page or a server render: ECharts draws on the caller's
// own thread, so an option that would take too long is refused before the engine sees it (the
// security review of spec 005; the measurements are in docs/reference/render-cost.md).

const [echarts, chart] = ["echarts", "chart"].map((name) => {
	return echartsPlugin().blockKinds.find((kind) => kind.name === name) as DrawnBlockKind;
}) as [DrawnBlockKind, DrawnBlockKind];

const parse = (option: unknown) =>
	echarts.parse({
		source: JSON.stringify(option),
		attributes: {},
		display: "block",
		line: 1,
	});
const reasonOf = (result: ParseResult<unknown>) => (result.ok ? "accepted" : result.reason);
const times = <T>(count: number, item: (index: number) => T) =>
	Array.from({ length: count }, (_, index) => item(index));
const axes = { xAxis: {}, yAxis: {} };

describe("a usual chart is accepted", () => {
	it.each<[string, object]>([
		[
			"5,000 points on a time axis, with formatters",
			{
				tooltip: { formatter: "{b}: {c}" },
				xAxis: { type: "time", axisLabel: { formatter: "{yyyy}-{MM}-{dd}" } },
				yAxis: { axisLabel: { formatter: "{value} °C" } },
				series: {
					type: "line",
					name: "Temperature in the hall",
					data: times(5_000, (i) => [i, 1]),
				},
			},
		],
		[
			"two value axes with an interval of their own",
			{
				legend: { data: ["Rain", "Heat"] },
				xAxis: { type: "category", data: times(12, (i) => `Month ${i}`) },
				yAxis: [
					{ type: "value", min: 0, max: 250, interval: 50 },
					{ type: "value", interval: 5 },
				],
				series: times(2, (i) => ({ type: "bar", yAxisIndex: i, data: times(12, (j) => j) })),
			},
		],
		[
			"a calendar of a year, with a label on every day",
			{
				visualMap: { min: 0, max: 9 },
				calendar: { range: "2026" },
				series: {
					type: "heatmap",
					coordinateSystem: "calendar",
					label: { show: true },
					data: times(365, (i) => [Date.UTC(2026, 0, 1 + i), i % 9]),
				},
			},
		],
		[
			"a force graph of 77 nodes and 254 links",
			{
				legend: { data: times(9, (i) => `Group ${i}`) },
				series: {
					type: "graph",
					layout: "force",
					force: { repulsion: 100, friction: 0.6, layoutAnimation: false },
					categories: times(9, (i) => ({ name: `Group ${i}` })),
					data: times(77, (i) => ({ id: `${i}`, name: `Name ${i}`, value: i, category: i % 9 })),
					links: times(254, (i) => ({ source: `${i % 77}`, target: `${(i * 7) % 77}` })),
				},
			},
		],
		[
			"a matrix of 16 scatter plots",
			{
				grid: times(16, (i) => ({ left: i, width: "20%" })),
				xAxis: times(16, (i) => ({ gridIndex: i })),
				yAxis: times(16, (i) => ({ gridIndex: i })),
				series: times(16, (i) => ({
					type: "scatter",
					xAxisIndex: i,
					yAxisIndex: i,
					data: times(100, (j) => [j, i]),
				})),
			},
		],
		[
			"nine series that read one dataset",
			{
				...axes,
				dataset: { source: times(300, (i) => times(10, (j) => i * j)) },
				series: times(9, () => ({ type: "line" })),
			},
		],
		[
			"a pie with rich labels",
			{
				series: {
					type: "pie",
					label: { formatter: "{name|{b}}\n{value|{c}} ({d}%)", rich: { name: { fontSize: 14 } } },
					data: times(20, (i) => ({ name: `Slice ${i}`, value: i })),
				},
			},
		],
		["a gauge", { series: { type: "gauge", splitNumber: 10, axisTick: { splitNumber: 5 } } }],
	])("%s", (_name, option) => {
		expect(reasonOf(parse(option))).toBe("accepted");
	});

	it.each<[string, object]>([
		[
			"5,000 rows on category axes that hide labels, with gradients and styled labels elsewhere",
			{
				legend: { textStyle: { rich: { name: { fontSize: 14 }, value: { color: "red" } } } },
				xAxis: { type: "category", axisLabel: { hideOverlap: true } },
				yAxis: { alignTicks: true, minorTick: { show: true } },
				series: {
					type: "line",
					areaStyle: { color: { type: "linear", colorStops: [{ offset: 0 }, { offset: 1 }] } },
					data: times(5_000, (i) => [`day ${i}`, i % 9]),
				},
			},
		],
		[
			"500 bars with two lines in each label",
			{
				xAxis: { type: "category", data: times(500, (i) => `Category number ${i}`) },
				yAxis: {},
				series: {
					type: "bar",
					label: { show: true, formatter: "{b}\n{c}" },
					data: times(500, (i) => i),
				},
			},
		],
		[
			"a table of 5 rows and 1,000 columns, read by row",
			{
				...axes,
				dataset: { source: times(5, () => times(1_000, (i) => i % 7)) },
				series: times(4, () => ({ type: "line", seriesLayoutBy: "row" })),
			},
		],
		[
			"500 points kept apart on one axis",
			{
				singleAxis: { jitter: 200, jitterOverlap: false },
				series: { type: "scatter", coordinateSystem: "singleAxis", data: times(500, () => 1) },
			},
		],
		[
			"names that look like very large numbers",
			{
				xAxis: { type: "category", data: ["12e456", "Infinity War"] },
				yAxis: {},
				series: [
					{ type: "bar", name: "1e300", data: [["12e456", 1]] },
					{
						type: "graph",
						data: [{ name: "4e5512" }, { name: "7e999" }],
						links: [{ source: "4e5512", target: "7e999" }],
					},
				],
			},
		],
		["its text for screen readers", { aria: { data: { allData: "The data is: " } }, series: [] }],
	])("%s", (_name, option) => {
		expect(reasonOf(parse(option))).toBe("accepted");
	});

	it("whatever the columns of its dataset are called", () => {
		const row = {
			length: 5_000,
			options: "a",
			media: "tv",
			reg: "x",
			splitNumber: 900,
			number: 99,
		};
		expect(reasonOf(parse({ ...axes, dataset: { source: [row, row] }, series: [] }))).toBe(
			"accepted",
		);
	});
});

describe("what could make the engine work without an end is refused", () => {
	const never = "could keep the chart drawing without an end";
	it.each<[string, object, string]>([
		["a timeline", { timeline: {} }, "timeline holds other options"],
		["a list of options", { options: [{}] }, "options holds other options"],
		["a base option", { baseOption: { series: [] } }, "baseOption holds other options"],
		["media queries", { media: [{}] }, "media holds other options"],
		["a matrix", { matrix: { x: { data: 5 } } }, `matrix ${never}`],
		["a repeated symbol", { series: [{ symbolRepeat: true }] }, `series[0].symbolRepeat ${never}`],
		[
			"an interval with only an upper end",
			{ xAxis: { maxInterval: 1 } },
			`xAxis.maxInterval ${never}`,
		],
		["a broken axis", { xAxis: { breaks: [{ start: 1 }] } }, `xAxis.breaks ${never}`],
		[
			"a pattern of its own",
			{ series: { itemStyle: { decal: { dashArrayX: [1, 0] } } } },
			`series.itemStyle.decal.dashArrayX ${never}`,
		],
		[
			"a regular expression",
			{
				dataset: [
					{ source: [["a"]] },
					{ transform: { type: "filter", config: { reg: "^(a+)+$" } } },
				],
			},
			`dataset[1].transform.config.reg ${never}`,
		],
	])("%s", (_name, option, reason) => {
		expect(reasonOf(parse(option))).toContain(reason);
	});

	it.each<[string, object, string]>([
		[
			"parts of an axis",
			{ yAxis: { splitNumber: 1e7 } },
			"yAxis.splitNumber must be a number, at most 20",
		],
		["a number written as text", { yAxis: { splitNumber: "1e7" } }, "yAxis.splitNumber must be"],
		["a number inside a list", { yAxis: { splitNumber: [1e7] } }, "yAxis.splitNumber must be"],
		[
			"parts between two ticks",
			{ yAxis: { minorTick: { splitNumber: 11 } } },
			"yAxis.minorTick.splitNumber must be a number, at most 10",
		],
		[
			"rounds of a layout",
			{ series: { type: "sankey", layoutIterations: 1e7 } },
			"series.layoutIterations must be a number, at most 100",
		],
		[
			"curves",
			{ series: { autoCurveness: 1e7 } },
			"series.autoCurveness must be a number, at most 50",
		],
		[
			"friction",
			{ series: { force: { friction: 1e300 } } },
			"series.force.friction must be a number, at most 1",
		],
		[
			"ripples",
			{ series: { rippleEffect: { number: 1e7 } } },
			"series.rippleEffect.number must be a number, at most 10",
		],
		[
			"a ratio that is no number, with which a treemap never ends its first row",
			{ series: { type: "treemap", squareRatio: "a", data: [1, 2] } },
			"series.squareRatio must be a number, at most 100",
		],
		[
			"digits of a percentage, which the engine adds one to until they are 100 in all",
			{ series: { type: "pie", percentPrecision: 14 } },
			"series.percentPrecision must be a number, at most 10",
		],
		[
			"an object that passes for a list",
			{ series: { length: 1e7 } },
			"series.length must be a number, at most 1,000",
		],
		[
			"a dataset that does",
			{ dataset: { source: { length: 1e7 } } },
			"dataset.source.length must be",
		],
	])("too many: %s", (_name, option, reason) => {
		expect(reasonOf(parse(option))).toContain(reason);
	});

	it.each<[string, object, string]>([
		["a size", { series: { type: "treemap", height: 1e300 } }, "series.height is over 1e+50"],
		["a value", { series: { data: [1, -1e300] } }, "series.data[1] is over 1e+50"],
		[
			"text the engine reads as a number",
			{ yAxis: { left: "-1e300%" } },
			"yAxis.left is over 1e+50",
		],
		["digits in a row", { yAxis: { left: "9".repeat(60) } }, "yAxis.left is over 1e+50"],
		["text that starts so", { yAxis: { left: "Infinity px" } }, "yAxis.left is over 1e+50"],
	])("a number so large that the engine cannot multiply it: %s", (_name, option, reason) => {
		expect(reasonOf(parse(option))).toBe(reason);
	});

	it("infinity, which JSON can write as 1e999", () => {
		const source = '{"series":{"height":1e999}}';
		expect(reasonOf(echarts.parse({ source, attributes: {}, display: "block", line: 1 }))).toBe(
			"series.height is over 1e+50",
		);
	});

	it.each(["length", "autoCurveness"])("%s may still be what is not a count", (key) => {
		expect(reasonOf(parse({ series: { [key]: key === "length" ? "10%" : true } }))).toBe(
			"accepted",
		);
	});
});

describe("what ECharts does not read is left out", () => {
	it("a key it does not know at the root, which every component would inherit", () => {
		const known = { color: ["red"], calendar: {}, animationDuration: 5, series: [] };
		const result = parse({ range: ["1000", "9999"], theme: "dark", label: {}, ...known });
		expect(result).toEqual({ ok: true, spec: known });
	});
});

describe("lists that are not lists", () => {
	it.each<[string, object, string]>([
		["text, which the engine reads letter by letter", { series: { data: "111" } }, "series.data"],
		["an object with a length", { series: { data: { length: 900 } } }, "series.data"],
		["children", { series: { data: [{ children: "11" }] } }, "series.data[0].children"],
		["the axes of a radar", { radar: { indicator: "ab" } }, "radar.indicator"],
		["pieces", { visualMap: { pieces: "11" } }, "visualMap.pieces"],
		["dimensions", { series: { dimensions: { length: 900 } } }, "series.dimensions"],
		[
			"places of labels",
			{ xAxis: { axisLabel: { customValues: "11" } } },
			"xAxis.axisLabel.customValues",
		],
		[
			"colour stops",
			{ series: { itemStyle: { color: { colorStops: "11" } } } },
			"series.itemStyle.color.colorStops",
		],
		["a dataset", { dataset: { source: "11" } }, "dataset.source"],
	])("%s", (_name, option, path) => {
		expect(reasonOf(parse(option))).toBe(`${path} must be a list`);
	});
});

describe("text that the engine would search again and again", () => {
	it.each<[string, object, string]>([
		[
			"spaces in a size",
			{ series: { radius: `a${" ".repeat(11)}b` } },
			"series.radius holds more than 10 spaces in a row",
		],
		[
			"spaces in a name",
			{ series: { name: `a${" ".repeat(101)}b` } },
			"series.name holds more than 100 spaces in a row",
		],
		[
			"styles that are not closed",
			{ series: { name: `}}${"{a|".repeat(101)}` } },
			"series.name holds more than 100 { without a }",
		],
		[
			"styles that are not closed, in a dataset",
			{ dataset: { source: [["{a|".repeat(101)]] } },
			"dataset.source holds more than 100 { without a }",
		],
		[
			"styles that are not closed, in the name of a column",
			{ dataset: { source: [{ ["{a|".repeat(101)]: 1 }] } },
			"dataset.source holds more than 100 { without a }",
		],
		[
			"digits in a font",
			{ title: { textStyle: { fontWeight: "1".repeat(11) } } },
			"title.textStyle.fontWeight must be at most 200 characters, with at most 10 digits in a row",
		],
		[
			"a long font",
			{ textStyle: { fontFamily: "x".repeat(201) } },
			"textStyle.fontFamily must be at most 200 characters, with at most 10 digits in a row",
		],
		[
			"a colour as long as a text",
			{ series: { itemStyle: { color: "x".repeat(1_001) } } },
			"series.itemStyle.color holds 1,001 characters; at most 1,000",
		],
	])("%s", (_name, option, reason) => {
		expect(reasonOf(parse(option))).toBe(reason);
	});

	it("a name, a text and a path may be long", () => {
		const long = "long text ".repeat(500);
		const symbol = `path://M0 0${"L1 1".repeat(500)}`;
		const series = { type: "scatter", name: long, symbol, data: [long] };
		expect(reasonOf(parse({ title: { text: long, subtext: long }, ...axes, series }))).toBe(
			"accepted",
		);
	});
});

describe("calendar.range", () => {
	const ranged = (range: unknown) => reasonOf(parse({ calendar: { range } }));

	it.each([2026, "2026", "2026-02", "2026/2", [["2026-02-01", "2026-03-01"]], [["2024", "2026"]]])(
		"%j is accepted",
		(range) => {
			expect(ranged(Array.isArray(range) ? range[0] : range)).toBe("accepted");
		},
	);

	it.each([
		1e7,
		1767225600000,
		"soon",
		[["2023-01-01", "2026-01-01"]],
		[["0001-01-01", "9999-01-01"]],
		[[0, 1e13]],
		[["2026-01-01", 1e13]],
		"2026-13",
		"2026-01-32",
		[["2024-01-01", "2026-99-99"]],
	])("%j is refused", (range) => {
		expect(ranged(Array.isArray(range) ? range[0] : range)).toBe(
			"calendar.range must be a year, a month or dates such as 2026-01-31, over at most 3 years",
		);
	});
});

describe("lists", () => {
	it.each<[string, object, string]>([
		["series", { series: times(51, () => ({})) }, "series holds 51 items; at most 50"],
		["axes", { xAxis: times(51, () => ({})) }, "xAxis holds 51 items; at most 50"],
		[
			"the axes of a radar",
			{ radar: { indicator: times(51, () => ({})) } },
			"radar.indicator holds 51 items; at most 50",
		],
		["legends", { legend: times(5, () => ({})) }, "legend holds 5 items; at most 4"],
		["visual maps", { visualMap: times(5, () => ({})) }, "visualMap holds 5 items; at most 4"],
		[
			"the symbols of a pattern, which make a tile of all their lengths together",
			{
				series: {
					itemStyle: {
						decal: {
							symbol: [
								["rect", "circle", "rect"],
								["rect", "rect"],
							],
						},
					},
				},
			},
			"series.itemStyle.decal.symbol holds 5 symbols; at most 4",
		],
		[
			"the symbols of a pattern of all charts",
			{ aria: { decal: { decals: [{ symbol: times(5, () => "rect") }] } } },
			"aria.decal.decals[0].symbol holds 5 symbols; at most 4",
		],
		[
			"a pattern drawn from elements of its own",
			{ series: { itemStyle: { color: { type: "pattern", svgElement: { tag: "g" } } } } },
			"series.itemStyle.color.svgElement could keep the chart drawing without an end",
		],
	])("%s", (_name, option, reason) => {
		expect(reasonOf(parse(option))).toBe(reason);
	});
});

describe("the work of a chart", () => {
	const tooMuch = /^the chart has too much to draw: it counts [\d,]+, and at most 20,000 fit$/;
	const numbers = (count: number) => times(count, (index) => index % 10);

	it.each<[string, (count: number) => object, number]>([
		["plain points", (n) => ({ ...axes, series: { type: "line", data: numbers(n) } }), 19_000],
		[
			"points with labels",
			(n) => ({ ...axes, series: { type: "line", label: { show: true }, data: numbers(n) } }),
			3_900,
		],
		["slices", (n) => ({ series: { type: "pie", data: numbers(n) } }), 1_900],
		["a series type that is not known", (n) => ({ series: { data: numbers(n) } }), 1_900],
		[
			"empty nodes of a tree",
			(n) => ({ series: { type: "tree", data: times(n, () => ({})) } }),
			1_900,
		],
		[
			"nodes of a force graph",
			(n) => ({ series: { type: "graph", layout: "force", nodes: times(n, () => ({})) } }),
			300,
		],
		[
			"marks",
			(n) => ({
				...axes,
				series: { type: "line", markLine: { data: times(n, () => ({ type: "median" })) } },
			}),
			1_900,
		],
		[
			"rows of a dataset that ten series read",
			(n) => ({
				...axes,
				dataset: { source: times(n, (i) => [i, i]) },
				series: times(10, () => ({ type: "scatter" })),
			}),
			800,
		],
		[
			"rows of a dataset held in columns",
			(n) => ({
				...axes,
				dataset: { source: { a: numbers(n), b: numbers(n) } },
				series: times(10, () => ({ type: "scatter" })),
			}),
			800,
		],
		[
			"conditions tried on every row",
			(n) => ({
				dataset: [
					{ source: times(n, (i) => [i]) },
					{ transform: { config: { and: times(20, () => ({ dimension: 0, "=": 1 })) } } },
				],
				series: [],
			}),
			450,
		],
		["categories", (n) => ({ xAxis: { data: numbers(n) }, yAxis: {}, series: [] }), 9_800],
		[
			"rows of a dataset that a series without data reads",
			(n) => ({
				...axes,
				dataset: { source: times(n, (i) => [i, i]) },
				series: times(10, () => ({ type: "scatter", data: null })),
			}),
			800,
		],
		[
			"every value of a table that a box plot reads, as each could be an outlier",
			(n) => ({
				...axes,
				dataset: [
					{ source: times(10, () => numbers(n)) },
					{ transform: { type: "boxplot", config: { boundIQR: -100 } } },
				],
				series: times(10, () => ({ type: "scatter", datasetIndex: 1 })),
			}),
			80,
		],
		[
			"styles read again for every label",
			(n) => ({
				...axes,
				series: {
					type: "scatter",
					label: { rich: Object.fromEntries(times(100, (i) => [`a${i}`, {}])) },
					data: numbers(n),
				},
			}),
			1_500,
		],
		[
			"styles read again for every tick",
			(n) => ({
				xAxis: { max: n, min: 0, interval: 1, axisLabel: { rich: { a: {}, b: {}, c: {} } } },
				yAxis: times(4, () => ({
					max: n,
					min: 0,
					interval: 1,
					axisLabel: { rich: Object.fromEntries(times(30, (i) => [`a${i}`, {}])) },
				})),
				series: [],
			}),
			1_400,
		],
		[
			"colours of a gradient, made again for every shape",
			(n) => ({
				...axes,
				series: {
					type: "bar",
					itemStyle: { color: { colorStops: times(30, () => ({ offset: 0, color: "red" })) } },
					data: numbers(n),
				},
			}),
			6_000,
		],
		[
			"the days of calendars with a gradient",
			(n) => ({
				calendar: times(Math.ceil(n), () => ({
					range: ["2024", "2026"],
					itemStyle: { color: { colorStops: times(20, () => ({ offset: 0 })) } },
				})),
			}),
			10,
		],
		[
			"columns of one row, which the engine compares with each other",
			(n) => ({ ...axes, series: { type: "scatter", data: [numbers(n)] } }),
			4_300,
		],
		[
			"points kept apart, each from all the others",
			(n) => ({
				singleAxis: { jitter: 100, jitterOverlap: false },
				series: { type: "scatter", coordinateSystem: "singleAxis", data: numbers(n) },
			}),
			880,
		],
		[
			"labels of an axis that hide each other",
			(n) => ({
				parallelAxis: {
					dim: 0,
					type: "category",
					data: numbers(n),
					axisLabel: { interval: 0, hideOverlap: true },
				},
				series: [],
			}),
			4_200,
		],
		[
			"the letters of a river's rows",
			(n) => ({ series: { type: "themeRiver", data: times(n, () => "a1b") } }),
			300,
		],
	])("counts %s", (_name, option, most) => {
		expect(reasonOf(parse(option(most)))).toBe("accepted");
		expect(reasonOf(parse(option(Math.ceil(most * 1.2))))).toMatch(tooMuch);
	});

	it("counts a table as wide as its widest row, as the engine makes it", () => {
		const row = numbers(3_000);
		const rows = times(3_000, () => [1]);
		for (const data of [
			[row, ...rows],
			[{ value: row }, ...rows],
			[{ ...row }, ...rows],
		]) {
			expect(reasonOf(parse({ ...axes, series: { type: "scatter", data } }))).toMatch(tooMuch);
			const dataset = { source: data };
			expect(reasonOf(parse({ ...axes, dataset, series: { type: "scatter" } }))).toMatch(tooMuch);
		}
		const columns = { a: row, ...Object.fromEntries(rows.map((_, index) => [`c${index}`, []])) };
		expect(
			reasonOf(parse({ ...axes, dataset: { source: columns }, series: { type: "scatter" } })),
		).toMatch(tooMuch);
	});

	it("counts the values a mark reads: its median is of the whole series", () => {
		const marked = (count: number) => ({
			...axes,
			series: {
				type: "line",
				data: numbers(9_000),
				markLine: { data: times(count, () => ({ type: "median" })) },
			},
		});
		expect(reasonOf(parse(marked(400)))).toBe("accepted");
		expect(reasonOf(parse(marked(700)))).toMatch(tooMuch);
	});

	it("counts the ticks of an axis with an interval, which nothing else bounds", () => {
		const intervals = (axis: object) =>
			reasonOf(parse({ xAxis: times(10, () => axis), series: [] }));
		expect(intervals({ min: 0, max: 100, interval: 1 })).toBe("accepted");
		expect(intervals({ min: 0, max: 3_000, interval: 1 })).toMatch(tooMuch);
		expect(intervals({ interval: 0.001 })).toMatch(tooMuch);
		expect(intervals({ axisLabel: { interval: 0 } })).toBe("accepted");
	});

	it("counts the parts between ticks, and the ticks an axis takes from another", () => {
		const long = { min: 0, max: 2_500, interval: 1 };
		const drawn = (...yAxis: object[]) => reasonOf(parse({ xAxis: {}, yAxis, series: [] }));
		expect(drawn(...times(5, () => long))).toBe("accepted");
		const minorTick = { show: true, splitNumber: 10 };
		expect(drawn(...times(5, () => ({ ...long, minorTick })))).toMatch(tooMuch);
		expect(drawn(...times(5, () => ({ ...long, minorSplitLine: { show: true } })))).toMatch(
			tooMuch,
		);
		expect(drawn(long, ...times(9, () => ({ alignTicks: true })))).toMatch(tooMuch);
	});

	it.each<[string, object]>([
		["max, with a type that is empty", { type: null, data: ["a"], max: 1e6 }],
		["max", { type: "category", max: 1e6 }],
		["min", { type: "category", min: -1e6 }],
		["startValue", { type: "category", startValue: 1e6 }],
		["a max inside a list, which the engine reads as its number", { type: "category", max: [1e6] }],
		["max, with categories and no type", { data: ["a"], max: 1e6 }],
	])("counts the places of a category axis, which end where %s says", (_name, axis) => {
		expect(reasonOf(parse({ xAxis: axis, series: [] }))).toMatch(tooMuch);
	});

	it("counts no places on a value axis, and none for a category named as an end", () => {
		const accepted = [{ max: 1e6 }, { type: "category", data: ["a", "b"], max: "b" }];
		for (const xAxis of [...accepted, { type: "category", data: ["a", "b"], max: 11 }]) {
			expect(reasonOf(parse({ xAxis, series: [] }))).toBe("accepted");
		}
	});

	it("counts an interval for every parallel axis that takes it", () => {
		const drawn = (parallelAxisDefault: object, own: object) =>
			reasonOf(
				parse({
					parallel: { parallelAxisDefault },
					parallelAxis: times(20, (dim) => ({ dim, ...own })),
					series: [],
				}),
			);
		expect(drawn({ interval: 1 }, {})).toMatch(tooMuch);
		expect(drawn({ interval: 1 }, { min: 0, max: 100 })).toBe("accepted");
		expect(drawn({ interval: 1 }, { min: 0, max: 2_900 })).toMatch(tooMuch);
		const axisLabel = { interval: 0, hideOverlap: true };
		expect(drawn({ type: "category", axisLabel }, { max: 200 })).toBe("accepted");
		expect(drawn({ type: "category", axisLabel }, { max: 480 })).toMatch(tooMuch);
	});
});

describe("the text of labels", () => {
	const labelled = (label: object, data: object[] = times(100, (i) => ({ name: `${i}` }))) =>
		reasonOf(parse({ series: { type: "pie", name: "n".repeat(500), label, data } }));

	it("may repeat a long name, but not without a limit", () => {
		expect(labelled({ formatter: "{a}" })).toBe("accepted");
		expect(labelled({ formatter: "{a}".repeat(50) })).toMatch(
			/^the labels of the chart could take 2,\d{3},\d{3} characters; at most 2,000,000$/,
		);
	});

	it("is held shorter when it wraps or has styles inside, which costs more to place", () => {
		const reason = /^the labels of the chart could take [12]\d\d,\d{3} characters; at most 100,000/;
		expect(labelled({ formatter: "{a}{a}{a}", overflow: "break" })).toMatch(reason);
		expect(labelled({ formatter: "{x|{a}}{a}{a}", rich: { x: {} } })).toMatch(reason);
	});

	it("counts the name a label shows by itself", () => {
		const name = "ab".repeat(20_000);
		const series = times(50, () => ({ type: "pie", label: { width: 1, overflow: "breakAll" } }));
		expect(reasonOf(parse({ dataset: { source: [[name, 1]] }, series }))).toMatch(
			/characters; at most 100,000/,
		);
	});

	it("counts a new line as 20 characters, as each line is placed by itself", () => {
		expect(labelled({ formatter: "ab".repeat(900) })).toBe("accepted");
		expect(labelled({ formatter: "a\n".repeat(900) })).toMatch(/characters; at most 2,000,000$/);
	});

	it.each<[string, (formatter: string) => object]>([
		["ticks of a plain axis", (formatter) => ({ xAxis: {}, yAxis: { axisLabel: { formatter } } })],
		[
			"months of a calendar",
			(formatter) => ({ calendar: { range: "2026", monthLabel: { formatter } } }),
		],
		["pieces of a visual map", (formatter) => ({ visualMap: { type: "piecewise", formatter } })],
		["ticks of a gauge", (formatter) => ({ series: { type: "gauge", axisLabel: { formatter } } })],
		[
			"ticks of each axis of a radar",
			(formatter) => ({
				radar: { axisLabel: { show: true, formatter }, indicator: times(50, () => ({})) },
			}),
		],
		[
			"ticks of parallel axes with the same formatter",
			(formatter) => ({
				parallel: { parallelAxisDefault: { axisLabel: { formatter } } },
				parallelAxis: times(20, (dim) => ({ dim })),
			}),
		],
	])("counts the %s, which no number in the option shows", (_name, option) => {
		expect(reasonOf(parse(option("{value} units")))).toBe("accepted");
		expect(reasonOf(parse(option("a\n".repeat(1_000))))).toMatch(/characters; at most 2,000,000$/);
	});

	it("counts the styles that a name brings into its label", () => {
		const series = {
			type: "scatter",
			name: "{x|a}".repeat(1_000),
			label: { show: true, formatter: "{a}", rich: { x: {} } },
			data: times(300, () => 1),
		};
		expect(reasonOf(parse({ ...axes, series }))).toMatch(/characters; at most 100,000/);
	});

	it("counts the labels of an axis with an interval", () => {
		const axisLabel = { formatter: "{a|x}".repeat(1_000), rich: { a: {} } };
		const yAxis = { min: 0, max: 2_900, interval: 1, axisLabel };
		expect(reasonOf(parse({ xAxis: {}, yAxis, series: [] }))).toMatch(
			/characters; at most 100,000/,
		);
	});

	it("counts each legend that names every slice", () => {
		const legend = times(4, () => ({ textStyle: { width: 1, overflow: "breakAll" } }));
		const series = { type: "pie", label: { show: false }, data: [{ name: "a".repeat(30_000) }] };
		expect(reasonOf(parse({ legend: legend[0], series }))).toBe("accepted");
		expect(reasonOf(parse({ legend, series }))).toMatch(/characters; at most 100,000/);
	});

	it("counts a path again for each ripple, and for each series that a visual map draws", () => {
		const path = `path://M0 0${"L1 1L2 3".repeat(600)}`;
		const points = (type: string) => ({ type, symbol: path, data: times(200, () => 1) });
		expect(reasonOf(parse({ ...axes, series: points("scatter") }))).toBe("accepted");
		expect(reasonOf(parse({ ...axes, series: points("effectScatter") }))).toContain("characters");
		const visualMap = { max: 9, inRange: { symbol: path } };
		const dataset = { source: times(90, (i) => [i, i]) };
		const series = times(20, () => ({ type: "scatter" }));
		expect(reasonOf(parse({ ...axes, dataset, series }))).toBe("accepted");
		expect(reasonOf(parse({ ...axes, visualMap, dataset, series }))).toContain("characters");
	});

	it("counts a symbol that is a path for each point", () => {
		const symbol = `path://M0 0${"L1 1".repeat(2_000)}`;
		const points = (count: number) =>
			reasonOf(
				parse({ ...axes, series: { type: "scatter", symbol, data: times(count, () => 1) } }),
			);
		expect(points(100)).toBe("accepted");
		expect(points(400)).toContain("characters; at most 2,000,000");
	});
});

describe("the chart kind", () => {
	it("is checked after its formulas, so a formula may stand where a number must", () => {
		const option = { yAxis: { splitNumber: { $: "n" } }, series: [] };
		const source = JSON.stringify(option);
		expect(chart.parse({ source, attributes: {}, display: "block", line: 1 })).toMatchObject({
			ok: true,
		});
		expect(chart.bind?.({ value: { yAxis: { splitNumber: 1e7 } }, compare: false })).toEqual({
			ok: false,
			reason: "yAxis.splitNumber must be a number, at most 20",
		});
	});

	it("counts the faint copies of compare=baseline too", () => {
		const option = (value: number) => ({
			...axes,
			series: { type: "line", data: times(12_000, () => value) },
		});
		expect(chart.bind?.({ value: option(1), compare: false })).toMatchObject({ ok: true });
		expect(chart.bind?.({ value: option(1), compare: true, baseline: option(2) })).toMatchObject({
			ok: false,
			reason: expect.stringContaining("too much to draw"),
		});
	});
});
