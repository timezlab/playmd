import type { BlockInput } from "@playmd/core";
import { describe, expect, it } from "vitest";
import { graphvizPlugin } from "../src/index.js";

// Spec 004 SC-008 (render-cost.md, "Graphviz"): Graphviz lays out on the page's own thread, so
// a timer cannot stop it. `parse` bounds what a body may ask of it before it is drawn: edges,
// the layout engine, and the attributes that set how long Graphviz may work.

const kind = graphvizPlugin().blockKinds[0];

function parse(source: string) {
	if (!kind) throw new Error("no dot kind");
	const input: BlockInput = { source, attributes: {}, display: "block", line: 1 };
	return kind.parse(input);
}

const names = (prefix: string, count: number) =>
	Array.from({ length: count }, (_, index) => `${prefix}${index}`).join(" ");

describe("edges", () => {
	it("accepts 150 edges", () => {
		const chain = Array.from({ length: 151 }, (_, index) => `n${index}`).join(" -> ");
		expect(parse(`digraph { ${chain} }`).ok).toBe(true);
	});

	it("refuses 151 edges written one by one", () => {
		const chain = Array.from({ length: 152 }, (_, index) => `n${index}`).join(" -> ");
		const result = parse(`digraph { ${chain} }`);
		expect(result).toMatchObject({ ok: false, reason: expect.stringContaining("150") });
	});

	it("counts edges written without spaces, and numerals as IDs", () => {
		const chain = Array.from({ length: 152 }, (_, index) => `n${index}`).join("->");
		expect(parse(`digraph{${chain}}`).ok).toBe(false);
		const numbers = Array.from({ length: 152 }, (_, index) => `-${index}.5`).join("--");
		expect(parse(`graph{${numbers}}`).ok).toBe(false);
	});

	it("counts every pair of a set notation: {13 nodes} -> {13 nodes} is 169 edges", () => {
		const result = parse(`digraph { {${names("a", 13)}} -> {${names("b", 13)}} }`);
		expect(result).toMatchObject({ ok: false, reason: expect.stringContaining("169") });
	});

	it("counts a chain through a set: a -> {b c} -> d is 4 edges", () => {
		const tooMany = `a -> {b c} -> d; `.repeat(38);
		// 38 statements of 4 edges each: 152.
		expect(parse(`digraph { ${tooMany} }`).ok).toBe(false);
		expect(parse(`digraph { ${`a -> {b c} -> d; `.repeat(37)} }`).ok).toBe(true);
	});

	it("does not count arrows inside labels, comments or attribute lists", () => {
		const label = `a [label="${"-> ".repeat(200)}"]; // ${"-> ".repeat(200)}`;
		expect(parse(`digraph { ${label} }`).ok).toBe(true);
	});
});

describe("attributes that set how long Graphviz works", () => {
	it.each([
		["nslimit", "digraph { graph [nslimit=1000000000]; a -> b }"],
		["nslimit1", "digraph { nslimit1=1e9; a -> b }"],
		["mclimit", 'digraph { "mclimit"="1000"; a -> b }'],
		["searchsize", "digraph { searchsize = 100000; a -> b }"],
		["maxiter", "graph { maxiter=10000000; a -- b }"],
		["epsilon", "graph { epsilon=0; a -- b }"],
		["remincross", "digraph { remincross=true; a -> b }"],
		["a name split with +", 'digraph { "ns" + "limit"=5; a -> b }'],
	])("refuses %s", (_name, source) => {
		expect(parse(source)).toMatchObject({ ok: false, reason: expect.stringContaining("refused") });
	});

	it("keeps the same words in a label", () => {
		expect(parse('digraph { a [label="epsilon and maxiter"]; a -> b }').ok).toBe(true);
	});
});

describe("layouts", () => {
	it.each(["dot", "neato", "twopi", "osage", "patchwork"])("accepts layout=%s", (layout) => {
		expect(parse(`digraph { layout="${layout}"; a -> b }`).ok).toBe(true);
	});

	it.each(["circo", "fdp", "sfdp", "nop"])(
		"refuses layout=%s, which is slow or unbounded",
		(layout) => {
			const result = parse(`digraph { graph [layout=${layout}]; a -> b }`);
			expect(result).toMatchObject({ ok: false, reason: expect.stringContaining(layout) });
		},
	);
});
