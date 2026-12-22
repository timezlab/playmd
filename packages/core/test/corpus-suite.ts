import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Plugin } from "../src/index.js";
import * as core from "../src/index.js";
import { drawCorpus, droppedBy } from "./fixtures/diagram-corpus.mjs";

// Spec 004 T040 (SC-004, US3 scenario 4): one diagram plugin's corpus, drawn again with the
// installed engine. Every file is accepted by the sealer, and what it drops equals the approved
// list exactly, so a new engine version that emits something new fails here and names it. The
// fresh draw also equals the stored files byte for byte: the browser suite compares its own
// draws with them, so Node, the stored corpus and the browser builds agree (SC-006).

export function corpusSuite(plugin: Plugin, fixturesDir: string): void {
	const fixture = readFileSync(join(fixturesDir, "diagrams.md"), "utf8");
	const approved: Record<string, string[]> = JSON.parse(
		readFileSync(join(fixturesDir, "dropped.json"), "utf8"),
	);
	const corpus = join(fixturesDir, "corpus");

	describe(`the ${plugin.name} corpus (SC-004)`, () => {
		it("draws the fixture again: the stored files, and exactly the approved drops", async () => {
			const drawn = await drawCorpus(core, plugin, fixture);
			const stored = Object.fromEntries(
				readdirSync(corpus)
					.filter((name) => name.endsWith(".svg"))
					// A checkout with `core.autocrlf` turns the stored LF into CRLF.
					.map((name) => [name, readFileSync(join(corpus, name), "utf8").replaceAll("\r\n", "\n")]),
			);
			expect(Object.keys(drawn).sort()).toEqual(Object.keys(stored).sort());
			for (const [name, svg] of Object.entries(drawn)) expect(svg, name).toBe(stored[name]);
			expect(droppedBy(core, drawn)).toEqual(approved);
		});
	});
}
