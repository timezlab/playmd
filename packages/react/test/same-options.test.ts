import type { Plugin } from "unified";
import { describe, expect, it } from "vitest";
import type { Options } from "../src/markdown.js";
import { sameOptions } from "../src/same-options.js";

// The equality of research R8 (data-model.md, Equality of options).

const remarkA: Plugin = () => undefined;
const remarkB: Plugin = () => undefined;
const Paragraph = () => null;
const syntaxPlugin = { name: "test", blockKinds: [], syntax: true };
const allowElement = () => true;

// Built afresh on each call, as an inline JSX prop is on each render.
function inline(overrides: Partial<Options> = {}): Options {
	return {
		children: "a",
		components: { p: Paragraph },
		plugins: [syntaxPlugin],
		rehypePlugins: [remarkB],
		remarkPlugins: [remarkA, [remarkB, { a: 1, b: "x" }]],
		remarkRehypeOptions: { clobberPrefix: "x-" },
		allowedElements: ["p", "a"],
		allowElement,
		...overrides,
	};
}

describe("sameOptions", () => {
	it("holds for new objects and arrays with the same entries", () => {
		expect(sameOptions(inline(), inline())).toBe(true);
		expect(sameOptions({ children: "a" }, { children: "a" })).toBe(true);
	});

	it.each<[string, Partial<Options>]>([
		["children", { children: "b" }],
		["a component", { components: { p: () => null } }],
		["a component added", { components: { p: Paragraph, a: Paragraph } }],
		["a remark plugin", { remarkPlugins: [remarkB, [remarkB, { a: 1, b: "x" }]] }],
		["a tuple option value", { remarkPlugins: [remarkA, [remarkB, { a: 2, b: "x" }]] }],
		["a tuple option key", { remarkPlugins: [remarkA, [remarkB, { a: 1 }]] }],
		["a rehype plugin removed", { rehypePlugins: [] }],
		["a playmd plugin", { plugins: [{ ...syntaxPlugin }] }],
		["remarkRehypeOptions", { remarkRehypeOptions: { clobberPrefix: "y-" } }],
		["allowedElements", { allowedElements: ["p"] }],
		["allowElement", { allowElement: () => true }],
		["urlTransform", { urlTransform: (url: string) => url }],
		["isStreaming", { isStreaming: true }],
		["skipHtml", { skipHtml: true }],
	])("fails when %s changes", (_label, change) => {
		expect(sameOptions(inline(), inline(change))).toBe(false);
	});

	it("treats null, undefined and a missing prop alike only when both lack it", () => {
		expect(sameOptions({ children: "a", components: null }, { children: "a" })).toBe(false);
		expect(sameOptions({ children: "a", components: undefined }, { children: "a" })).toBe(true);
	});
});
