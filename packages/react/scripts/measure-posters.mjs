// The cost of drawing and sealing (spec 003, T054; docs/reference/render-cost.md).
// Times, from the built dist/ of each package:
// - one math formula and one Python code block of 1, 5, 20 and 100 KB through a server host
//   (parse, draw and seal), to check the size caps of research R11;
// - one Graphviz, D2 and ECharts block of growing size, for the caps of spec 004 research R4;
// - `sanitizeSvg` on each file of the SVG corpus (ADR 0008 recorded under 16 ms each).
// Prints the median of 5 runs after one warm-up run. Run `pnpm build` first.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const distUrl = (name) => new URL(`../../${name}/dist/index.js`, import.meta.url);
const dist = (name) => fileURLToPath(distUrl(name));
for (const name of [
	"core",
	"plugin-math",
	"plugin-code",
	"plugin-graphviz",
	"plugin-d2",
	"plugin-echarts",
]) {
	if (!existsSync(dist(name))) {
		throw new Error(`Missing ${dist(name)}. Run \`pnpm build\` at the repo root first.`);
	}
}
const { createServerHost, defaultLightTheme, sanitizeSvg, toHast } = await import(
	distUrl("core").href
);
const { mathPlugin } = await import(distUrl("plugin-math").href);
const { codePlugin } = await import(distUrl("plugin-code").href);

const runs = 5;
const sizes = [1_000, 5_000, 20_000, 100_000];
// No cap while measuring: the caps are what this script checks.
const noCap = 1e9;

function median(values) {
	const sorted = values.toSorted((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)];
}

/** Whole copies of `unit` up to at least `bytes`: a cut unit could be a TeX error. */
function units(unit, bytes) {
	let text = "";
	while (text.length < bytes) text += unit;
	return text;
}

/** Median time of `run(index)`; each run gets its own index, so no cache can serve it. */
async function time(run) {
	await run(0);
	const times = [];
	for (let index = 1; index <= runs; index++) {
		const before = performance.now();
		await run(index);
		times.push(performance.now() - before);
	}
	return median(times);
}

async function drawn(children, plugins) {
	const tree = await toHast({ children, plugins, host: createServerHost() });
	const json = JSON.stringify(tree);
	if (!json.includes('"poster":')) throw new Error("the block was not drawn");
}

console.log(`node ${process.version}; median of ${runs} runs after one warm-up`);

const math = [mathPlugin({ maxSourceLength: noCap })];
const code = [codePlugin({ maxSourceLength: noCap })];
for (const size of sizes) {
	// Each run's source differs at the end, so neither the memo nor the host cache hits.
	const formula = units("x_{1} + \\frac{a}{b} + ", size);
	const mathMs = await time((index) => drawn(`$$\n${formula}${index}\n$$\n`, math));
	const python = units("value = compute(value, 'text') + 1  # note\n", size);
	const codeMs = await time((index) => drawn(`\`\`\`python\n${python}${index}\n\`\`\`\n`, code));
	console.log(`${size / 1000} KB: KaTeX ${mathMs.toFixed(1)} ms, Shiki ${codeMs.toFixed(1)} ms`);
}

// Diagrams (spec 004 T036, research R4). Each body grows by whole numbered units, so the graph
// or the data grows with the text and no cut unit makes the source invalid. Mermaid is drawn
// only in a browser; its times come from the browser suite (PLAYMD_MEASURE_MERMAID=only).
// The caps are lifted: the size cap, and for Graphviz the edge and layout checks of `parse`.
const lifted = (plugin, { anyBody = false } = {}) => ({
	...plugin,
	blockKinds: plugin.blockKinds.map((kind) => ({
		...kind,
		limits: { maxSourceLength: noCap },
		...(anyBody ? { parse: (input) => ({ ok: true, spec: input.source }) } : {}),
	})),
});
const { graphvizPlugin } = await import(distUrl("plugin-graphviz").href);
const { d2Plugin } = await import(distUrl("plugin-d2").href);
const { echartsPlugin } = await import(distUrl("plugin-echarts").href);
// The engines' own time limits are lifted too: a slow draw is what is being measured.
const slowHost = () => createServerHost({ drawTimeoutMs: 600_000 });
// Past this median a size is not worth the wait: larger sizes are skipped for that series.
const giveUpMs = 3_000;

/** Whole numbered units up to at least `bytes`. */
function numbered(unit, bytes) {
	let text = "";
	for (let index = 0; text.length < bytes; index++) text += unit(index);
	return text;
}

/** `count` numbered units. */
function repeated(unit, count) {
	let text = "";
	for (let index = 0; index < count; index++) text += unit(index);
	return text;
}

async function drawnDiagram(children, plugins) {
	const tree = await toHast({ children, plugins, host: slowHost() });
	if (JSON.stringify(tree).includes('"poster":')) return;
	// The fallback keeps no reason: draw the body once more, directly, to report the engine's.
	const kind = plugins[0].blockKinds[0];
	const body = children.split("\n").slice(1, -2).join("\n");
	const reason = await Promise.resolve(
		kind.draw(body, { theme: defaultLightTheme, side: "server", input: { source: body } }),
	).then(
		(drawn) => drawn.reason ?? "the poster was refused when sealed",
		(error) => error.message,
	);
	throw new Error(`the diagram was not drawn: ${reason}`);
}

// Each node links far behind it: many crossings, the slow case for a layout.
const denseEdge = (i) => `n${i} -> n${(i * 13) % 97}`;
// Graphviz: two such edges per node, the densest case the edge cap must hold (research R4).
const denseEdges = (count) =>
	repeated((i) => `n${i >> 1} -> n${i % 2 ? (i * 29) % 89 : (i * 13) % 97};\n`, count);
const graphviz = [lifted(graphvizPlugin(), { anyBody: true })];
const dotBlock = (layout) => (edges, run) =>
	`\`\`\`dot\ndigraph {\nlayout=${layout};\n${denseEdges(edges)}run${run};\n}\n\`\`\`\n`;

const series = [
	...["dot", "neato", "twopi", "osage", "patchwork", "circo", "fdp"].map((layout) => ({
		name: `Graphviz ${layout}`,
		unit: "edges",
		sizes: [50, 100, 150, 200, 300],
		plugins: graphviz,
		block: dotBlock(layout),
	})),
	{
		name: "D2",
		unit: "KB",
		sizes: [1_000, 5_000, 10_000, 20_000],
		plugins: [lifted(d2Plugin({ timeoutMs: 600_000 }))],
		block: (size, run) =>
			`\`\`\`d2\n${numbered((i) => `${denseEdge(i)}: e${i}\n`, size)}run${run}\n\`\`\`\n`,
	},
	{
		name: "ECharts",
		unit: "KB",
		sizes: [1_000, 5_000, 20_000, 100_000, 200_000],
		plugins: [lifted(echartsPlugin())],
		block: (size, run) => {
			const data = numbered((i) => `${(i * 37) % 101},`, size);
			return `\`\`\`echarts\n{"xAxis":{"type":"category"},"yAxis":{"type":"value"},"series":[{"type":"line","data":[${data}${run}]}]}\n\`\`\`\n`;
		},
	},
];
for (const diagram of series) {
	for (const size of diagram.sizes) {
		const label = `${diagram.name} ${diagram.unit === "KB" ? `${size / 1000} KB` : `${size} edges`}`;
		// An engine may refuse a source on its own (D2 stops past 1,024 layout objects; the sealer
		// past 2,000,000 characters of SVG): that size is reported, and larger ones skipped.
		const before = performance.now();
		const ms = await time((run) => drawnDiagram(diagram.block(size, run), diagram.plugins)).catch(
			(error) => error,
		);
		if (ms instanceof Error) {
			console.log(`${label}: ${ms.message} (after ${(performance.now() - before).toFixed(0)} ms)`);
			break;
		}
		console.log(`${label}: ${ms.toFixed(1)} ms`);
		if (ms > giveUpMs) break;
	}
}

const corpus = fileURLToPath(
	new URL("../../core/test/fixtures/sanitize-svg/corpus/", import.meta.url),
);
for (const file of readdirSync(corpus).toSorted()) {
	const text = readFileSync(`${corpus}${file}`, "utf8");
	const ms = await time(() => {
		const result = sanitizeSvg(text, { scope: "pm-measure" });
		if (!result.ok) throw new Error(`${file}: ${result.reason}`);
	});
	console.log(`sanitizeSvg ${file} (${text.length} B): ${ms.toFixed(2)} ms`);
}
