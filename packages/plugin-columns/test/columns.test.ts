import { readFileSync } from "node:fs";
import { join } from "node:path";
import { toHastSync } from "@playmd/core";
import type { Element, Root, RootContent } from "hast";
import { describe, expect, it } from "vitest";
import { columnsPlugin } from "../src/index.js";

// US5 scenarios 1 and 2 on columns.md (FR-020; data-model.md ColumnsOptions).

const fixture = readFileSync(
	join(import.meta.dirname, "../../core/test/fixtures/blocks/columns.md"),
	"utf8",
);

function elementsOf(node: Root | RootContent): Element[] {
	if (node.type !== "element" && node.type !== "root") return [];
	const children: readonly RootContent[] = node.children;
	return children.filter((child): child is Element => child.type === "element");
}

function classOf(element: Element): string[] {
	const value = element.properties.className;
	return Array.isArray(value) ? value.map(String) : [];
}

/** The top-level `div.playmd-columns` rows of a render, in order. */
function rows(tree: Root): Element[] {
	return elementsOf(tree).filter((element) => classOf(element).includes("playmd-columns"));
}

function stylesOf(row: Element): string[] {
	return elementsOf(row).map((column) => String(column.properties.style ?? ""));
}

const flexible = "flex: 1 1 0; min-width: 25%";

describe("columns.md with the default limits", () => {
	const tree = toHastSync({ children: fixture, plugins: [columnsPlugin()] });
	const [widths, equal, invalid, many, nested] = rows(tree);

	it("lays out a container as a wrapping flex row", () => {
		expect(rows(tree)).toHaveLength(5);
		expect(widths?.properties.style).toBe("display: flex; flex-wrap: wrap");
	});

	it("gives a column its percentage width", () => {
		expect(widths && stylesOf(widths)).toEqual(["flex: 0 0 40%", "flex: 0 0 60%"]);
	});

	it("leaves a column with no width flexible", () => {
		expect(equal && stylesOf(equal)).toEqual([flexible, flexible, flexible]);
	});

	it("ignores an invalid width, and raises one below the minimum", () => {
		expect(invalid && stylesOf(invalid)).toEqual([
			flexible,
			flexible,
			flexible,
			flexible,
			"flex: 0 0 20%",
		]);
	});

	it("wraps columns past maxColumns: each flexible column takes at least 1/4 of the row", () => {
		expect(many && stylesOf(many)).toEqual(Array(5).fill(flexible));
	});

	it("lays out nested columns at each level", () => {
		const [left, right] = nested ? elementsOf(nested) : [];
		expect(right?.properties.style).toBe(flexible);
		const inner = left ? elementsOf(left).filter((e) => classOf(e).includes("playmd-columns")) : [];
		expect(inner).toHaveLength(1);
		expect(inner[0] && stylesOf(inner[0])).toEqual([flexible, flexible]);
	});

	it("leaves a column outside columns as a plain div", () => {
		const stray = elementsOf(tree).at(-1);
		expect(stray).toMatchObject({ tagName: "div", properties: {} });
	});
});

describe("the consumer's limits", () => {
	it("uses maxColumns and minColumnWidth", () => {
		const plugins = [columnsPlugin({ maxColumns: 2, minColumnWidth: 10 })];
		const tree = toHastSync({ children: fixture, plugins });
		const [, equal, invalid] = rows(tree);
		expect(equal && stylesOf(equal)[0]).toBe("flex: 1 1 0; min-width: 50%");
		expect(invalid && stylesOf(invalid).at(-1)).toBe("flex: 0 0 10%");
	});

	it("rounds a third down, so three columns fit in a row", () => {
		const tree = toHastSync({
			children: ":::: columns\n::: column\na\n:::\n::::\n",
			plugins: [columnsPlugin({ maxColumns: 3 })],
		});
		expect(stylesOf(rows(tree)[0] as Element)).toEqual(["flex: 1 1 0; min-width: 33.333%"]);
	});

	it.each([{ maxColumns: 0 }, { maxColumns: 2.5 }, { minColumnWidth: 0 }, { minColumnWidth: 101 }])(
		"throws at setup for %o",
		(options) => {
			expect(() => columnsPlugin(options)).toThrow(/columnsPlugin/);
		},
	);
});

describe("text that is not a clean fixture", () => {
	it.each([
		"",
		":::: columns\n::::\n",
		":::: columns\nloose text\n::::\n",
		":::: columns\n::: {.column width}\nflag\n:::\n::::\n",
		":::: columns\n::: column\nunclosed",
	])("does not throw for %j", (children) => {
		expect(() => toHastSync({ children, plugins: [columnsPlugin()] })).not.toThrow();
	});
});
