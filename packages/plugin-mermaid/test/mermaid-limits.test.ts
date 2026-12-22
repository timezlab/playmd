import type { BlockInput } from "@playmd/core";
import { defaultLightTheme } from "@playmd/core";
import { describe, expect, it, vi } from "vitest";

// Spec 004 SC-008 (render-cost.md, "Mermaid"): Mermaid lays out on the page's thread, so the
// host's timer cannot stop it. Its edges are capped: flowcharts by Mermaid's own `maxEdges`,
// which only its flowchart parser reads, and class and state diagrams by `parse`.

const engine = vi.hoisted(() => ({ configs: [] as unknown[] }));
vi.mock("mermaid", () => ({
	default: {
		initialize: (config: unknown) => engine.configs.push(config),
		parse: async () => true,
		render: async () => ({ svg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' }),
	},
}));

const { mermaidPlugin } = await import("../src/index.js");
const kind = mermaidPlugin().blockKinds[0];

function parse(source: string) {
	if (!kind) throw new Error("no mermaid kind");
	const input: BlockInput = { source, attributes: {}, display: "block", line: 1 };
	return kind.parse(input);
}

const lines = (count: number, line: (index: number) => string) =>
	Array.from({ length: count }, (_, index) => line(index)).join("\n");

describe("Mermaid's edge cap", () => {
	it("gives Mermaid maxEdges 100 for flowcharts", async () => {
		if (!kind?.draw) throw new Error("no draw");
		const input: BlockInput = {
			source: "flowchart LR\n a --> b",
			attributes: {},
			display: "block",
			line: 1,
		};
		await kind.draw(input.source, { theme: defaultLightTheme, side: "browser", input });
		expect(engine.configs.at(-1)).toMatchObject({ maxEdges: 100 });
	});

	it.each([
		["stateDiagram-v2", (index: number) => `  s${index} --> s${index + 1}`],
		["classDiagram", (index: number) => `  C${index} <|-- C${index + 1}`],
		["classDiagram", (index: number) => `  C${index} ..> C${index + 1} : uses`],
	])("accepts 100 edges in a %s, and refuses 101", (type, edge) => {
		expect(parse(`${type}\n${lines(100, edge)}`).ok).toBe(true);
		expect(parse(`${type}\n${lines(101, edge)}`)).toMatchObject({
			ok: false,
			reason: expect.stringContaining("100"),
		});
	});

	it("does not count comments", () => {
		const comments = lines(150, (index) => `  %% s${index} --> s${index + 1}`);
		expect(parse(`stateDiagram-v2\n${comments}\n  a --> b`).ok).toBe(true);
	});
});
