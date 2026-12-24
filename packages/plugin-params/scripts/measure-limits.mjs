// The cost of the worst documents the limits of src/limits.ts allow (spec 005 T035, research R3):
// evaluating them on open, and after one move of a slider. Needs the built dist/. The rule for the
// limits: a median under 200 ms on open and under 50 ms for a change. What React and the browser
// add is measured in packages/react/test-browser/params.spec.mjs. Record both in
// docs/reference/render-cost.md.
import { BoundDocument } from "../dist/document/bound-document.js";
import { parseFormula } from "../dist/expression/parse-formula.js";
import * as limits from "../dist/limits.js";

const runs = 5;
const longest = limits.MAX_FORMULA_LENGTH;
const rows = limits.MAX_ARRAY_LENGTH;
/** More blocks than the document's budget pays for, so each case fills it. */
const manyBlocks = 5_000;

const data = [
	{ name: "d", columns: [{ name: "v", cells: Array.from({ length: rows }, (_, row) => row / 7) }] },
];
const array = `(x * range(${rows}))`;

/** Each formula reads the slider `x`; its work is in one operation that touches every item. */
const cases = {
	"sums of arrays": `sum(${array}) + sum(${array})`,
	"arithmetic on arrays": `sum(-${array} * 2 + 1)`,
	"a comparison and where": `sum(where(col(d, "v"), col(d, "v") > x))`,
	"max of two arrays": `sum(max(${array}, range(1, ${rows + 1})))`,
	"round to 3 digits": `sum(round(${array} / 7, 3))`,
	"round to 10 digits": `sum(round(${array} / 7, 10))`,
	"pow, exp and log": `sum(log(exp(pow(${array} / ${rows}, 1.5))))`,
	"no array, shortest": "x",
	"no array, longest": `${"x+".repeat(longest / 2 - 1)}1`,
};

const median = (times) => times.toSorted((a, b) => a - b)[Math.floor(times.length / 2)];

function time(work) {
	const started = performance.now();
	work();
	return performance.now() - started;
}

function measure(spec) {
	const json = {
		parameters: [{ name: "x", type: "number", default: 1 }],
		data,
		blocks: Array.from({ length: manyBlocks }, (_, id) => ({
			id,
			kind: "binding",
			spec,
			live: true,
			compare: false,
		})),
	};
	const times = { open: [], change: [] };
	let evaluated = 0;
	// One warm-up run first.
	for (let run = 0; run <= runs; run++) {
		let document;
		const open = time(() => {
			document = new BoundDocument(json);
			document.open();
		});
		const values = new Map([["x", 1 - run / 1_000]]);
		let pass;
		const change = time(() => {
			pass = document.next(document.open(), values, values);
		});
		evaluated = [...pass.values()].filter((entry) => !entry.ranOut).length;
		if (run === 0) continue;
		times.open.push(open);
		times.change.push(change);
	}
	return { evaluated, open: median(times.open), change: median(times.change) };
}

console.log("| Formula in every block | Blocks that fit | Open | One change |\n|---|---|---|---|");
for (const [name, spec] of Object.entries(cases)) {
	const { evaluated, open, change } = measure(spec);
	console.log(`| ${name} | ${evaluated} | ${open.toFixed(1)} ms | ${change.toFixed(1)} ms |`);
}

const deep = limits.MAX_FORMULA_DEPTH;
const parsed = {
	longest: `${"x+".repeat(longest / 2 - 1)}1`,
	deepest: `${"(".repeat(deep)}x${")".repeat(deep)}`,
};
for (const [name, source] of Object.entries(parsed)) {
	const count = 1_000;
	const total = time(() => {
		for (let index = 0; index < count; index++) parseFormula(source);
	});
	console.log(`parsing the ${name} formula: ${((total / count) * 1_000).toFixed(0)} µs`);
}
