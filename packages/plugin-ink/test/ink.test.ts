import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defaultDarkTheme, defaultLightTheme, type EngineTheme, toHastSync } from "@playmd/core";
import type { Element, Root, RootContent } from "hast";
import { describe, expect, it } from "vitest";
import { inkPlugin } from "../src/index.js";

// US5 scenarios 3 and 4 on ink.md (FR-021, FR-022; data-model.md EngineTheme.palette).

const fixture = readFileSync(
	join(import.meta.dirname, "../../core/test/fixtures/blocks/ink.md"),
	"utf8",
);

function allElements(node: Root | RootContent): Element[] {
	if (node.type !== "element" && node.type !== "root") return [];
	const found: Element[] = node.type === "element" ? [node] : [];
	for (const child of node.children) found.push(...allElements(child));
	return found;
}

function textOf(node: RootContent): string {
	if (node.type === "text") return node.value;
	return "children" in node ? node.children.map(textOf).join("") : "";
}

/** The style of each span or mark, by its text. Fails if any of them became an error box. */
function styles(theme: EngineTheme): Map<string, unknown> {
	const tree = toHastSync({ children: fixture, plugins: [inkPlugin()], theme });
	const tags = allElements(tree).map((element) => element.tagName);
	expect(tags).not.toContain("playmd-inline");
	expect(tags.filter((tag) => tag === "span" || tag === "mark")).toHaveLength(14);
	const found = new Map<string, unknown>();
	for (const element of allElements(tree)) {
		if (element.tagName === "span" || element.tagName === "mark") {
			found.set(textOf(element), element.properties.style);
		}
	}
	return found;
}

describe("ink.md with a theme", () => {
	it.each([
		["the light theme", defaultLightTheme],
		["the dark theme", defaultDarkTheme],
	])("takes every colour from %s", (_name, theme) => {
		const found = styles(theme);
		const palette = theme.palette;
		for (const name of ["red", "orange", "yellow", "green", "blue", "purple", "gray"] as const) {
			expect(found.get(name)).toBe(`color: ${palette[name]?.text}`);
		}
		expect(found.get("on red")).toBe(`background-color: ${palette.red?.background}`);
		expect(found.get("on green")).toBe(`background-color: ${palette.green?.background}`);
		expect(found.get("both")).toBe(
			`color: ${palette.blue?.text}; background-color: ${palette.yellow?.background}`,
		);
		expect(found.get("highlighted")).toBe(`background-color: ${palette.yellow?.background}`);
	});

	it("leaves a span unstyled when the theme lacks its colour", () => {
		const found = styles({ ...defaultLightTheme, palette: { red: defaultLightTheme.palette.red } });
		expect(found.get("red")).toBe(`color: ${defaultLightTheme.palette.red?.text}`);
		expect(found.get("green")).toBeUndefined();
		expect(found.get("on green")).toBeUndefined();
		expect(found.get("highlighted")).toBeUndefined();
	});

	it("keeps the palette class names, for a consumer's CSS", () => {
		const tree = toHastSync({ children: fixture, plugins: [inkPlugin()] });
		const both = allElements(tree).find((element) => textOf(element) === "both");
		expect(both?.properties.className).toEqual(["blue", "bg-yellow"]);
	});

	it("lets no style, event attribute or other class through (FR-021)", () => {
		const tree = toHastSync({ children: fixture, plugins: [inkPlugin()] });
		const spans = allElements(tree).filter((element) =>
			["not a palette class", "styled", "clicky"].includes(textOf(element)),
		);
		expect(spans).toHaveLength(3);
		for (const span of spans) expect(span.properties).toEqual({});
		const json = JSON.stringify(tree.children, (key, value) =>
			key === "data" ? undefined : value,
		);
		for (const text of ["shiny", "color: red", "onclick", "alert"]) {
			expect(json).not.toContain(text);
		}
	});
});
