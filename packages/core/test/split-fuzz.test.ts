import type { Root } from "mdast";
import { describe, expect, it } from "vitest";
import {
	createFile,
	createProcessor,
	normalizeLineEndings,
	type Plugin,
	splitBlocks,
} from "../src/index.js";

// User Story 5 (SC-005): the splitter and the parser agree on where top-level containers start
// and on the line where each ends.
// A seeded generator, so a failure reproduces: print the document and add it to
// split-blocks.test.ts as a fixed case.

const plugins: Plugin[] = [{ name: "test-syntax", blockKinds: [], syntax: true }];
const documents = 6000;
// About 2 s alone; the full suite runs it beside gates.test.ts's `tsc` and Biome probes, which
// can push it past vitest's 5 s default (measured 5.2 s and 5.5 s on 2026-12-09).
const fuzzTimeoutMs = 30_000;

// S0's ingredients: containers with attributes and bare words, bad openers, closers of other
// lengths, fences holding `:::`, 4-space code, stray closers, blank lines, raw `<div>` lines.
const lines = [
	"::: {.a}",
	"::: b",
	":::: c",
	"::::: {#i .d}",
	":::{.e}",
	'::: {.f key="v w"}',
	":::",
	"::::",
	":::::",
	":::   ",
	"::: {.a}}",
	":::{#i}{#i}",
	":::a\tx",
	"::: x y",
	"::: {.a",
	"  ::: g",
	"   :::",
	"    :::",
	"    code",
	"```",
	"```js",
	"~~~",
	"````",
	"",
	"",
	"",
	"text",
	"more *text*",
	"- item",
	"  - nested",
	"1. one",
	"> quote",
	"> ::: h",
	"- ::: i",
	"# heading",
	"===",
	"[w]{.red}",
	"==mark==",
	"| a | b |",
	"|---|---|",
	"<div>",
	"</div>",
];

function mulberry32(seed: number): () => number {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Each top-level container as [start, end of its last non-blank character], from the parser. */
function containersFromParser(text: string): [number, number][] {
	const processor = createProcessor({ plugins });
	const tree: Root = processor.parse(createFile({ children: text }));
	return tree.children
		.filter((node) => node.type === "containerDirective")
		.map((node) => [
			node.position?.start.offset ?? -1,
			lastCharacterEnd(text, node.position?.end.offset ?? -1),
		]);
}

/** The same, from the splitter, whose block also holds its last line ending. */
function containersFromSplitter(text: string): [number, number][] {
	return splitBlocks(text, { syntax: true })
		.blocks.filter((block) => block.kind === "container")
		.map((block) => [block.start, lastCharacterEnd(text, block.start + block.text.length)]);
}

/** Where the last non-blank character before `end` ends. */
function lastCharacterEnd(text: string, end: number): number {
	return text.slice(0, end).trimEnd().length;
}

describe("the splitter and the parser agree (SC-005)", () => {
	it(
		`on the top-level containers of ${documents} generated documents`,
		() => {
			const random = mulberry32(20261209);
			let skipped = 0;
			let containers = 0;
			for (let run = 0; run < documents; run++) {
				const count = 1 + Math.floor(random() * 14);
				const picked: string[] = [];
				for (let index = 0; index < count; index++) {
					picked.push(lines[Math.floor(random() * lines.length)] ?? "");
				}
				// The last line has ended: the splitter does not read a line still being typed (ADR
				// 0007, amendment), where the parser reads `:::: c` at the end as an opener.
				const text = `${picked.join("\n")}\n`;
				// A raw HTML block may swallow a `:::` line the splitter reads as a fence (S0 item 7).
				if (picked.some((line) => line.startsWith("<"))) {
					skipped++;
					continue;
				}
				const fromSplitter = containersFromSplitter(text);
				expect(fromSplitter, JSON.stringify(text)).toEqual(containersFromParser(text));
				containers += fromSplitter.length;
			}
			console.info(`split-fuzz: ${containers} containers compared, ${skipped} documents skipped`);
			expect(skipped).toBeLessThan(documents / 2);
			// The generator must keep producing containers, or the comparison proves nothing.
			expect(containers).toBeGreaterThan(documents / 4);
		},
		fuzzTimeoutMs,
	);

	it("joins `\\r\\n` input, once normalized, back to the normalized text", () => {
		const random = mulberry32(7);
		for (let run = 0; run < 500; run++) {
			const picked: string[] = [];
			for (let index = 0; index < 8; index++) {
				picked.push(lines[Math.floor(random() * lines.length)] ?? "");
			}
			const normalized = normalizeLineEndings(picked.join("\r\n"));
			const joined = splitBlocks(normalized, { syntax: true })
				.blocks.map((block) => block.text)
				.join("");
			expect(joined).toBe(normalized);
			expect(normalized).not.toContain("\r");
		}
	});
});
