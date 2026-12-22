import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	createServerHost,
	defaultDarkTheme,
	defaultLightTheme,
	type EngineTheme,
	isSealed,
	toHast,
} from "@playmd/core";
import { toHtml } from "hast-util-to-html";
import { describe, expect, it, vi } from "vitest";
import { blocks, dataOf, fenceLine, section } from "../../core/test/block-helpers.js";
import { graphvizPlugin } from "../src/index.js";

// Spec 004 US2 (FR-005 to FR-009, FR-013, FR-014; data-model.md Diagram plugin): Graphviz
// drawn on a server host, sealed, with its errors in an error box.

const fixture = readFileSync(join(import.meta.dirname, "fixtures", "diagrams.md"), "utf8");

async function render(children: string, theme: EngineTheme = defaultLightTheme) {
	const plugin = graphvizPlugin();
	const tree = await toHast({ children, plugins: [plugin], host: createServerHost({ theme }) });
	return { tree, plugin };
}

describe("Graphviz on a server host", () => {
	it("declares one kind, dot, drawn on both sides", () => {
		const [kind] = graphvizPlugin().blockKinds;
		expect(kind?.name).toBe("dot");
		expect(kind?.match).toEqual({ fence: ["dot"] });
		expect(kind?.where).toBe("both");
	});

	it("draws each valid block as one sealed svg, labels as text", async () => {
		const { tree } = await render(section(fixture, "valid"));
		const found = blocks(tree);
		expect(found).toHaveLength(3);
		for (const element of found) {
			expect(isSealed(dataOf(element).poster)).toBe(true);
			const [root] = element.children;
			expect(root?.type === "element" && root.tagName).toBe("svg");
		}
		const html = toHtml(tree);
		for (const label of ["parse", "resolve", "server", "poster", "sealed", "name"]) {
			expect(html).toMatch(new RegExp(`<text[^>]*>${label}</text>`));
		}
	});

	it("strokes and writes with the theme's ink and body font", async () => {
		const light = toHtml((await render(section(fixture, "valid"))).tree);
		const dark = toHtml((await render(section(fixture, "valid"), defaultDarkTheme)).tree);
		expect(light).toContain(defaultLightTheme.ink);
		expect(dark).toContain(defaultDarkTheme.ink);
		expect(dark).not.toContain(defaultLightTheme.ink);
		expect(light).toContain("system-ui");
	});

	it("shows an error box with the document line for a syntax error", async () => {
		const text = section(fixture, "broken");
		const { tree } = await render(text);
		const opener = fenceLine(text, "dot");
		expect(dataOf(blocks(tree)[0]).block).toMatchObject({
			state: "error",
			kind: "dot",
			line: opener + 4,
		});
		expect(toHtml(tree)).toContain("syntax error");
	});

	it("shows an error box naming an attribute, without drawing", async () => {
		const { tree, plugin } = await render(section(fixture, "attributes"));
		expect(dataOf(blocks(tree)[0]).block).toMatchObject({ state: "error", kind: "dot" });
		expect(toHtml(tree)).toContain("layout");
		expect(plugin.blockKinds[0]?.parse).toBeTypeOf("function");
	});

	it("shows an error box for a malformed attribute list", async () => {
		const { tree } = await render('```dot {a="x}\ndigraph { a }\n```\n');
		expect(dataOf(blocks(tree)[0]).block).toMatchObject({ state: "error", kind: "dot" });
	});

	it("shows the source of a block over the size cap, and never calls the engine", async () => {
		const plugin = graphvizPlugin();
		const kind = plugin.blockKinds[0];
		if (!kind || typeof kind.draw !== "function") throw new Error("no drawn kind");
		const draw = vi.spyOn(kind, "draw");
		const max = kind.limits?.maxSourceLength ?? 0;
		expect(max).toBeGreaterThan(0);
		const body = `digraph { ${"a -> b; ".repeat(Math.ceil(max / 8) + 1)}}`;
		const tree = await toHast({
			children: `\`\`\`dot\n${body}\n\`\`\`\n`,
			plugins: [plugin],
			host: createServerHost(),
		});
		expect(dataOf(blocks(tree)[0]).block).toMatchObject({ state: "fallback" });
		expect(draw).not.toHaveBeenCalled();
	});
});
