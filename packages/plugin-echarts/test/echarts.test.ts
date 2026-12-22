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
import { blocks, dataOf, section } from "../../core/test/block-helpers.js";
import { echartsPlugin } from "../src/index.js";

// Spec 004 US2 (FR-005 to FR-009, FR-013; data-model.md Diagram plugin): ECharts drawn as SVG
// with its server renderer, on both sides, sealed.

const fixture = readFileSync(join(import.meta.dirname, "fixtures", "diagrams.md"), "utf8");

async function render(
	children: string,
	theme: EngineTheme = defaultLightTheme,
	options: Parameters<typeof echartsPlugin>[0] = {},
) {
	return toHast({
		children,
		plugins: [echartsPlugin(options)],
		host: createServerHost({ theme }),
	});
}

describe("ECharts on a server host", () => {
	it("declares one kind, echarts, drawn on both sides", () => {
		const [kind] = echartsPlugin().blockKinds;
		expect(kind?.name).toBe("echarts");
		expect(kind?.match).toEqual({ fence: ["echarts"] });
		expect(kind?.where).toBe("both");
	});

	it.each([
		["width", { width: 0 }],
		["height", { height: Number.NaN }],
	])("refuses a wrong %s option at setup", (name, options) => {
		expect(() => echartsPlugin(options)).toThrow(name);
	});

	it("draws each valid block as one sealed svg, sized by the options", async () => {
		const tree = await render(section(fixture, "valid"), defaultLightTheme, {
			width: 500,
			height: 300,
		});
		const found = blocks(tree);
		expect(found).toHaveLength(3);
		for (const element of found) {
			expect(isSealed(dataOf(element).poster)).toBe(true);
			const [root] = element.children;
			expect(root?.type === "element" && root.properties.viewBox).toBe("0 0 500 300");
		}
		expect(toHtml(tree)).toContain("Blocks per document");
	});

	it("draws the same block the same way twice", async () => {
		const first = toHtml(await render(section(fixture, "valid")));
		const second = toHtml(await render(section(fixture, "valid")));
		expect(second).toBe(first);
	});

	it("paints and writes with the theme", async () => {
		const light = toHtml(await render(section(fixture, "valid"))).toLowerCase();
		const dark = toHtml(await render(section(fixture, "valid"), defaultDarkTheme)).toLowerCase();
		expect(light).toContain(defaultLightTheme.ink);
		expect(light).toContain(defaultLightTheme.palette.blue?.text.toLowerCase());
		expect(dark).toContain(defaultDarkTheme.ink);
		expect(dark).not.toContain(defaultLightTheme.ink);
		expect(light).toContain("system-ui");
	});

	it("shows the source of a block over the size cap, and never calls the engine", async () => {
		const plugin = echartsPlugin();
		const kind = plugin.blockKinds[0];
		if (!kind || typeof kind.draw !== "function") throw new Error("no drawn kind");
		const draw = vi.spyOn(kind, "draw");
		const max = kind.limits?.maxSourceLength ?? 0;
		expect(max).toBeGreaterThan(0);
		const data = Array.from({ length: Math.ceil(max / 2) + 1 }, (_, index) => index % 100);
		const body = JSON.stringify({ series: [{ type: "line", data }] });
		const tree = await toHast({
			children: `\`\`\`echarts\n${body}\n\`\`\`\n`,
			plugins: [plugin],
			host: createServerHost(),
		});
		expect(dataOf(blocks(tree)[0]).block).toMatchObject({ state: "fallback" });
		expect(draw).not.toHaveBeenCalled();
	});
});
