import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type Block, splitBlocks } from "../src/index.js";

// Stage 1 (ADR 0008): the rules of data-model.md `Block` and `SplitResult`.

function fixture(name: string): string {
	return readFileSync(new URL(`./fixtures/streaming/${name}`, import.meta.url), "utf8");
}

function joined(blocks: readonly Block[]): string {
	return blocks.map((block) => block.text).join("");
}

function expectChained(blocks: readonly Block[]): void {
	let offset = 0;
	for (const block of blocks) {
		expect(block.text.length).toBeGreaterThan(0);
		expect(block.start).toBe(offset);
		offset += block.text.length;
	}
}

const fixtures = ["fence-container-table.md", "chat-20-blocks.md", "definitions.md"];

describe("splitBlocks with the syntax off", () => {
	it.each(fixtures)("joins to every prefix of %s, with chained offsets", (name) => {
		const text = fixture(name);
		for (let end = 0; end <= text.length; end++) {
			const prefix = text.slice(0, end);
			const { blocks } = splitBlocks(prefix);
			expect(joined(blocks)).toBe(prefix);
			expectChained(blocks);
		}
	});

	it("keeps blocks that cannot change any more as more text arrives", () => {
		// All but the last two blocks are final (the lesson of Streamdown's parse-blocks.ts: a
		// line can still change the block before it, as `#` after a paragraph does).
		const text = fixture("chat-20-blocks.md");
		const full = splitBlocks(text).blocks.map((block) => block.text);
		for (let end = 0; end <= text.length; end += 7) {
			const blocks = splitBlocks(text.slice(0, end)).blocks;
			for (const [index, block] of blocks.slice(0, -2).entries()) {
				expect(block.text).toBe(full[index]);
			}
		}
	});

	it("gives no block for empty text", () => {
		expect(splitBlocks("")).toEqual({ blocks: [], hasDefinitions: false });
	});

	it("keeps a top-level fence in one block across blank lines", () => {
		const text = "before\n\n```js\na\n\n\nb\n```\n\nafter\n";
		expect(splitBlocks(text).blocks.map((block) => block.text)).toEqual([
			"before\n\n",
			"```js\na\n\n\nb\n```\n\n",
			"after\n",
		]);
	});

	it("keeps an open fence in the last block, open", () => {
		const { blocks } = splitBlocks("intro\n\n```py\nx = 1\n\ny = 2\n");
		expect(blocks.map((block) => block.text)).toEqual(["intro\n\n", "```py\nx = 1\n\ny = 2\n"]);
		expect(blocks.map((block) => block.closed)).toEqual([true, false]);
	});

	it("marks the last block closed only after a blank line and with no open fence", () => {
		expect(splitBlocks("a\n").blocks.at(-1)?.closed).toBe(false);
		expect(splitBlocks("a\n\n").blocks.at(-1)?.closed).toBe(true);
		expect(splitBlocks("```\na\n```\n\n").blocks.at(-1)?.closed).toBe(true);
		expect(splitBlocks("```\na\n\n").blocks.at(-1)?.closed).toBe(false);
	});

	it("does not classify a last line that has no line ending", () => {
		// "```" with no line ending may still grow into "```js"; the block stays open.
		const { blocks } = splitBlocks("```\ncode\n```");
		expect(blocks.at(-1)?.closed).toBe(false);
	});

	it("marks every block of the syntax-off splitter as flow and not too deep", () => {
		const { blocks } = splitBlocks(fixture("fence-container-table.md"));
		expect(blocks.every((block) => block.kind === "flow" && !block.tooDeep)).toBe(true);
	});

	it("reports link reference definitions and footnotes", () => {
		expect(splitBlocks(fixture("definitions.md")).hasDefinitions).toBe(true);
		expect(splitBlocks("[a]: http://x\n").hasDefinitions).toBe(true);
		expect(splitBlocks("> [q]: http://y\n").hasDefinitions).toBe(true);
		expect(splitBlocks("a footnote[^note-1] here\n").hasDefinitions).toBe(true);
		expect(splitBlocks(fixture("chat-20-blocks.md")).hasDefinitions).toBe(false);
		expect(splitBlocks("`[a]: http://x` in code\n").hasDefinitions).toBe(false);
	});

	it("never throws, on any input", () => {
		const alphabet = ["a", " ", "\n", "`", "~", "-", "*", "#", ">", "[", "]", ":", "|", "1.", "\t"];
		let seed = 1;
		const random = () => {
			// mulberry32: a fixed sequence, so a failure reproduces.
			seed = (seed + 0x6d2b79f5) | 0;
			let t = seed;
			t = Math.imul(t ^ (t >>> 15), t | 1);
			t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
		for (let run = 0; run < 2000; run++) {
			let text = "";
			const length = Math.floor(random() * 60);
			for (let i = 0; i < length; i++) text += alphabet[Math.floor(random() * alphabet.length)];
			const { blocks } = splitBlocks(text);
			expect(joined(blocks)).toBe(text);
		}
	});
});

describe("splitBlocks with the syntax on", () => {
	const syntax = { syntax: true };

	it("keeps a top-level container one block across blank lines and nested blocks", () => {
		const text = "intro\n\n::: note\na\n\n:::: inner\nb\n\nc\n::::\n\nd\n:::\nafter\n\n";
		const { blocks } = splitBlocks(text, syntax);
		expect(joined(blocks)).toBe(text);
		const containers = blocks.filter((block) => block.kind === "container");
		expect(containers.map((block) => block.text)).toEqual([
			"::: note\na\n\n:::: inner\nb\n\nc\n::::\n\nd\n:::\n",
		]);
		expect(containers[0]?.closed).toBe(true);
		expect(containers[0]?.tooDeep).toBe(false);
	});

	it("leaves `:::` as text with the syntax off", () => {
		const { blocks } = splitBlocks("::: note\na\n\nb\n:::\n");
		expect(blocks.every((block) => block.kind === "flow")).toBe(true);
	});

	it("flags more than eight levels as too deep", () => {
		const levels = 9;
		let text = "";
		for (let level = 0; level < levels; level++) text += `::: l${level}\n`;
		text += "x\n";
		for (let level = 0; level < levels; level++) text += ":::\n";
		const [block] = splitBlocks(text, syntax).blocks;
		expect(block).toMatchObject({ kind: "container", tooDeep: true, text });

		const eight = text.replace("::: l8\n", "").replace(":::\n", "");
		expect(splitBlocks(eight, syntax).blocks[0]).toMatchObject({
			kind: "container",
			tooDeep: false,
		});
	});

	it("judges a bad opener as the parser does", () => {
		for (const opener of ["::: {.a}}", ":::{#i}{#i}", ":::a\tx", "  ::: a", "> ::: a"]) {
			const { blocks } = splitBlocks(`${opener}\nb\n\n:::\n`, syntax);
			expect(
				blocks.some((block) => block.kind === "container"),
				opener,
			).toBe(false);
		}
		const { blocks } = splitBlocks(":::{#i}\nb\n:::\n", syntax);
		expect(blocks[0]?.kind).toBe("container");
	});

	it("keeps a container open until its closer's line ends", () => {
		const open = splitBlocks("::: a\nb\n:::", syntax).blocks;
		expect(open).toHaveLength(1);
		expect(open[0]).toMatchObject({ kind: "container", closed: false });
		const closed = splitBlocks("::: a\nb\n:::\n", syntax).blocks;
		expect(closed[0]).toMatchObject({ kind: "container", closed: true });
	});

	it("does not open or close a container inside a code fence", () => {
		const text = "```\n::: a\n```\n\n::: b\n```\n:::\n```\n:::\n";
		const { blocks } = splitBlocks(text, syntax);
		expect(blocks.filter((block) => block.kind === "container").map((block) => block.text)).toEqual(
			["::: b\n```\n:::\n```\n:::\n"],
		);
	});

	it("joins every prefix of fence-container-table.md and never throws (SC-001)", () => {
		const text = fixture("fence-container-table.md");
		for (let end = 0; end <= text.length; end++) {
			const prefix = text.slice(0, end);
			const { blocks } = splitBlocks(prefix, syntax);
			expect(joined(blocks)).toBe(prefix);
			expectChained(blocks);
		}
		expect(
			splitBlocks(text, syntax).blocks.filter((block) => block.kind === "container"),
		).toHaveLength(1);
	});
});
