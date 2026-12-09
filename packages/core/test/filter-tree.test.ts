import type { Element, Nodes, Root } from "hast";
import { describe, expect, it } from "vitest";
import type { CoreOptions } from "../src/index.js";
import { toHastSync } from "../src/index.js";

// The filter of data-model.md (Options), tested on the tree with no React.

function tagNames(tree: Root): string[] {
	const names: string[] = [];
	const walk = (node: Nodes) => {
		if (node.type === "element") names.push(node.tagName);
		if ("children" in node) for (const child of node.children) walk(child);
	};
	walk(tree);
	return names;
}

function textOf(node: Nodes): string {
	if (node.type === "text") return node.value;
	return "children" in node ? node.children.map(textOf).join("") : "";
}

describe("filterTree: removed props", () => {
	// react-markdown's 17 removed props, with the prop that replaces each where there is one,
	// less `plugins`: S2 gives that name to playmd plugins (research R3).
	const removed: Array<[string, string | undefined]> = [
		["astPlugins", undefined],
		["allowDangerousHtml", undefined],
		["allowNode", "allowElement"],
		["allowedTypes", "allowedElements"],
		["className", undefined],
		["disallowedTypes", "disallowedElements"],
		["escapeHtml", undefined],
		["includeElementIndex", undefined],
		["includeNodeIndex", undefined],
		["linkTarget", undefined],
		["rawSourcePos", undefined],
		["renderers", "components"],
		["source", "children"],
		["sourcePos", undefined],
		["transformImageUri", "urlTransform"],
		["transformLinkUri", "urlTransform"],
	];

	it.each(removed)("throws on `%s`, naming what to do instead", (prop, replacement) => {
		// A JavaScript caller can pass any prop; the cast is the point of the test.
		const options = { children: "a", [prop]: true } as CoreOptions;
		const advice = replacement ? `use \`${replacement}\` instead` : "remove it";
		expect(() => toHastSync(options)).toThrow(`Unexpected \`${prop}\` prop, ${advice}`);
	});

	it("ignores a removed prop that is inherited, not own", () => {
		const options = Object.create({ source: "a" }) as CoreOptions;
		expect(() => toHastSync(options)).not.toThrow();
	});
});

describe("plugins", () => {
	const syntaxPlugin = { name: "test", blockKinds: [], syntax: true };

	it("takes playmd plugin objects", () => {
		expect(() => toHastSync({ children: "a", plugins: [syntaxPlugin] })).not.toThrow();
		expect(() => toHastSync({ children: "a", plugins: [] })).not.toThrow();
		expect(() => toHastSync({ children: "a", plugins: null })).not.toThrow();
	});

	it.each([
		["a function", () => undefined],
		["a [plugin, options] tuple", [() => undefined, {}]],
		["an object with no name", { blockKinds: [] }],
	])("throws on %s, naming `remarkPlugins`", (_label, entry) => {
		// A JavaScript caller moving from react-markdown 5 can pass remark plugins here.
		const options = { children: "a", plugins: [entry] } as unknown as CoreOptions;
		expect(() => toHastSync(options)).toThrow(
			"`plugins` takes playmd plugins; pass remark plugins in `remarkPlugins`",
		);
	});
});

describe("filterTree: elements", () => {
	it("throws when both allowedElements and disallowedElements are set", () => {
		expect(() =>
			toHastSync({ children: "a", allowedElements: ["p"], disallowedElements: ["a"] }),
		).toThrow(
			"Unexpected combined `allowedElements` and `disallowedElements`, expected one or the other",
		);
	});

	it("drops elements not in allowedElements, with their children", () => {
		const tree = toHastSync({ children: "# *a*\n* b", allowedElements: ["h1", "li", "ul"] });
		expect(tagNames(tree)).toEqual(["h1", "ul", "li"]);
		expect(textOf(tree)).not.toContain("a");
	});

	it("drops elements in disallowedElements", () => {
		const tree = toHastSync({ children: "# *a*", disallowedElements: ["em"] });
		expect(tagNames(tree)).toEqual(["h1"]);
	});

	it("unwraps instead of dropping with unwrapDisallowed", () => {
		const tree = toHastSync({
			children: "# *a*",
			disallowedElements: ["em"],
			unwrapDisallowed: true,
		});
		expect(tagNames(tree)).toEqual(["h1"]);
		expect(textOf(tree)).toBe("a");
	});

	it("runs allowElement after the lists, with the index and the parent", () => {
		const seen: Array<[string, number, string | undefined]> = [];
		const tree = toHastSync({
			children: "*a* **b**",
			allowElement(element, index, parent) {
				const parentName = parent?.type === "element" ? (parent as Element).tagName : parent?.type;
				seen.push([element.tagName, index, parentName]);
				return element.tagName !== "em";
			},
		});
		expect(tagNames(tree)).toEqual(["p", "strong"]);
		expect(seen).toContainEqual(["em", 0, "p"]);
	});
});

describe("filterTree: raw HTML", () => {
	it("turns raw HTML into text by default", () => {
		const tree = toHastSync({ children: "a<i>b</i>c" });
		expect(tagNames(tree)).toEqual(["p"]);
		expect(textOf(tree)).toBe("a<i>b</i>c");
	});

	it("drops raw HTML with skipHtml", () => {
		const tree = toHastSync({ children: "a<i>b</i>c", skipHtml: true });
		expect(textOf(tree)).toBe("abc");
	});
});
