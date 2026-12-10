import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type BlockData, createServerHost, toHast } from "@playmd/core";
import type { Element, Root, RootContent } from "hast";
import katex from "katex";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mathPlugin } from "../src/index.js";

// KaTeX through a server host (US1 scenario 1, FR-007, research R8 and R11). What KaTeX does
// with `trust: false` was recorded in T003: it does not throw, it draws the command's name in
// its error colour inside the formula.

const host = createServerHost();

async function render(children: string): Promise<Root> {
	return toHast({ children, plugins: [mathPlugin()], host });
}

function blockData(tree: Root): BlockData[] {
	const found: BlockData[] = [];
	const walk = (node: Root | RootContent) => {
		if (node.type === "element" && node.data?.playmdBlock) {
			found.push(node.data.playmdBlock);
			return;
		}
		if ("children" in node) for (const child of node.children) walk(child);
	};
	walk(tree);
	return found;
}

function elements(node: Root | RootContent): Element[] {
	const found: Element[] = [];
	if (node.type === "element") found.push(node);
	if ("children" in node) for (const child of node.children) found.push(...elements(child));
	return found;
}

function textOf(node: Root | RootContent): string {
	if (node.type === "text") return node.value;
	if ("children" in node) return node.children.map(textOf).join("");
	return "";
}

async function poster(children: string): Promise<Root> {
	const [data] = blockData(await render(children));
	expect(data?.block.state).toBe("ready");
	const tree = data?.poster;
	if (!tree) throw new Error(`no poster for ${JSON.stringify(children)}`);
	return tree;
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("math drawn on the server", () => {
	it("yields KaTeX markup whose MathML annotation holds the source", async () => {
		const tree = await poster("```math\na^2 + b^2 = c^2\n```\n");
		const all = elements(tree);
		expect(all.some((element) => String(element.properties.className).includes("katex"))).toBe(
			true,
		);
		const annotation = all.find((element) => element.tagName === "annotation");
		expect(annotation && textOf(annotation)).toBe("a^2 + b^2 = c^2");
	});

	it("draws inline math and `$$` display math", async () => {
		const tree = await render("Inline $x^2$ and display $$y$$ here.\n");
		const posters = blockData(tree).map((data) => data.poster);
		expect(posters).toHaveLength(2);
		const classes = posters.map((sealed) =>
			sealed ? elements(sealed).map((element) => String(element.properties.className)) : [],
		);
		expect(classes[0]?.some((name) => name.includes("katex-display"))).toBe(false);
		expect(classes[1]?.some((name) => name.includes("katex-display"))).toBe(true);
	});

	it("draws an empty block empty, with no engine call", async () => {
		const spy = vi.spyOn(katex, "renderToString");
		const [data] = blockData(await render("```math\n```\n"));
		expect(data?.block.state).toBe("ready");
		expect(data?.poster && textOf(data.poster)).toBe("");
		expect(spy).not.toHaveBeenCalled();
	});

	it.each([
		["\\href{javascript:alert(1)}{x}", "\\href"],
		["\\htmlClass{a}{b}", "\\htmlClass"],
		["\\url{https://example.com}", "\\url"],
		["\\includegraphics{https://example.com/a.png}", "\\includegraphics"],
	])("leaves no link, class or image for %s", async (source, command) => {
		const tree = await poster(`$$\n${source}\n$$\n`);
		const all = elements(tree);
		expect(all.filter((element) => ["a", "img", "image"].includes(element.tagName))).toEqual([]);
		expect(all.some((element) => element.properties.href !== undefined)).toBe(false);
		expect(all.some((element) => element.properties.src !== undefined)).toBe(false);
		const classNames = all.flatMap((element) =>
			Array.isArray(element.properties.className) ? element.properties.className : [],
		);
		expect(classNames).not.toContain("a");
		// KaTeX shows the refused command in its error colour, inside the formula.
		expect(textOf(tree)).toContain(command);
	});

	it("keeps the colour of `\\color`", async () => {
		const tree = await poster("$\\color{red}{x}$\n");
		const styles = elements(tree).map((element) => String(element.properties.style ?? ""));
		expect(styles.some((style) => /color:\s*red/.test(style))).toBe(true);
	});

	it("shows KaTeX's reason and the line for a formula that does not parse", async () => {
		const [data] = blockData(await render("Text.\n\n```math\nx\n\\frac{\n```\n"));
		expect(data?.block).toMatchObject({ state: "error", kind: "math", line: 5 });
		expect(data?.block.state === "error" && data.block.reason).toMatch(/expected '}'/i);
		expect(data?.poster).toBeUndefined();
	});

	it("gives an inline formula that does not parse an inline error", async () => {
		const [data] = blockData(await render("Bad $\\left( x$ here.\n"));
		expect(data?.block).toMatchObject({ state: "error", kind: "math-inline", display: "inline" });
	});

	it("does not draw a formula over 20,000 characters", async () => {
		const spy = vi.spyOn(katex, "renderToString");
		const [data] = blockData(await render(`$$\n${"x".repeat(20_001)}\n$$\n`));
		expect(data?.block).toMatchObject({ state: "fallback", note: "too large to draw" });
		expect(spy).not.toHaveBeenCalled();
	});
});

describe("the engine runs once per formula (US3 scenario 4)", () => {
	it("calls KaTeX once for a block rendered twice with one plugin", async () => {
		const plugin = mathPlugin();
		const spy = vi.spyOn(katex, "renderToString");
		const children = "$$\n\\frac{a}{b} + c\n$$\n";
		const first = await toHast({ children, plugins: [plugin], host });
		const second = await toHast({ children, plugins: [plugin], host });
		expect(spy).toHaveBeenCalledTimes(1);
		expect(blockData(second)[0]?.poster).toEqual(blockData(first)[0]?.poster);
	});
});

describe("broken formulas in a whole document (SC-008)", () => {
	// Core's tests cannot import this package (ARCHITECTURE.md, dependency direction), so the
	// real-KaTeX half of errors.md is read here; resolve.test.ts covers the rest with doubles.
	const errorsFixture = readFileSync(
		join(import.meta.dirname, "../../core/test/fixtures/blocks/errors.md"),
		"utf8",
	);

	it("shows each as an error with its kind, line and reason, and keeps the text around them", async () => {
		const tree = await render(errorsFixture);
		const blocks = blockData(tree).map((data) => data.block);
		expect(blocks).toMatchObject([
			{ state: "error", kind: "math", line: 8 },
			{ state: "error", kind: "math-inline", line: 11, display: "inline" },
			{ state: "error", kind: "math", line: 14 },
		]);
		for (const block of blocks) {
			expect(block.state === "error" && block.reason.length).toBeGreaterThan(0);
		}
		const text = textOf(tree);
		expect(text).toContain("A paragraph before the broken blocks.");
		expect(text).toContain("A paragraph after the broken blocks.");
	});
});
