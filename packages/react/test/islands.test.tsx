// @vitest-environment jsdom
import {
	type BlockKind,
	type BoundContent,
	createServerHost,
	type Poster,
	type ReadyBlock,
	type ResolvedBlock,
} from "@playmd/core";
import { render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
	type BoundBlockProps,
	type InteractivePlugin,
	Markdown,
	MarkdownAsync,
	PlaymdHostProvider,
	type PlaymdHostValue,
	usePlaymdHost,
} from "../src/index.js";

// Stage 7 for bound blocks (spec 005 contracts/public-api.md, @playmd/react) with a fake
// interactive plugin: `show` is bound, `pic` is drawn after `bind`, `vars` makes a document.

function setup() {
	const props: BoundBlockProps[] = [];
	const documents: unknown[] = [];
	const parse: BlockKind<string>["parse"] = (input) => ({ ok: true, spec: input.source });
	const pic: BlockKind<string> = {
		name: "pic",
		match: { fence: ["pic"] },
		parse,
		bind: ({ value }) =>
			value === "bad" ? { ok: false, reason: "refused" } : { ok: true, spec: value },
		draw: async (spec): Promise<Poster> => ({
			format: "trusted-hast",
			engine: "test",
			tree: {
				type: "root",
				children: [
					{
						type: "element",
						tagName: "b",
						properties: {},
						children: [{ type: "text", value: spec }],
					},
				],
			},
		}),
	};
	const contentOf = (block: ReadyBlock): BoundContent =>
		block.kind === "pic"
			? { state: "body", body: { value: block.source, compare: false } }
			: { state: "content", children: [{ type: "text", value: `<${block.source}>` }] };
	const plugin: InteractivePlugin = {
		name: "fake",
		blockKinds: [
			{ name: "vars", match: { fence: ["vars"] }, parse, bound: true },
			{ name: "show", match: { fence: ["show"], node: ["inlineCode"] }, parse, bound: true },
			pic,
		],
		binder: {
			bind(all: readonly ResolvedBlock[]) {
				const ready = all.filter((block) => block.state === "ready");
				return {
					blocks: new Map(ready.map((block) => [block, contentOf(block)])),
					...(ready.some((block) => block.kind === "vars") ? { document: { values: [1] } } : {}),
				};
			},
		},
		islands: {
			Document({ document, children }: { document: unknown; children?: ReactNode }) {
				documents.push(document);
				return <div data-testid="document">{children}</div>;
			},
			Block(block: BoundBlockProps) {
				props.push(block);
				return <i data-island={block.id}>{block.children}</i>;
			},
		},
	};
	return { props, documents, plugins: [plugin] };
}

const fence = (kind: string, body: string) => `\`\`\`${kind}\n${body}\n\`\`\`\n\n`;
const documentText = `${fence("vars", "v")}a \`b\` c\n\n${fence("pic", "p")}`;

describe("islands", () => {
	it("wraps a document with the binder's JSON once, and no other document", () => {
		const { documents, plugins } = setup();
		const html = renderToStaticMarkup(<Markdown plugins={plugins}>{documentText}</Markdown>);
		expect(documents).toEqual([{ values: [1] }]);
		expect(html.startsWith('<div data-testid="document">')).toBe(true);
		const other = setup();
		const plain = renderToStaticMarkup(
			<Markdown plugins={other.plugins}>{fence("show", "a")}</Markdown>,
		);
		expect(other.documents).toEqual([]);
		expect(plain).toBe(
			'<div class="playmd-block" data-kind="show"><i data-island="0">&lt;a&gt;</i></div>',
		);
	});

	it("gives each bound block the props of the contract", async () => {
		const { props, plugins } = setup();
		const html = renderToStaticMarkup(
			await MarkdownAsync({ plugins, host: createServerHost(), children: documentText }),
		);
		expect(props.map(({ id, kind, inline, isDrawn }) => ({ id, kind, inline, isDrawn }))).toEqual([
			{ id: 0, kind: "vars", inline: false, isDrawn: false },
			{ id: 1, kind: "show", inline: true, isDrawn: false },
			{ id: 2, kind: "pic", inline: false, isDrawn: true },
		]);
		expect(html).toContain(
			'<p>a <span class="playmd-block" data-kind="show"><i data-island="1">&lt;b&gt;</i></span> c</p>',
		);
		expect(html).toContain('<i data-island="2"><b>p</b></i>');
		expect(props[0]?.drawn).toBeUndefined();
		expect(props[2]?.drawn).toMatchObject({
			kind: "pic",
			state: "ready",
			input: { source: "p" },
		});
		expect(props[2]?.drawn).not.toHaveProperty("spec");
		expect(props[2]?.drawn).not.toHaveProperty("source");
		for (const { children: _children, plugins: _plugins, ...rest } of props) {
			expect(JSON.parse(JSON.stringify(rest))).toEqual(rest);
		}
	});

	it("draws a picture no server drew inside its island, and keeps an error box", async () => {
		const { props, plugins } = setup();
		const text = `${fence("pic", "p")}${fence("pic", "bad")}`;
		const html = renderToStaticMarkup(<Markdown plugins={plugins}>{text}</Markdown>);
		expect(props.map((block) => block.drawn?.kind)).toEqual(["pic", "pic"]);
		expect(props.map((block) => block.isDrawn)).toEqual([false, false]);
		expect(html).toContain(
			'<i data-island="0"><pre class="playmd-drawing"><code>p</code></pre></i>',
		);
		expect(html).toContain("<strong>pic</strong> line 5: refused");
		const view = render(<Markdown plugins={plugins}>{text}</Markdown>);
		await waitFor(() =>
			expect(view.container.querySelector('[data-island="0"]')?.innerHTML).toBe("<b>p</b>"),
		);
		expect(view.container.querySelectorAll('[data-kind="pic"]')).toHaveLength(2);
	});

	it("shows the content, and still draws in the browser, with a plugin that has no islands", async () => {
		const { plugins } = setup();
		const still = plugins.map(({ islands: _islands, ...plugin }) => plugin);
		const view = render(<Markdown plugins={still}>{documentText}</Markdown>);
		expect(view.container.querySelector('[data-kind="show"]')?.innerHTML).toBe("&lt;b&gt;");
		expect(view.container.querySelector("i")).toBeNull();
		await waitFor(() =>
			expect(view.container.querySelector('[data-kind="pic"] b')?.textContent).toBe("p"),
		);
	});
});

function Probe({ report }: { report: (value: PlaymdHostValue) => void }) {
	report(usePlaymdHost());
	return null;
}

describe("usePlaymdHost", () => {
	it("gives the page's default host outside a provider, the same one each time", () => {
		const seen: PlaymdHostValue[] = [];
		renderToStaticMarkup(
			<>
				<Probe report={(value) => seen.push(value)} />
				<Probe report={(value) => seen.push(value)} />
			</>,
		);
		expect(seen[0]?.host?.side).toBe("browser");
		expect(seen[1]?.host).toBe(seen[0]?.host);
	});

	it("gives the provider's host, plugins and theme", () => {
		const { plugins } = setup();
		const host = createServerHost();
		const seen: PlaymdHostValue[] = [];
		renderToStaticMarkup(
			<PlaymdHostProvider host={host} plugins={plugins} theme={host.theme}>
				<Probe report={(value) => seen.push(value)} />
			</PlaymdHostProvider>,
		);
		expect(seen).toEqual([{ host, plugins, theme: host.theme }]);
	});
});
