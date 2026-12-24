// The slowest charts the limits of src/cost-limits.ts accept (spec 005, the security review;
// docs/reference/render-cost.md, "What one chart may cost"). Each case is a kind of option that is
// slow for its size; the script finds the largest one the plugin accepts, draws it and seals it.
// A limit is right while every case stays under a second. Run it again when ECharts changes its
// version. Needs the built dist/: run `pnpm build` first.
//   node scripts/measure-cost.mjs [part of a case's name]
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { createServerHost, seal } from "@playmd/core";
import { echartsPlugin } from "../dist/index.js";

const runs = 3;
const timeLimitMs = 20_000;
/** More than any case may hold. */
const maxCount = 50_000;

const times = (count, item) =>
	Array.from({ length: Math.max(1, Math.floor(count)) }, (_, i) => item(i));
const wave = (i) => (i * 7919) % 101;
const point = (i) => [i, wave(i)];
const named = (i) => ({ name: String(i), value: 1 });
const words = (count) => "ab ".repeat(count / 3);
const label = { show: true };
const lines = { xAxis: { type: "category" }, yAxis: {} };
const points = { xAxis: {}, yAxis: {} };
const ticks = {
	splitNumber: 20,
	minorTick: { show: true, splitNumber: 10 },
	minorSplitLine: label,
};
/** A gradient of so many colours. */
const gradient = (n) => ({
	type: "linear",
	x: 0,
	y: 0,
	x2: 1,
	y2: 0,
	colorStops: times(n, (i) => ({ offset: i / n, color: "red" })),
});
const styles = (n) => Object.fromEntries(times(n, (i) => [`a${i}`, {}]));
/** As many ticks as an axis can have. */
const long = { min: 0, max: 2_900, interval: 1 };
const path = (steps) => `path://M0 0${"L1 1L2 3".repeat(steps)}`;
const graph = (n, more) => ({
	series: {
		type: "graph",
		label,
		nodes: times(n / 5 + 1, (i) => ({ name: String(i) })),
		links: times(n / 5, (i) => ({ source: i, target: i + 1 })),
		...more,
	},
});
const tree = (n, leaf) => {
	let node = leaf;
	for (let depth = 0; depth < 25; depth++)
		node = { children: [node, ...times(n / 25, () => leaf)] };
	return [node];
};
const labelled =
	(text, more, name = words(900)) =>
	(n) => ({
		...points,
		series: {
			type: "scatter",
			name,
			label: { show: true, ...more, formatter: text },
			data: times(n, point),
		},
	});

const cases = {
	line: (n) => ({
		...lines,
		series: {
			type: "line",
			showAllSymbol: true,
			smooth: true,
			areaStyle: {},
			data: times(n, wave),
		},
	}),
	"line, labels": (n) => ({
		...lines,
		series: { type: "line", label, showAllSymbol: true, data: times(n, wave) },
	}),
	"line, 50 on one stack": (n) => ({
		...lines,
		series: times(50, () => ({
			type: "line",
			stack: "a",
			showAllSymbol: true,
			data: times(n / 50, wave),
		})),
	}),
	bar: (n) => ({ ...lines, series: { type: "bar", showBackground: true, data: times(n, wave) } }),
	"bar, labels": (n) => ({
		...lines,
		series: { type: "bar", label, showBackground: true, data: times(n, wave) },
	}),
	"bar, patterns": (n) => ({
		aria: { enabled: true, decal: label },
		...lines,
		series: times(20, () => ({ type: "bar", data: times(n / 20, wave) })),
	}),
	"bar, patterns of four symbols": (n) => ({
		...lines,
		series: {
			type: "bar",
			itemStyle: { decal: { symbol: [["rect", "circle", "rect"], ["triangle"]] } },
			data: times(n, wave),
		},
	}),
	"bar, 50 colours each": (n) => ({
		...lines,
		series: { type: "bar", itemStyle: { color: gradient(50) }, data: times(n, wave) },
	}),
	"bar, three gradients each": (n) => ({
		...lines,
		series: {
			type: "bar",
			showBackground: true,
			backgroundStyle: { color: gradient(5) },
			itemStyle: { color: gradient(5), borderColor: gradient(5), borderWidth: 1 },
			data: times(n, wave),
		},
	}),
	"bar, everything on it": (n) => ({
		aria: { enabled: true, decal: label },
		visualMap: times(4, () => ({ max: 9, inRange: { color: ["red", "blue"], opacity: [0.1, 1] } })),
		...lines,
		series: {
			type: "bar",
			animation: true,
			animationThreshold: 1e9,
			showBackground: true,
			backgroundStyle: { borderRadius: 3, borderColor: "red" },
			itemStyle: {
				borderRadius: [1, 2, 3, 4],
				borderColor: "red",
				shadowBlur: 3,
				shadowColor: "red",
			},
			data: times(n, wave),
		},
	}),
	"bar, polar": (n) => ({
		polar: {},
		angleAxis: {},
		radiusAxis: { type: "category" },
		series: { type: "bar", coordinateSystem: "polar", label, data: times(n, wave) },
	}),
	pictorialBar: (n) => ({
		...lines,
		series: { type: "pictorialBar", label, data: times(n, wave) },
	}),
	scatter: (n) => ({ ...points, series: { type: "scatter", data: times(n, point) } }),
	"scatter, labels that hide": (n) => ({
		...points,
		series: { type: "scatter", label, labelLayout: { hideOverlap: true }, data: times(n, point) },
	}),
	"scatter, labels that shift": (n) => ({
		...points,
		series: {
			type: "scatter",
			label,
			labelLayout: { moveOverlap: "shiftY" },
			data: times(n, point),
		},
	}),
	"scatter, jitter": (n) => ({
		xAxis: { type: "category", jitter: 100, jitterOverlap: false },
		yAxis: {},
		series: { type: "scatter", data: times(n, (i) => ["a", i % 7]) },
	}),
	"scatter, kept apart on one axis": (n) => ({
		singleAxis: { jitter: 1e9, jitterOverlap: false },
		series: { type: "scatter", coordinateSystem: "singleAxis", data: times(n, () => 1) },
	}),
	"scatter, small and kept apart": (n) => ({
		xAxis: { type: "category", jitter: 1e9, jitterOverlap: false },
		yAxis: {},
		series: { type: "scatter", symbolSize: 0.5, data: times(n, () => ["a", 1]) },
	}),
	"scatter, sizes with spaces": (n) => ({
		...points,
		series: {
			type: "scatter",
			symbolOffset: [`a${`${" ".repeat(10)}b`.repeat(90)}`, 0],
			data: times(n, point),
		},
	}),
	"scatter, colour maps": (n) => ({
		...points,
		visualMap: times(4, () => ({ min: 0, max: 9 })),
		series: { type: "scatter", data: times(n, point) },
	}),
	effectScatter: (n) => ({
		...points,
		series: { type: "effectScatter", label, rippleEffect: { number: 10 }, data: times(n, point) },
	}),
	candlestick: (n) => ({
		...lines,
		series: { type: "candlestick", data: times(n, () => [1, 2, 0, 3]) },
	}),
	boxplot: (n) => ({
		...lines,
		series: { type: "boxplot", data: times(n, () => [1, 2, 3, 4, 5]) },
	}),
	heatmap: (n) => ({
		xAxis: { type: "category" },
		yAxis: { type: "category" },
		visualMap: { max: 9 },
		series: { type: "heatmap", data: times(n, (i) => [i % 100, Math.floor(i / 100), i % 9]) },
	}),
	lines: (n) => ({
		...points,
		series: {
			type: "lines",
			coordinateSystem: "cartesian2d",
			effect: label,
			data: times(n, (i) => ({
				coords: [
					[0, i],
					[1, wave(i)],
				],
			})),
		},
	}),
	parallel: (n) => ({
		parallelAxis: times(2, (dim) => ({ dim })),
		series: { type: "parallel", data: times(n, point) },
	}),
	pie: (n) => ({ series: { type: "pie", data: times(n, wave) } }),
	"pie, 4 legends": (n) => ({
		legend: times(4, () => ({})),
		series: { type: "pie", data: times(n, named) },
	}),
	funnel: (n) => ({ series: { type: "funnel", data: times(n, wave) } }),
	gauge: (n) => ({ series: { type: "gauge", progress: label, data: times(n, wave) } }),
	radar: (n) => ({
		radar: { splitNumber: 20, axisLabel: label, indicator: times(50, () => ({})) },
		series: { type: "radar", label, data: times(n / 50, () => times(50, wave)) },
	}),
	"graph, circular": (n) => graph(n, { layout: "circular" }),
	"graph, force, nodes": (n) => ({
		series: {
			type: "graph",
			layout: "force",
			force: { layoutAnimation: false, friction: 1 },
			nodes: times(n, () => ({})),
		},
	}),
	"graph, force, links": (n) =>
		graph(n, { layout: "force", force: { layoutAnimation: false, friction: 1 } }),
	"graph, curves": (n) => ({
		series: {
			type: "graph",
			layout: "circular",
			autoCurveness: 50,
			nodes: [{ name: "0" }, { name: "1" }],
			links: times(n, () => ({ source: 0, target: 1 })),
		},
	}),
	"sankey, chain": (n) => ({
		series: {
			type: "sankey",
			layoutIterations: 100,
			nodes: times(n / 5 + 1, (i) => ({ name: String(i) })),
			links: times(n / 5, (i) => ({ source: i, target: i + 1, value: 1 })),
		},
	}),
	"sankey, dense": (n) => {
		const side = Math.floor(Math.sqrt(n / 3)) + 1;
		return {
			series: {
				type: "sankey",
				layoutIterations: 100,
				nodes: times(2 * side, (i) => ({ name: String(i) })),
				links: times(side * side, (i) => ({
					source: i % side,
					target: side + Math.floor(i / side),
					value: 1,
				})),
			},
		};
	},
	chord: (n) => ({
		series: {
			type: "chord",
			label,
			nodes: times(n / 5 + 1, (i) => ({ name: String(i) })),
			links: times(n / 5, (i) => ({ source: i, target: i + 1, value: 1 })),
		},
	}),
	treemap: (n) => ({
		series: { type: "treemap", data: times(n, (i) => ({ value: 1 + wave(i) })) },
	}),
	"treemap, nested": (n) => ({ series: { type: "treemap", data: tree(n, { value: 1 }) } }),
	tree: (n) => ({
		series: { type: "tree", initialTreeDepth: -1, data: [{ children: times(n, () => ({})) }] },
	}),
	"tree, nested": (n) => ({
		series: { type: "tree", initialTreeDepth: -1, layout: "radial", data: tree(n, {}) },
	}),
	sunburst: (n) => ({ series: { type: "sunburst", data: times(n, () => ({ value: 1 })) } }),
	"themeRiver, a layer per moment": (n) => ({
		singleAxis: { type: "value" },
		series: { type: "themeRiver", data: times(n, (i) => [i, 1, String(i)]) },
	}),
	"marks, medians": (n) => ({
		...points,
		series: {
			type: "line",
			data: times(9_000, wave),
			markLine: { data: times(n, () => ({ type: "median" })) },
		},
	}),
	"marks, points": (n) => ({
		...points,
		series: { type: "line", data: [1], markPoint: { data: times(n, (i) => ({ x: i, y: i })) } },
	}),
	"dataset, 50 series": (n) => ({
		dataset: { source: times(n, point) },
		...lines,
		series: times(50, () => ({ type: "bar" })),
	}),
	"dataset, 50 sorts": (n) => ({
		dataset: [
			{ source: times(n, point) },
			...times(49, (i) => ({
				fromDatasetIndex: i,
				transform: { type: "sort", config: { dimension: 1, order: "asc" } },
			})),
		],
		...points,
		series: { type: "scatter", datasetIndex: 49 },
	}),
	"dataset, conditions": (n) => ({
		dataset: [
			{ source: times(n, (i) => [i]) },
			{
				transform: { type: "filter", config: { or: times(50, () => ({ dimension: 0, "=": -1 })) } },
			},
		],
		...points,
		series: { type: "scatter", datasetIndex: 1 },
	}),
	"dataset, one wide row": (n) => ({
		dataset: { source: [times(n, wave), ...times(n, () => [1])] },
		...points,
		series: { type: "scatter" },
	}),
	"data, one row": (n) => ({ ...points, series: { type: "scatter", data: [times(n, wave)] } }),
	"dataset, outliers": (n) => ({
		dataset: [
			{ source: times(n / 50, () => times(50, wave)) },
			{ transform: { type: "boxplot", config: { boundIQR: -100 } } },
			{ fromDatasetIndex: 1, fromTransformResult: 1 },
		],
		...lines,
		series: times(10, () => ({ type: "scatter", datasetIndex: 2 })),
	}),
	"data, one wide row": (n) => ({
		...points,
		series: { type: "scatter", data: [times(n, wave), ...times(n, () => [1])] },
	}),
	"axis, every category": (n) => ({
		xAxis: {
			type: "category",
			data: times(n, String),
			axisLabel: { interval: 0 },
			axisTick: { interval: 0 },
			splitLine: { show: true, interval: 0 },
			splitArea: { show: true, interval: 0 },
		},
		yAxis: {},
		series: [],
	}),
	"axis, intervals": (n) => ({
		xAxis: {},
		yAxis: times(n, () => ({ min: 0, max: 2_900, interval: 1, splitArea: label })),
		series: times(n, (i) => ({ type: "scatter", yAxisIndex: i, data: [1] })),
	}),
	"axis, ticks of another": (n) => ({
		xAxis: {},
		yAxis: [long, ...times(n, () => ({ alignTicks: true }))],
		series: times(n + 1, (i) => ({ type: "scatter", yAxisIndex: i, data: [1, 5] })),
	}),
	"axis, parts between ticks": (n) => ({
		xAxis: {},
		yAxis: times(n, () => ({
			...long,
			minorTick: { show: true, splitNumber: 10 },
			minorSplitLine: label,
		})),
		series: [],
	}),
	"axis, labels that hide": (n) => ({
		parallelAxis: {
			dim: 0,
			type: "category",
			max: n,
			axisLabel: { interval: 0, hideOverlap: true, fontSize: 1e-9, formatter: "a" },
		},
		series: { type: "parallel", data: [[1]] },
	}),
	"axis, styles for each label": (n) => ({
		xAxis: {},
		yAxis: { ...long, axisLabel: { rich: styles(n) } },
		series: [],
	}),
	"axis, slow fonts": (n) => ({
		xAxis: {
			type: "category",
			data: times(n, String),
			axisLabel: { interval: 0, fontWeight: `${"1".repeat(10)} `.repeat(18) },
		},
		yAxis: {},
		series: [],
	}),
	"axis, places past the categories": (n) => ({
		xAxis: {
			type: "category",
			max: n,
			axisLabel: { interval: 0 },
			axisTick: { interval: 0 },
			splitArea: { show: true, interval: 0 },
		},
		yAxis: {},
		series: { type: "bar", data: [1] },
	}),
	"axes, 40 pairs": () => ({
		grid: times(40, () => ({})),
		xAxis: times(40, (gridIndex) => ({ gridIndex, ...ticks })),
		yAxis: times(40, (gridIndex) => ({ gridIndex, ...ticks, min: 0, max: 1_000 })),
		series: times(40, (i) => ({ type: "line", xAxisIndex: i, yAxisIndex: i, data: [1, 2] })),
	}),
	"axes, 50 time axes": () => ({
		xAxis: times(50, () => ({ type: "time", min: "2000-01-01", max: "2024-01-01", ...ticks })),
		yAxis: {},
		series: { type: "line", data: [] },
	}),
	"axes, 40 polar pairs": () => ({
		polar: times(40, () => ({})),
		angleAxis: times(40, (polarIndex) => ({ polarIndex, ...ticks })),
		radiusAxis: times(40, (polarIndex) => ({ polarIndex, ...ticks })),
		series: times(40, (polarIndex) => ({
			type: "line",
			coordinateSystem: "polar",
			polarIndex,
			data: [
				[1, 2],
				[3, 4],
			],
		})),
	}),
	"axes, 50 gauges": () => ({
		series: times(50, () => ({
			type: "gauge",
			splitNumber: 20,
			axisTick: { splitNumber: 10 },
			data: [1],
		})),
	}),
	"axes, 50 radars": (n) => ({
		radar: times(50, () => ({
			splitNumber: 20,
			axisTick: label,
			axisLabel: label,
			indicator: times(Math.min(n, 50), () => ({ max: 1 })),
		})),
		series: { type: "radar", data: [] },
	}),
	"calendars, 50 of 3 years": () => ({
		calendar: times(50, () => ({ range: ["2022-01-01", "2024-12-31"] })),
		series: [],
	}),
	"calendars, 50 colours a day": (n) => ({
		calendar: times(Math.min(n, 50), () => ({
			range: ["2024", "2026"],
			itemStyle: { color: gradient(50) },
		})),
		series: [],
	}),
	"text, long names": (n) => labelled("{a}{a}")(n),
	"text, lines": labelled("a\n".repeat(100)),
	"text, lines in slices": (n) => ({
		series: { type: "pie", label: { formatter: "a\n".repeat(100) }, data: times(n, () => 1) },
	}),
	"text, lines on every axis": (n) => ({
		xAxis: {},
		yAxis: { splitNumber: 20, axisLabel: { formatter: "a\n".repeat(n) } },
		series: { type: "scatter", data: [1, 5] },
	}),
	"text, lines on a radar": (n) => ({
		radar: {
			splitNumber: 20,
			axisLabel: { show: true, formatter: "a\n".repeat(n) },
			indicator: times(50, () => ({ max: 1 })),
		},
		series: [],
	}),
	"text, lines on parallel axes": (n) => ({
		parallel: {
			parallelAxisDefault: { splitNumber: 20, axisLabel: { formatter: "a\n".repeat(n) } },
		},
		parallelAxis: times(50, (dim) => ({ dim, min: 0, max: 100 })),
		series: { type: "parallel", data: [times(50, wave)] },
	}),
	"text, one long name in every pie": (n) => ({
		dataset: { source: [["ab".repeat(n), 1]] },
		series: times(50, () => ({ type: "pie", label: { width: 1, overflow: "breakAll" } })),
	}),
	"text, one name of many lines": (n) => ({
		dataset: { source: [["a\n".repeat(n), 1]] },
		series: times(50, () => ({ type: "pie" })),
	}),
	"text, styles in the name": labelled(
		"{a}",
		{ rich: { x: { padding: 1, backgroundColor: "red" } } },
		"{x|a}".repeat(100),
	),
	"text, styles that are not used": (n) => ({
		...points,
		series: {
			type: "scatter",
			label: { show: true, rich: styles(200) },
			data: times(n, point),
		},
	}),
	"text, styles of a legend": (n) => ({
		legend: { textStyle: { rich: styles(200) } },
		series: { type: "pie", data: times(n, named) },
	}),
	"text, styles that are not closed": labelled("{a}", { rich: { a: {} } }, "{a|".repeat(100)),
	"text, wrapped": (n) => labelled("{a}", { width: 10, overflow: "break" })(n),
	"text, cut": (n) => labelled("{a}{a}", { width: 10, overflow: "truncate" })(n),
	"text, styles inside": labelled(
		"{x|a}".repeat(40),
		{ rich: { x: { padding: 1, backgroundColor: "red" } } },
		"n",
	),
	"text, one wrapped title": () => ({
		title: { text: words(98_000), textStyle: { width: 10, overflow: "break" } },
	}),
	"text, paths": (n) => ({
		...points,
		series: {
			type: "scatter",
			symbol: path(1_000),
			data: times(n, point),
		},
	}),
	"text, paths of ripples": (n) => ({
		...points,
		series: {
			type: "effectScatter",
			symbol: path(125),
			rippleEffect: { number: 10 },
			data: times(n, point),
		},
	}),
	"text, paths of a colour map": (n) => ({
		dataset: { source: times(n, point) },
		visualMap: { max: 9, inRange: { symbol: path(500) } },
		...points,
		series: times(50, () => ({ type: "scatter" })),
	}),
	"a little of all": (n) => ({
		legend: {},
		title: { text: "t" },
		visualMap: { show: false, max: 100, seriesIndex: 0 },
		grid: times(9, () => ({})),
		xAxis: times(9, (gridIndex) => ({ gridIndex, ...ticks })),
		yAxis: times(9, (gridIndex) => ({ gridIndex, ...ticks })),
		series: [
			...times(9, (i) => ({
				type: "scatter",
				label,
				xAxisIndex: i,
				yAxisIndex: i,
				data: times(n / 5, point),
			})),
			{ type: "pie", data: times(n / 5, named) },
			{ type: "gauge", data: [1] },
			{ type: "tree", data: tree(n / 5, {}) },
			{
				type: "graph",
				layout: "force",
				force: { layoutAnimation: false },
				nodes: times(n / 9, () => ({})),
			},
		],
	}),
};

const kind = echartsPlugin().blockKinds.find(({ name }) => name === "echarts");
const sourceOf = (name, n) => JSON.stringify(cases[name](n));
const parse = (source) => kind.parse({ source, attributes: {}, display: "block", line: 1 });
const isAccepted = (name, n) => {
	const source = sourceOf(name, n);
	return source.length <= kind.limits.maxSourceLength && parse(source).ok;
};

function largestAccepted(name) {
	let accepted = 0;
	let refused = maxCount;
	while (refused - accepted > 1) {
		const middle = Math.floor((accepted + refused) / 2);
		if (isAccepted(name, middle)) accepted = middle;
		else refused = middle;
	}
	return accepted;
}

async function drawAndSeal(source) {
	const started = performance.now();
	const { spec } = parse(source);
	const input = { source, attributes: {}, display: "block", line: 1 };
	const block = { state: "ready", kind: "echarts", spec, input };
	// A host of its own for each run: a host keeps what it drew.
	const drawn = await createServerHost({ drawTimeoutMs: timeLimitMs }).draw(kind, block);
	const drawMs = performance.now() - started;
	const sealed = drawn.ok ? seal(drawn.poster, { scope: "s" }) : drawn;
	return {
		drawMs,
		sealMs: performance.now() - started - drawMs,
		result: sealed.ok
			? `${Math.round(drawn.poster.text.length / 1_000)} KB`
			: sealed.reason.slice(0, 50),
	};
}

async function measureCase(name) {
	const n = largestAccepted(name);
	if (n === 0) return { name, n, drawMs: 0, sealMs: 0, result: "not accepted at any size" };
	await drawAndSeal(sourceOf(name, 10));
	parentPort.postMessage("ready");
	const measured = [];
	for (let run = 0; run < runs; run++) measured.push(await drawAndSeal(sourceOf(name, n)));
	measured.sort((a, b) => a.drawMs - b.drawMs);
	return { name, n, ...measured[Math.floor(runs / 2)] };
}

/** In a worker, so a case that never ends can be stopped. */
function measureInWorker(name) {
	return new Promise((resolve) => {
		const worker = new Worker(fileURLToPath(import.meta.url), {
			workerData: name,
			stdout: true,
			stderr: true,
		});
		let timer;
		const finish = (row) => {
			clearTimeout(timer);
			void worker.terminate();
			resolve({ name, n: "?", drawMs: Number.POSITIVE_INFINITY, sealMs: 0, ...row });
		};
		worker.on("message", (message) => {
			if (message !== "ready") finish(message);
			else timer = setTimeout(() => finish({ result: "over the time limit" }), timeLimitMs);
		});
		worker.on("error", (error) => finish({ result: String(error).slice(0, 80) }));
	});
}

if (isMainThread) {
	const names = Object.keys(cases).filter((name) => name.includes(process.argv[2] ?? ""));
	const rows = [];
	for (const name of names) rows.push(await measureInWorker(name));
	rows.sort((a, b) => b.drawMs + b.sealMs - a.drawMs - a.sealMs);
	console.log("| Case | n | Draw | Seal | Result |\n|---|---|---|---|---|");
	for (const { name, n, drawMs, sealMs, result } of rows) {
		console.log(
			`| ${name} | ${n} | ${Math.round(drawMs)} ms | ${Math.round(sealMs)} ms | ${result} |`,
		);
	}
} else {
	parentPort.postMessage(await measureCase(workerData));
}
