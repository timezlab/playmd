import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createServerHost, toHast, toHastSync } from "@playmd/core";
import { toHtml } from "hast-util-to-html";
import { describe, expect, it, vi } from "vitest";
import { blocks, dataOf, section } from "../../core/test/block-helpers.js";
import { mermaidPlugin } from "../src/index.js";

// Spec 004 US2 (FR-005, FR-006, FR-009, FR-011, FR-014; data-model.md Diagram plugin): Mermaid
// draws only in a browser. On a server host its blocks show their source, and the engine is
// never loaded. Its pictures are checked by the browser suite.

const imported = vi.hoisted(() => ({ count: 0 }));
vi.mock("mermaid", () => {
	imported.count++;
	return { default: {} };
});

const fixture = readFileSync(join(import.meta.dirname, "fixtures", "diagrams.md"), "utf8");
const states = (text: string) =>
	blocks(toHastSync({ children: text, plugins: [mermaidPlugin()] })).map(
		(element) => dataOf(element).block,
	);

describe("Mermaid", () => {
	it("declares one kind, mermaid, drawn in the browser only", () => {
		const [kind] = mermaidPlugin().blockKinds;
		expect(kind?.name).toBe("mermaid");
		expect(kind?.match).toEqual({ fence: ["mermaid"] });
		expect(kind?.where).toBe("browser");
	});

	it("shows each block's source on a server host, and never loads the engine", async () => {
		const text = section(fixture, "valid");
		const tree = await toHast({
			children: text,
			plugins: [mermaidPlugin()],
			host: createServerHost(),
		});
		const found = blocks(tree);
		expect(found).toHaveLength(5);
		for (const element of found) {
			// Ready, so the browser draws it after hydration; the page shows the source until then.
			expect(dataOf(element).block.state).toBe("ready");
			expect(toHtml(element)).toContain("playmd-fallback");
		}
		expect(toHtml(tree)).toContain("parse[Parse] --> resolve[Resolve]");
		expect(imported.count).toBe(0);
	});

	it("reads the five blocks of the fixture (four types, and graph) as ready", () => {
		expect(states(section(fixture, "valid")).map((block) => block.state)).toEqual([
			"ready",
			"ready",
			"ready",
			"ready",
			"ready",
		]);
	});

	it.each([
		[0, "mindmap"],
		[1, "%%{init"],
		[2, "front matter"],
	])("refuses block %i of the refused section (%s)", (index, word) => {
		const block = states(section(fixture, "refused"))[index];
		expect(block?.state).toBe("error");
		expect(block?.state === "error" && block.reason).toContain(word);
	});

	it("refuses an attribute, naming it", () => {
		const [block] = states(section(fixture, "attributes"));
		expect(block?.state === "error" && block.reason).toContain("theme");
	});

	it("shows the source of a block over the size cap", () => {
		const kind = mermaidPlugin().blockKinds[0];
		const max = kind?.limits?.maxSourceLength ?? 0;
		expect(max).toBeGreaterThan(0);
		const body = `flowchart LR\n${"  a --> b\n".repeat(Math.ceil(max / 10) + 1)}`;
		const [block] = states(`\`\`\`mermaid\n${body}\`\`\`\n`);
		expect(block?.state).toBe("fallback");
	});
});
