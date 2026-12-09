import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Element, ElementContent, Root, RootContent } from "hast";
import { describe, expect, it } from "vitest";
import { type Plugin, toHast, toHastSync } from "../src/index.js";

// ADR 0007's syntax, switched on by a plugin (User Story 4, FR-013 to FR-018).

const syntaxPlugin: Plugin = { name: "test-syntax", blockKinds: [], syntax: true };
const plugins = [syntaxPlugin];
const fixture = readFileSync(
	resolve("packages/core/test/fixtures/streaming/plain-syntax.md"),
	"utf8",
);

function elements(nodes: readonly (RootContent | ElementContent)[]): Element[] {
	return nodes.filter((node): node is Element => node.type === "element");
}

function first(tree: Root): Element {
	const element = elements(tree.children)[0];
	if (!element) throw new Error("expected an element");
	return element;
}

/** The tree as JSON with no positions, which differ with the length of an opener. */
function shape(value: unknown): unknown {
	return JSON.parse(
		JSON.stringify(value, (key, field) => (key === "position" ? undefined : field)),
	);
}

function html(markdown: string): string {
	return JSON.stringify(toHastSync({ children: markdown, plugins }));
}

describe("with no syntax plugin", () => {
	it("renders the syntax as S1 does", () => {
		expect(toHastSync({ children: fixture, plugins: [] })).toEqual(
			toHastSync({ children: fixture }),
		);
		expect(JSON.stringify(toHastSync({ children: fixture }))).not.toContain('"mark"');
	});
});

describe("containers", () => {
	it("give the same div for `::: {.box}` and `::: box`", () => {
		const fromClass = first(toHastSync({ children: "::: {.box}\na\n:::\n", plugins }));
		const fromWord = first(toHastSync({ children: "::: box\na\n:::\n", plugins }));
		expect(fromClass.tagName).toBe("div");
		expect(fromClass.properties).toEqual({});
		expect(fromClass.data).toMatchObject({ playmd: { kind: "box" } });
		expect(fromWord.tagName).toBe("div");
		expect(fromWord.properties).toEqual({});
		expect(fromWord.data).toMatchObject({ playmd: { kind: "box" } });
		expect(shape(fromWord.children)).toEqual(shape(fromClass.children));
	});

	it("keep the attributes for plugins, not in properties", () => {
		const div = first(
			toHastSync({ children: '::: {.note .wide #n1 style="x" onclick="y"}\na\n:::\n', plugins }),
		);
		expect(div.properties).toEqual({});
		expect(div.data).toEqual({
			playmd: {
				kind: "note",
				attributes: { class: "note wide", id: "n1", style: "x", onclick: "y" },
			},
		});
	});

	it("nest, and any closer of three or more colons closes the innermost", () => {
		const outer = first(
			toHastSync({ children: ":::: outer\n::: inner\ndeep\n:::\n::::\n", plugins }),
		);
		expect(outer.data).toMatchObject({ playmd: { kind: "outer" } });
		const inner = elements(outer.children)[0];
		expect(inner?.data).toMatchObject({ playmd: { kind: "inner" } });

		const short = first(toHastSync({ children: "::: a\n::: b\nx\n::::::\ny\n:::\n", plugins }));
		expect(short.data).toMatchObject({ playmd: { kind: "a" } });
		const children = elements(short.children);
		expect(children.map((child) => child.tagName)).toEqual(["div", "p"]);
	});

	it("open only at column 0, outside quotes and lists", () => {
		for (const markdown of [
			"> ::: x\n> a\n> :::\n",
			"- ::: x\n  a\n  :::\n",
			"  ::: x\na\n:::\n",
		]) {
			expect(html(markdown), markdown).not.toContain('"div"');
		}
	});

	it("leave `:::` inside a code fence as code", () => {
		const div = first(toHastSync({ children: "::: a\n```\n:::\n```\nb\n:::\n", plugins }));
		expect(div.tagName).toBe("div");
		const [pre, paragraph] = elements(div.children);
		expect(pre?.tagName).toBe("pre");
		expect(JSON.stringify(pre)).toContain(":::");
		expect(paragraph?.tagName).toBe("p");
	});

	it("close an unclosed container at the end", () => {
		const div = first(toHastSync({ children: "::: a\nb\n\nc", plugins }));
		expect(div.tagName).toBe("div");
		expect(elements(div.children).map((child) => child.tagName)).toEqual(["p", "p"]);
	});

	it("treat a tab after the name as white space, so `:::a<TAB>x` is text", () => {
		expect(html(":::a\tx\nb\n:::\n")).not.toContain('"div"');
		expect(first(toHastSync({ children: ":::a\t\nb\n:::\n", plugins })).data).toMatchObject({
			playmd: { kind: "a" },
		});
	});

	it("are text when the opener has something after its attributes", () => {
		expect(html("::: {.a}}\nb\n:::\n")).not.toContain('"div"');
		expect(html(":::{#i}{#i}\nb\n:::\n")).not.toContain('"div"');
		expect(html(":::\nb\n:::\n")).not.toContain('"div"');
	});
});

describe("spans and highlight", () => {
	it("give a span with palette classes only", () => {
		const paragraph = first(
			toHastSync({
				children: '[w]{.red .bg-green .blue .zzz #i style="x" onclick="y"}',
				plugins,
			}),
		);
		const span = elements(paragraph.children)[0];
		expect(span).toMatchObject({ tagName: "span", properties: { className: ["red", "bg-green"] } });
		expect(span?.properties).toEqual({ className: ["red", "bg-green"] });
	});

	it("give a span with no properties when no palette class is left", () => {
		const paragraph = first(toHastSync({ children: "[w]{.zzz}", plugins }));
		expect(elements(paragraph.children)[0]).toMatchObject({ tagName: "span", properties: {} });
	});

	it("leave `[w]` alone as in S1", () => {
		expect(toHastSync({ children: "a [w] b", plugins })).toEqual(
			toHastSync({ children: "a [w] b" }),
		);
		expect(toHastSync({ children: "[w](/u)", plugins })).toEqual(
			toHastSync({ children: "[w](/u)" }),
		);
	});

	it("give `==x==` as a mark with no properties", () => {
		const paragraph = first(toHastSync({ children: "a ==x== b", plugins }));
		expect(elements(paragraph.children)[0]).toEqual({
			type: "element",
			tagName: "mark",
			properties: {},
			children: [{ type: "text", value: "x", position: expect.anything() }],
			position: expect.anything(),
		});
	});

	it("render the fixture with every form", () => {
		const tree = toHastSync({ children: fixture, plugins });
		const text = JSON.stringify(tree);
		expect(text).toContain('"mark"');
		expect(text).toContain('"span"');
		expect(elements(tree.children).filter((node) => node.tagName === "div")).toHaveLength(2);
	});
});

describe("consumer handlers", () => {
	it("take precedence over the syntax handlers", () => {
		const tree = toHastSync({
			children: "==x==",
			plugins,
			remarkRehypeOptions: {
				handlers: {
					highlight: () => ({ type: "element", tagName: "b", properties: {}, children: [] }),
				},
			},
		});
		expect(elements(first(tree).children)[0]?.tagName).toBe("b");
	});
});

describe("a container deeper than eight levels", () => {
	function nest(levels: number): string {
		let text = "";
		for (let level = 0; level < levels; level++) text += `::: l${level}\n`;
		text += "**inner**\n";
		for (let level = 0; level < levels; level++) text += ":::\n";
		return text;
	}

	it("renders as text with the syntax off, and the text around it with the syntax on", () => {
		const children = `::: {.before}\na\n:::\n\n${nest(9)}\n==after==\n`;
		const tree = toHastSync({ children, plugins });
		const text = JSON.stringify(tree);
		expect(text).toContain("::: l8");
		expect(text).toContain('"strong"');
		expect(text).toContain('"mark"');
		const divs = elements(tree.children).filter((node) => node.tagName === "div");
		expect(divs).toHaveLength(1);
		expect(divs[0]?.data).toMatchObject({ playmd: { kind: "before" } });
	});

	it("keeps positions as in the whole text", () => {
		const children = `a\n\n${nest(9)}\nb\n`;
		const tree = toHastSync({ children, plugins });
		const last = elements(tree.children).at(-1);
		expect(last?.position?.start).toEqual({
			line: children.split("\n").length - 1,
			column: 1,
			offset: children.length - 2,
		});
	});

	it("is the same with toHast", async () => {
		const children = `x\n\n${nest(9)}`;
		expect(await toHast({ children, plugins })).toEqual(toHastSync({ children, plugins }));
	});

	it("leaves eight levels as nested divs", () => {
		const tree = toHastSync({ children: nest(8), plugins });
		expect(JSON.stringify(tree)).not.toContain("::: l");
		expect(first(tree).tagName).toBe("div");
	});
});
