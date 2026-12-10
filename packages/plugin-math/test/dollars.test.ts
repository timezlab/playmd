import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Plugin, repairBlock, splitBlocks, toHastSync } from "@playmd/core";
import type { Element, Root, RootContent } from "hast";
import { describe, expect, it } from "vitest";
import { mathPlugin } from "../src/index.js";

// The dollar syntax (research R2, US1 scenario 3, SC-010, FR-018) and its streaming helpers
// (data-model.md MarkdownExtension.fenceMarkers and MarkdownExtension.repair).

const fixture = readFileSync(
	join(import.meta.dirname, "../../core/test/fixtures/blocks/math.md"),
	"utf8",
);
const math = mathPlugin();
const markers = math.markdown?.fenceMarkers ?? [];
const repair = (text: string) =>
	repairBlock(text, { repairs: [math.markdown?.repair ?? ((t) => t)] });

interface Found {
	readonly tagName: string;
	readonly kind: string | undefined;
	readonly source: string;
	readonly display: boolean;
}

function blocks(tree: Root): Found[] {
	const found: Found[] = [];
	const walk = (node: Root | RootContent) => {
		if (node.type === "element" && node.tagName.startsWith("playmd-")) {
			const block = node.data?.playmdBlock?.block;
			found.push({
				tagName: node.tagName,
				kind: block?.kind,
				source: block?.source ?? "",
				display: block && "input" in block ? block.input.attributes.display === true : false,
			});
			return;
		}
		if ("children" in node) for (const child of node.children) walk(child);
	};
	walk(tree);
	return found;
}

function textOf(node: Root | RootContent): string {
	if (node.type === "text") return node.value;
	if ("children" in node) return node.children.map(textOf).join("");
	return "";
}

function paragraph(tree: Root, startsWith: string): Element | undefined {
	return tree.children.find(
		(node): node is Element =>
			node.type === "element" && node.tagName === "p" && textOf(node).startsWith(startsWith),
	);
}

const render = (children: string, plugins: Plugin[] = [math]) => toHastSync({ children, plugins });

describe("dollar math", () => {
	const tree = render(fixture);
	const found = blocks(tree);

	it("makes every `$...$` an inline math block", () => {
		expect(found.filter((block) => block.kind === "math-inline" && !block.display)).toEqual([
			{ tagName: "playmd-inline", kind: "math-inline", source: "E = mc^2", display: false },
			{ tagName: "playmd-inline", kind: "math-inline", source: "\\pi r^2", display: false },
		]);
	});

	it("makes `$$...$$` inside a paragraph inline math with display", () => {
		expect(found.filter((block) => block.display)).toEqual([
			{ tagName: "playmd-inline", kind: "math-inline", source: "\\int_0^1 x\\,dx", display: true },
		]);
	});

	it("makes a `$$` fence and a math fence a block", () => {
		expect(found.filter((block) => block.tagName === "playmd-block")).toEqual([
			{
				tagName: "playmd-block",
				kind: "math",
				source: "\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}",
				display: false,
			},
			{ tagName: "playmd-block", kind: "math", source: "a^2 + b^2 = c^2", display: false },
			{ tagName: "playmd-block", kind: "math", source: "", display: false },
		]);
	});

	it.each([
		["It costs $5 and $10 at the shop."],
		["A ticket is $ 5 at the door."],
		["Salaries of $20,000 and $30,000 were offered."],
		["The price is US$3 today, or $4.50 tomorrow."],
		["Pay $5, then $6, then $7."],
		["A literal $ sign, and $x$ escaped."],
	])("keeps the price line as text: %s", (line) => {
		const found = paragraph(tree, line.slice(0, 12));
		expect(found && textOf(found)).toBe(line);
		expect(found && blocks({ type: "root", children: [found] })).toEqual([]);
	});

	it("keeps `$` as text without the plugin", () => {
		const plain = render("Energy is $E = mc^2$.\n\n$$\nx\n$$\n", []);
		expect(blocks(plain)).toEqual([]);
		expect(textOf(plain)).toContain("$E = mc^2$");
	});

	it("does not take a `$` run of three inside a paragraph", () => {
		expect(blocks(render("a $$$x$$$ b\n"))).toEqual([]);
	});

	// KaTeX refuses a `$` inside a formula, so these are error blocks; their source is what counts.
	it("does not close on a `$` that follows a space, or that a digit follows", () => {
		expect(blocks(render("$a $b$\n")).map((block) => block.source)).toEqual(["a $b"]);
		expect(blocks(render("$a$1 and $b$\n")).map((block) => block.source)).toEqual(["a$1 and $b"]);
	});
});

describe("the `$$` fence marker", () => {
	it("keeps a `$$` block with a blank line in it as one block", () => {
		const text = "Before.\n\n$$\na\n\nb\n$$\n\nAfter.\n";
		const split = splitBlocks(text, { fenceMarkers: markers });
		expect(split.blocks.map((block) => block.text)).toEqual([
			"Before.\n\n",
			"$$\na\n\nb\n$$\n",
			// As after a container (S2), the blank line after the closer starts the next block.
			"\nAfter.\n",
		]);
	});

	it("leaves the block open until its closer line ends", () => {
		const open = splitBlocks("$$\na\n\nb\n$$", { fenceMarkers: markers });
		expect(open.blocks.map((block) => [block.text, block.closed])).toEqual([
			["$$\na\n\nb\n$$", false],
		]);
		const closed = splitBlocks("$$\na\n\nb\n$$\n", { fenceMarkers: markers });
		expect(closed.blocks.map((block) => [block.text, block.closed])).toEqual([
			["$$\na\n\nb\n$$\n", true],
		]);
	});

	it("is a paragraph break, not a block, without the marker", () => {
		expect(splitBlocks("$$\na\n\nb\n$$\n").blocks.length).toBeGreaterThan(1);
	});
});

describe("the dollar repair", () => {
	it.each([
		["the energy $E = mc", "the energy $E = mc$"],
		["display $$\\int x", "display $$\\int x$$"],
		["it costs $5 and", "it costs $5 and"],
		["closed $x$ and $y", "closed $x$ and $y$"],
		// remend trims a trailing space first, so the repair sees "$x" and closes it.
		["a trailing space $x ", "a trailing space $x$"],
		["a blank line ends it $x\n\nnext", "a blank line ends it $x\n\nnext"],
		["escaped \\$x", "escaped \\$x"],
		["in code `$x", "in code `$x`"],
		["$$\n\\frac{1}{2}", "$$\n\\frac{1}{2}"],
	])("repairs %j to %j", (text, expected) => {
		expect(repair(text)).toBe(expected);
	});

	it("ignores a repair that does not only append", () => {
		expect(repairBlock("abc", { repairs: [() => "xyz"] })).toBe("abc");
		expect(repairBlock("abc", { repairs: [() => "abc!"] })).toBe("abc!");
	});

	it("ignores a repair that throws", () => {
		const throwing = () => {
			throw new Error("boom");
		};
		expect(repairBlock("abc *x", { repairs: [throwing] })).toBe(repairBlock("abc *x"));
	});
});
