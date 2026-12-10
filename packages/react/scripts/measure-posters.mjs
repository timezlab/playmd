// The cost of drawing and sealing (spec 003, T054; docs/reference/render-cost.md).
// Times, from the built dist/ of each package:
// - one math formula and one Python code block of 1, 5, 20 and 100 KB through a server host
//   (parse, draw and seal), to check the size caps of research R11;
// - `sanitizeSvg` on each file of the SVG corpus (ADR 0008 recorded under 16 ms each).
// Prints the median of 5 runs after one warm-up run. Run `pnpm build` first.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const distUrl = (name) => new URL(`../../${name}/dist/index.js`, import.meta.url);
const dist = (name) => fileURLToPath(distUrl(name));
for (const name of ["core", "plugin-math", "plugin-code"]) {
	if (!existsSync(dist(name))) {
		throw new Error(`Missing ${dist(name)}. Run \`pnpm build\` at the repo root first.`);
	}
}
const { createServerHost, sanitizeSvg, toHast } = await import(distUrl("core").href);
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
