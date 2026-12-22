import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Element, Root, RootContent } from "hast";
import { toHtml } from "hast-util-to-html";
import { describe, expect, it } from "vitest";
import {
	type BlockData,
	type BlockKind,
	createServerHost,
	type Plugin,
	toHast,
	toHastSync,
} from "../src/index.js";

// Stage 4 with test-double kinds (FR-002, FR-004 to FR-007; data-model.md ResolvedBlock,
// BlockInput.line, BlockKind.limits, ParseResult).

const fixtures = join(import.meta.dirname, "fixtures");

function chartKind(calls: { parse: number }): BlockKind<string> {
	return {
		name: "chart",
		match: { fence: ["chart"] },
		limits: { maxSourceLength: 40 },
		parse(input) {
			calls.parse++;
			if (input.source.includes("throw")) throw new Error("boom");
			if (input.source.startsWith("ok\nbad")) return { ok: false, reason: "bad line", line: 2 };
			return { ok: true, spec: input.source };
		},
		draw: async (spec) => ({
			format: "trusted-hast",
			engine: "test",
			tree: { type: "root", children: [{ type: "text", value: `drawn ${spec}` }] },
		}),
	};
}

const boxKind: BlockKind<string> = {
	name: "box",
	match: { container: ["box"] },
	parse: (input) =>
		input.attributes.size === "bad"
			? { ok: false, reason: "size must be a number" }
			: { ok: true, spec: String(input.attributes.size ?? "") },
	layout: (spec, children) => ({
		type: "element",
		tagName: "section",
		properties: { dataSize: spec },
		children,
	}),
};

function setup() {
	const calls = { parse: 0 };
	const plugins: Plugin[] = [
		{ name: "chart", blockKinds: [chartKind(calls)] },
		{ name: "box", blockKinds: [boxKind], syntax: true },
	];
	return { calls, plugins };
}

function blocks(tree: Root): Element[] {
	const found: Element[] = [];
	const walk = (nodes: readonly RootContent[]) => {
		for (const node of nodes) {
			if (node.type !== "element") continue;
			if (node.tagName === "playmd-block" || node.tagName === "playmd-inline") found.push(node);
			walk(node.children);
		}
	};
	walk(tree.children);
	return found;
}

function dataOf(element: Element | undefined): BlockData {
	const data = element?.data?.playmdBlock;
	if (!data) throw new Error("no block data");
	return data;
}

describe("stage 4: resolve", () => {
	it("turns a matched fence into a ready playmd-block", () => {
		const { plugins } = setup();
		const text = "intro\n\n```chart {b=2 a=1}\nx -> y\n```\n";
		const [element] = blocks(toHastSync({ children: text, plugins }));
		const { block } = dataOf(element);
		expect(element?.tagName).toBe("playmd-block");
		expect(block).toMatchObject({
			state: "ready",
			kind: "chart",
			spec: "x -> y",
			source: "x -> y",
			attributesKey: '{"a":"1","b":"2"}',
			position: text.indexOf("```chart"),
			display: "block",
		});
		if (block.state !== "ready") throw new Error("not ready");
		expect(block.input).toMatchObject({ language: "chart", line: 3 });
	});

	it("makes every block pending while the text is incomplete, and reads none (FR-005)", () => {
		const { calls, plugins } = setup();
		const tree = toHastSync({
			children: "```chart\nok\nbad\n```\n\n```chart\nthrow\n```\n",
			plugins,
			incomplete: true,
		});
		expect(blocks(tree).map((element) => dataOf(element).block.state)).toEqual([
			"pending",
			"pending",
		]);
		expect(calls.parse).toBe(0);
		expect(JSON.stringify(tree)).not.toContain("playmd-error");
	});

	it("shows a fence left open at the end of a static text as its fallback", () => {
		const { calls, plugins } = setup();
		const [element] = blocks(toHastSync({ children: "```chart\nx -> y\n", plugins }));
		expect(dataOf(element).block.state).toBe("fallback");
		expect(element?.children[0]).toMatchObject({
			tagName: "pre",
			properties: { className: ["playmd-fallback"] },
		});
		expect(calls.parse).toBe(0);
	});

	it("reports a parse error with its document line (FR-006)", () => {
		const { plugins } = setup();
		const text = "a\n\n```chart\nok\nbad\n```\n\nb\n";
		const tree = toHastSync({ children: text, plugins });
		const { block } = dataOf(blocks(tree)[0]);
		expect(block).toMatchObject({ state: "error", kind: "chart", line: 5, reason: "bad line" });
		const html = JSON.stringify(tree);
		expect(html).toContain("playmd-error");
		expect(html).toContain('"value":"b"');
	});

	it("turns a throwing parse into an error, not an exception (FR-007)", async () => {
		const { plugins } = setup();
		const children = "```chart\nthrow\n```\n";
		expect(() => toHastSync({ children, plugins })).not.toThrow();
		const { block } = dataOf(blocks(await toHast({ children, plugins }))[0]);
		expect(block).toMatchObject({ state: "error", line: 1 });
		if (block.state === "error") expect(block.reason).toContain("boom");
	});

	it("shows a source over the size cap as its fallback with a note", () => {
		const { calls, plugins } = setup();
		const tree = toHastSync({ children: `\`\`\`chart\n${"x".repeat(41)}\n\`\`\`\n`, plugins });
		expect(dataOf(blocks(tree)[0]).block).toMatchObject({
			state: "fallback",
			note: "too large to draw",
		});
		expect(calls.parse).toBe(0);
	});

	it("leaves a fence with no language unmatched, as in S2", () => {
		const { plugins } = setup();
		expect(blocks(toHastSync({ children: "```\nchart\n```\n", plugins }))).toEqual([]);
	});

	it.each(["chat-20-blocks.md", "fence-container-table.md", "definitions.md"])(
		"gives S2's output for %s when no kind matches (FR-004)",
		(name) => {
			const children = readFileSync(join(fixtures, "streaming", name), "utf8");
			const chartOnly: Plugin[] = [{ name: "chart", blockKinds: [chartKind({ parse: 0 })] }];
			expect(toHastSync({ children, plugins: chartOnly })).toEqual(toHastSync({ children }));
		},
	);

	it("keeps playmd-block whatever the filter props say", () => {
		const { plugins } = setup();
		const tree = toHastSync({
			children: "a\n\n```chart\nx\n```\n",
			plugins,
			allowedElements: ["p"],
		});
		expect(blocks(tree)).toHaveLength(1);
		// Nor do they walk into it: the block's own markup stays whole.
		expect(blocks(tree)[0]?.children[0]).toMatchObject({ tagName: "pre" });
	});

	it("lays out a container kind, children first", () => {
		const { plugins } = setup();
		const text = ":::: {.box size=2}\n::: {.box size=1}\ninner\n:::\n::::\n";
		const tree = toHastSync({ children: text, plugins });
		const outer = tree.children.find((node) => node.type === "element");
		expect(outer).toMatchObject({ tagName: "section", properties: { dataSize: "2" } });
		const inner = (outer as Element).children.find((node) => node.type === "element");
		expect(inner).toMatchObject({ tagName: "section", properties: { dataSize: "1" } });
	});

	it("shows a layout kind's parse error when complete, and leaves it alone while incomplete", () => {
		const { plugins } = setup();
		const text = "::: {.box size=bad}\nx\n:::\n";
		const complete = toHastSync({ children: text, plugins });
		expect(dataOf(blocks(complete)[0]).block).toMatchObject({ state: "error", kind: "box" });
		const streaming = toHastSync({ children: text, plugins, incomplete: true });
		expect(blocks(streaming)).toEqual([]);
		expect(JSON.stringify(streaming)).not.toContain("playmd-error");
	});

	it("counts positions and lines from `origin`", () => {
		const { plugins } = setup();
		const tree = toHastSync({
			children: "```chart\nx\n```\n",
			plugins,
			origin: { offset: 100, line: 7 },
		});
		const { block } = dataOf(blocks(tree)[0]);
		expect(block).toMatchObject({ state: "ready", position: 100 });
		if (block.state === "ready") expect(block.input.line).toBe(7);
	});
});

describe("attributes a kind does not know (US4 scenario 4)", () => {
	// Two ways a kind can treat attributes it does not know: report them, or ignore them.
	const known = new Set(["size"]);
	const strictKind: BlockKind<string> = {
		name: "strict",
		match: { fence: ["strict"] },
		parse(input) {
			const unknown = Object.keys(input.attributes).filter((name) => !known.has(name));
			if (unknown.length > 0)
				return { ok: false, reason: `unknown attribute ${unknown.join(", ")}` };
			return { ok: true, spec: input.source };
		},
		draw: async (spec) => ({
			format: "trusted-hast",
			engine: "test",
			tree: { type: "root", children: [{ type: "text", value: spec }] },
		}),
	};
	const looseKind: BlockKind<string> = {
		name: "loose",
		match: { fence: ["loose"] },
		parse: (input) => ({ ok: true, spec: input.source }),
		draw: strictKind.draw,
	};
	const plugins: Plugin[] = [{ name: "test", blockKinds: [strictKind, looseKind] }];

	it("reports them as an error when the kind declares them so", () => {
		const text = 'before\n\n```strict {size=2 onclick="alert(1)"}\nx\n```\n\nafter\n';
		const tree = toHastSync({ children: text, plugins });
		expect(dataOf(blocks(tree)[0]).block).toMatchObject({
			state: "error",
			kind: "strict",
			line: 3,
			reason: "unknown attribute onclick",
		});
		const json = JSON.stringify(tree);
		expect(json).toContain('"value":"before"');
		expect(json).toContain('"value":"after"');
	});

	it("copies none of them to the output when the kind ignores them", async () => {
		const text = '```loose {onclick="alert(1)" style="color:red" id=x}\nbody\n```\n';
		const tree = await toHast({ children: text, plugins, host: createServerHost() });
		expect(dataOf(blocks(tree)[0]).block.state).toBe("ready");
		// The block keeps its attributes as data, for its kind; none reaches the markup.
		expect(toHtml(tree)).toBe("<playmd-block>body</playmd-block>");
	});
});

// Spec 004 (research R2; data-model.md InvalidSource): an engine that finds the text wrong
// while drawing gives the same error box as `parse`.
describe("a draw that finds the source invalid", () => {
	const dotKind: BlockKind<string> = {
		name: "dot",
		match: { fence: ["dot"] },
		parse: (input) => ({ ok: true, spec: input.source }),
		draw: async () => ({ format: "invalid", reason: "syntax error <b>near</b> x", line: 2 }),
	};
	const plugins: Plugin[] = [{ name: "dot", blockKinds: [dotKind] }];
	const text = "one\n\ntwo\n\n```dot\na\nb ->\n```\n\nthree\n";

	it("shows an error box with the kind, the document line and the reason", async () => {
		const tree = await toHast({ children: text, plugins, host: createServerHost() });
		const [element] = blocks(tree);
		expect(dataOf(element).block).toMatchObject({
			state: "error",
			kind: "dot",
			line: 7,
			reason: "syntax error <b>near</b> x",
		});
		expect(dataOf(element).poster).toBeUndefined();
		const html = toHtml(tree);
		expect(html).toContain("line 7: syntax error &#x3C;b>near&#x3C;/b> x");
		expect(html).not.toContain("<b>near</b>");
		expect(html).toContain("<p>one</p>");
		expect(html).toContain("<p>three</p>");
	});

	it("uses the block's first line when the engine gives no line", async () => {
		const noLine: BlockKind<string> = {
			...dotKind,
			draw: async () => ({ format: "invalid", reason: "empty graph" }),
		};
		const tree = await toHast({
			children: text,
			plugins: [{ name: "dot", blockKinds: [noLine] }],
			host: createServerHost(),
		});
		expect(dataOf(blocks(tree)[0]).block).toMatchObject({ state: "error", line: 5 });
	});
});
