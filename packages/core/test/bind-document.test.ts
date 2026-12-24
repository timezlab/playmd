import type { Element, Root } from "hast";
import { toHtml } from "hast-util-to-html";
import { describe, expect, it, vi } from "vitest";
import {
	type BlockKind,
	type BoundContent,
	createFile,
	createProcessor,
	createServerHost,
	type DocumentBinder,
	type Plugin,
	type ReadyBlock,
	type ResolvedBlock,
	resolveTree,
	toHast,
	toHastSync,
} from "../src/index.js";
import { blocks, dataOf } from "./block-helpers.js";

// Stage 4b (spec 005 data-model.md "Stage 4b: bind", FR-028, FR-029) with a test plugin: a
// `vars` block declares, `show` and the inline `inlineCode` node are bound, `pic` is drawn.

type Answer = (block: ReadyBlock, all: readonly ResolvedBlock[]) => BoundContent | undefined;

const shown = (value: string): BoundContent => ({
	state: "content",
	children: [{ type: "text", value }],
});

function setup(answer: Answer = (block) => shown(`<${block.source}>`), document?: unknown) {
	const seen: (readonly ResolvedBlock[])[] = [];
	const binder: DocumentBinder = {
		bind(all) {
			seen.push(all);
			const content = new Map<ReadyBlock, BoundContent>();
			for (const block of all) {
				if (block.state !== "ready") continue;
				const made = answer(block, all);
				if (made) content.set(block, made);
			}
			return { blocks: content, ...(document === undefined ? {} : { document }) };
		},
	};
	const parse: BlockKind<string>["parse"] = (input) =>
		input.source.startsWith("bad")
			? { ok: false, reason: "bad body", line: 1 }
			: { ok: true, spec: input.source };
	const draw = vi.fn(async (spec: unknown) => ({
		format: "trusted-hast" as const,
		engine: "test",
		tree: {
			type: "root" as const,
			children: [{ type: "text" as const, value: `drawn ${JSON.stringify(spec)}` }],
		},
	}));
	const kinds: BlockKind[] = [
		{ name: "vars", match: { fence: ["vars"] }, parse, bound: true },
		{ name: "show", match: { fence: ["show"] }, parse, bound: true },
		{ name: "say", match: { node: ["inlineCode"] }, parse, bound: true },
		{
			name: "pic",
			match: { fence: ["pic"] },
			parse,
			draw,
			bind: ({ value, compare, baseline }) =>
				value === "refuse"
					? { ok: false, reason: "refused after evaluation", line: 2 }
					: { ok: true, spec: { value, compare, ...(baseline ? { baseline } : {}) } },
		},
	];
	const columns: BlockKind = {
		name: "columns",
		match: { container: ["columns"] },
		parse: () => ({ ok: true, spec: undefined }),
		layout: (_spec, children) => ({
			type: "element",
			tagName: "section",
			properties: {},
			children,
		}),
	};
	const plugins: Plugin[] = [
		{ name: "test", blockKinds: kinds, binder },
		{ name: "columns", blockKinds: [columns], syntax: true },
		{ name: "other", blockKinds: [{ name: "plain", match: { fence: ["plain"] }, parse, draw }] },
	];
	return { plugins, seen, draw };
}

const fence = (kind: string, body: string) => `\`\`\`${kind}\n${body}\n\`\`\`\n\n`;
const html = (tree: Root) => toHtml(tree);

describe("the binder", () => {
	it("gets every matched block in document order, failed ones too", () => {
		const { plugins, seen } = setup();
		toHastSync({
			plugins,
			children: `${fence("show", "a")}text \`say\` more\n\n${fence("vars", "bad")}${fence("plain", "p")}::: columns\n${fence("pic", "in")}:::\n\n\`\`\`show\nopen`,
		});
		expect(seen).toHaveLength(1);
		expect(seen[0]?.map((block) => [block.kind, block.state])).toEqual([
			["show", "ready"],
			["say", "ready"],
			["vars", "error"],
			["plain", "ready"],
			["pic", "ready"],
			["show", "fallback"],
		]);
	});

	it("can tell a block whose kind has `bind` from the others", () => {
		const { plugins, seen } = setup();
		toHastSync({
			plugins,
			children: `${fence("show", "a")}${fence("plain", "p")}${fence("pic", "p")}`,
		});
		expect(seen[0]?.map((block) => block.state === "ready" && block.bindable)).toEqual([
			undefined,
			undefined,
			true,
		]);
	});

	it("is called once per document, also for toHast with a host", async () => {
		const { plugins, seen } = setup();
		const tree = await toHast({
			plugins,
			host: createServerHost(),
			children: fence("show", "a"),
		});
		expect(seen).toHaveLength(1);
		// A host draws drawn kinds only: a bound kind keeps the binder's content.
		expect(blocks(tree)[0]?.children).toEqual([{ type: "text", value: "<a>" }]);
	});

	it("puts its JSON on the root only when it gives any", () => {
		const document = { parameters: [] };
		const given = toHastSync({
			plugins: setup(undefined, document).plugins,
			children: fence("show", "a"),
		});
		expect(given.data?.playmdDocument).toBe(document);
		const none = toHastSync({ plugins: setup().plugins, children: fence("show", "a") });
		expect(none.data?.playmdDocument).toBeUndefined();
	});

	it("that throws makes every bound block an error box, and leaves the rest alone", () => {
		const { plugins } = setup(() => {
			throw new Error("broken binder");
		});
		const tree = toHastSync({
			plugins,
			children: `${fence("show", "a")}${fence("pic", "b")}${fence("plain", "c")}`,
		});
		expect(blocks(tree).map((element) => dataOf(element).block.state)).toEqual([
			"error",
			"error",
			"ready",
		]);
		expect(html(tree)).toContain(
			"line 1: the plugin failed to evaluate this document: broken binder",
		);
	});
});

describe("each answer of the binder", () => {
	it("content becomes the block's children, and says the block is bound", () => {
		const { plugins } = setup();
		const tree = toHastSync({ plugins, children: `${fence("show", "a")}x \`b\` y\n` });
		const [show] = blocks(tree);
		expect(show?.children).toEqual([{ type: "text", value: "<a>" }]);
		expect(dataOf(show).bound).toEqual({ id: 0 });
		expect(html(tree)).toContain("<p>x <playmd-inline>&#x3C;b></playmd-inline> y</p>");
	});

	it("error becomes the error box with the document's line and the author's text", () => {
		const { plugins } = setup(() => ({ state: "error", reason: "declared twice", line: 2 }));
		const tree = toHastSync({ plugins, children: `one\n\n${fence("show", "a\nb")}` });
		expect(html(tree)).toContain("<strong>show</strong> line 5: declared twice");
		expect(html(tree)).toContain("<pre><code>a\nb</code></pre>");
		expect(dataOf(blocks(tree)[0]).block).toMatchObject({ state: "error", line: 5 });
	});

	it("literal becomes plain text, joined with the text around it", () => {
		const { plugins } = setup((block) => (block.kind === "say" ? { state: "literal" } : undefined));
		const tree = toHastSync({ plugins, children: "x `b` y" });
		const paragraph = tree.children[0] as Element;
		expect(paragraph.children).toEqual([{ type: "text", value: "x b y" }]);
	});

	it("a bound kind the binder forgot is an error box, not an empty place", () => {
		const { plugins } = setup(() => undefined);
		const tree = toHastSync({ plugins, children: fence("show", "a") });
		expect(html(tree)).toContain("the plugin gave this block no content");
	});

	it("body goes through the kind's bind, and is what the host draws and caches by", async () => {
		const values: Record<string, unknown> = { one: 1, uno: 1, two: 2 };
		const { plugins, draw } = setup((block) => ({
			state: "body",
			body: { value: values[block.source], compare: false },
		}));
		const host = createServerHost();
		const tree = await toHast({
			plugins,
			host,
			children: ["one", "uno", "two"].map((body) => fence("pic", body)).join(""),
		});
		const drawn = blocks(tree);
		expect(drawn.map((element) => html({ type: "root", children: element.children }))).toEqual([
			'drawn {"value":1,"compare":false}',
			'drawn {"value":1,"compare":false}',
			'drawn {"value":2,"compare":false}',
		]);
		// "one" and "uno" are two texts with one evaluated body: one draw.
		expect(draw).toHaveBeenCalledTimes(2);
		const { block, bound, poster } = dataOf(drawn[1]);
		expect(poster).toBeDefined();
		expect(block).toMatchObject({
			state: "ready",
			source: '{"compare":false,"value":1}',
			input: { source: "uno" },
		});
		if (block.state !== "ready") throw new Error("not ready");
		const { spec: _spec, source: _source, ...rest } = block;
		expect(bound).toEqual({ id: 1, drawn: rest });
	});

	it("shows the author's text, not the evaluated body, before a picture and when a draw fails", async () => {
		const { plugins, draw } = setup(() => ({
			state: "body",
			body: { value: "evaluated", compare: false },
		}));
		const children = fence("pic", "as written");
		const before = blocks(toHastSync({ plugins, children }))[0];
		expect(html({ type: "root", children: before?.children ?? [] })).toBe(
			'<pre class="playmd-drawing"><code>as written</code></pre>',
		);
		draw.mockRejectedValueOnce(new Error("engine broke"));
		const failed = await toHast({ plugins, children, host: createServerHost() });
		expect(html(failed)).toContain('<pre class="playmd-fallback"><code>as written</code></pre>');
		expect(dataOf(blocks(failed)[0]).bound).toMatchObject({ id: 0, drawn: { kind: "pic" } });
	});

	it("a body the kind refuses is an error box", () => {
		const { plugins } = setup(() => ({ state: "body", body: { value: "refuse", compare: false } }));
		const tree = toHastSync({ plugins, children: fence("pic", "a\nb") });
		expect(html(tree)).toContain("<strong>pic</strong> line 3: refused after evaluation");
		expect(html(tree)).toContain("<pre><code>a\nb</code></pre>");
	});

	it("binds a block inside a container", () => {
		const { plugins } = setup();
		const tree = toHastSync({ plugins, children: `::: columns\n${fence("show", "a")}:::\n` });
		expect(html(tree)).toMatch(/<section>\s*<playmd-block>&#x3C;a><\/playmd-block>\s*<\/section>/);
	});
});

describe("when the binder does not run", () => {
	it("on incomplete text: blocks are pending and an inline binding is its own text", () => {
		const { plugins, seen } = setup();
		const tree = toHastSync({
			plugins,
			incomplete: true,
			children: `x \`b\` y\n\n${fence("show", "a")}${fence("pic", "b")}`,
		});
		expect(seen).toHaveLength(0);
		expect((tree.children[0] as Element).children).toEqual([{ type: "text", value: "x b y" }]);
		expect(blocks(tree).map((element) => dataOf(element).block.state)).toEqual([
			"pending",
			"pending",
		]);
		expect(tree.data?.playmdDocument).toBeUndefined();
	});

	it("a second time on one tree, as MarkdownHooks asks: nothing changes", () => {
		const { plugins, seen } = setup(undefined, { parameters: [] });
		const options = { plugins, children: `${fence("show", "a")}x \`b\` y\n` };
		const file = createFile(options);
		const processor = createProcessor(options);
		const tree = processor.runSync(processor.parse(file), file) as Root;
		const first = structuredClone(resolveTree(tree, options));
		expect(resolveTree(tree, options)).toEqual(first);
		expect(seen).toHaveLength(1);
	});

	it("when no plugin has one: a kind with bind shows its source and says why", () => {
		const { plugins } = setup();
		const withoutBinder = plugins.map(({ binder: _binder, ...plugin }) => ({
			...plugin,
			blockKinds: plugin.blockKinds.filter((kind) => kind.bound !== true),
		}));
		const tree = toHastSync({ plugins: withoutBinder, children: fence("pic", "a") });
		expect(html(tree)).toContain('<pre class="playmd-fallback"><code>a</code></pre>');
		expect(html(tree)).toContain(
			'<p class="playmd-note">needs a plugin that evaluates formulas</p>',
		);
	});
});
