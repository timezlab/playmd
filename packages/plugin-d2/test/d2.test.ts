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
import { d2Plugin } from "../src/index.js";

// Spec 004 US2 (FR-005 to FR-009, FR-012 to FR-014; data-model.md Diagram plugin): D2 drawn on
// a server host by its worker, sealed, with its errors in an error box.

const fixture = readFileSync(join(import.meta.dirname, "fixtures", "diagrams.md"), "utf8");

async function render(children: string, theme: EngineTheme = defaultLightTheme) {
	return toHast({ children, plugins: [d2Plugin()], host: createServerHost({ theme }) });
}

describe("D2 on a server host", () => {
	it("declares one kind, d2, drawn on both sides unless limited to the server", () => {
		const [kind] = d2Plugin().blockKinds;
		expect(kind?.name).toBe("d2");
		expect(kind?.match).toEqual({ fence: ["d2"] });
		expect(kind?.where).toBe("both");
		expect(d2Plugin({ where: "server" }).blockKinds[0]?.where).toBe("server");
	});

	it.each([
		["where", { where: "browser" }],
		["pad", { pad: -1 }],
		["timeoutMs", { timeoutMs: 0 }],
		["fonts", { fonts: { regular: "x" } }],
	])("refuses a wrong %s option at setup", (name, options) => {
		expect(() => d2Plugin(options as never)).toThrow(name);
	});

	it("draws each valid block as one sealed svg, labels as text", async () => {
		const tree = await render(section(fixture, "valid"));
		const found = blocks(tree);
		expect(found).toHaveLength(3);
		for (const element of found) expect(isSealed(dataOf(element).poster)).toBe(true);
		const html = toHtml(tree);
		for (const label of ["reader", "request", "cache", "sealed", "author"]) {
			expect(html).toMatch(new RegExp(`>${label}<`));
		}
	});

	it("paints with the theme's colours", async () => {
		const light = toHtml(await render(section(fixture, "valid")));
		const dark = toHtml(await render(section(fixture, "valid"), defaultDarkTheme));
		expect(light.toLowerCase()).toContain(defaultLightTheme.ink);
		expect(dark.toLowerCase()).toContain(defaultDarkTheme.ink);
		expect(dark.toLowerCase()).not.toContain(defaultLightTheme.ink);
	});

	it("shows an error box with the document line that validate reports", async () => {
		const text = section(fixture, "broken");
		const tree = await render(text);
		expect(dataOf(blocks(tree)[0]).block).toMatchObject({
			state: "error",
			kind: "d2",
			line: fenceLine(text, "d2") + 5,
		});
		expect(toHtml(tree)).toContain("connection missing destination");
	});

	it("shows an error box naming an attribute", async () => {
		const tree = await render(section(fixture, "attributes"));
		expect(dataOf(blocks(tree)[0]).block).toMatchObject({ state: "error", kind: "d2" });
		expect(toHtml(tree)).toContain("layout");
	});

	it("shows the source of a block over the size cap, and never calls the engine", async () => {
		const plugin = d2Plugin();
		const kind = plugin.blockKinds[0];
		if (!kind || typeof kind.draw !== "function") throw new Error("no drawn kind");
		const draw = vi.spyOn(kind, "draw");
		const max = kind.limits?.maxSourceLength ?? 0;
		expect(max).toBeGreaterThan(0);
		const body = "a -> b\n".repeat(Math.ceil(max / 7) + 1);
		const tree = await toHast({
			children: `\`\`\`d2\n${body}\`\`\`\n`,
			plugins: [plugin],
			host: createServerHost(),
		});
		expect(dataOf(blocks(tree)[0]).block).toMatchObject({ state: "fallback" });
		expect(draw).not.toHaveBeenCalled();
	});
});
