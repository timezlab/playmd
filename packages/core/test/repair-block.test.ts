import type { Element, Nodes } from "hast";
import { describe, expect, it } from "vitest";
import { repairBlock, toHastSync } from "../src/index.js";

// Stage 2 (ADR 0008): only the open block is repaired, and only what spec FR-008 to FR-011
// name. The cases check the rendered tree, since that is what a reader sees.

function elements(node: Nodes): Element[] {
	const found: Element[] = node.type === "element" ? [node] : [];
	if ("children" in node) for (const child of node.children) found.push(...elements(child));
	return found;
}

function render(text: string) {
	return toHastSync({ children: repairBlock(text) });
}

describe("repairBlock", () => {
	it("closes dangling strong, emphasis and inline code", () => {
		expect(repairBlock("**bo")).toBe("**bo**");
		expect(elements(render("**bo")).map((element) => element.tagName)).toContain("strong");
		expect(elements(render("*em")).map((element) => element.tagName)).toContain("em");
		expect(elements(render("`co")).map((element) => element.tagName)).toContain("code");
	});

	it("turns a half-typed link into its text, with no made-up target", () => {
		const tree = render("see [wor");
		expect(elements(tree).some((element) => element.tagName === "a")).toBe(false);
		expect(JSON.stringify(tree)).not.toContain("streamdown:");
	});

	it("leaves no image URL that survives either URL transform", () => {
		for (const text of ["![alt](ur", "![alt](https://example.com/a.p", "![al"]) {
			const sources = elements(render(text))
				.filter((element) => element.tagName === "img")
				.map((element) => element.properties.src);
			for (const source of sources) expect(source ?? "").toBe("");
		}
	});

	it("does not close a code fence", () => {
		expect(repairBlock("```python\nprint(1)\n")).toBe("```python\nprint(1)\n");
	});

	it("does not close math, which has no plugin yet", () => {
		expect(repairBlock("$$x + 1")).toBe("$$x + 1");
		expect(repairBlock("costs $5 and")).toBe("costs $5 and");
	});

	it("leaves `==` alone while the syntax is off", () => {
		expect(repairBlock("==mar")).toBe("==mar");
	});

	it("closes a dangling `==` with the syntax on, as a mark", () => {
		const syntax = { syntax: true };
		expect(repairBlock("==mar", syntax)).toBe("==mar==");
		expect(repairBlock("a ==b== and ==mar\n", syntax)).toBe("a ==b== and ==mar==\n");
		const tree = toHastSync({
			children: repairBlock("==mar", syntax),
			plugins: [{ name: "test-syntax", blockKinds: [], syntax: true }],
		});
		expect(elements(tree).map((element) => element.tagName)).toContain("mark");
	});

	it("does not close `==` in code, after a closed pair, at a line end or lines above", () => {
		const syntax = { syntax: true };
		for (const text of [
			"`==mar`",
			"`==mar",
			"```\n==mar\n",
			"==a==",
			"a ==",
			"a ===b",
			"\\==mar",
			"==a\n\nb",
			"==mar\n\n",
			"[x](http://a==b",
		]) {
			// The highlight handler adds nothing: the result is the repair with the syntax off.
			expect(repairBlock(text, syntax), text).toBe(repairBlock(text));
		}
	});

	it("returns a new string and never throws", () => {
		const input = "a **b [c](d";
		const output = repairBlock(input);
		expect(input).toBe("a **b [c](d");
		expect(typeof output).toBe("string");
		for (const text of ["", "*", "**", "[", "](", "`", "```", "~~", "_", "\n\n**"]) {
			expect(() => repairBlock(text)).not.toThrow();
		}
	});
});
