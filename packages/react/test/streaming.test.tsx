// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, render, waitFor } from "@testing-library/react";
import { type ReactNode, useEffect } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import remarkGfm from "remark-gfm";
import type { PluggableList } from "unified";
import { describe, expect, it } from "vitest";
import { Markdown, MarkdownHooks, type Plugin, useIsIncomplete } from "../src/index.js";

// Spec 002, user stories 1 to 3: `isStreaming` on `<Markdown>`.

function fixture(name: string): string {
	// vitest runs from the repo root; `import.meta.url` is not a file URL under jsdom.
	return readFileSync(resolve("packages/core/test/fixtures/streaming", name), "utf8");
}

function streamed(text: string, options: { gfm?: boolean } = {}): string {
	return renderToStaticMarkup(
		<Markdown isStreaming remarkPlugins={options.gfm ? [remarkGfm] : undefined}>
			{text}
		</Markdown>,
	);
}

// Blocks are parsed one by one, so the newline text nodes a whole-document parse puts between
// top-level elements are not there; they do not change what a reader sees.
function withoutBlockNewlines(html: string): string {
	return html.replaceAll(">\n<", "><");
}

describe("streaming: every prefix renders (user story 1)", () => {
	// Every character for the SC-001 fixture; every 10th for the longer one, whose every prefix
	// re-renders all its blocks here (a static render has no memo) and would take 16 s.
	it.each([
		["fence-container-table.md", 1],
		["chat-20-blocks.md", 10],
	])("renders the prefixes of %s without throwing (step %i)", (name, step) => {
		const text = fixture(name);
		for (let end = 0; end <= text.length; end += step) {
			expect(() => streamed(text.slice(0, end), { gfm: true })).not.toThrow();
		}
	});

	it("shows a half-typed strong run as strong", () => {
		expect(streamed("say **bo")).toContain("<strong>bo</strong>");
	});

	it("shows a half-typed link as its text, with no link", () => {
		const html = streamed("see [wor");
		expect(html).toContain("wor");
		expect(html).not.toContain("<a");
	});

	it("shows an open fence as a growing code block", () => {
		expect(streamed("intro\n\n```js\nconst a = 1;\n")).toContain(
			'<pre><code class="language-js">const a = 1;\n</code></pre>',
		);
	});

	it("never turns a paragraph above a list into a heading", () => {
		const text = "Intro text\n- one\n- two\n";
		for (let end = 0; end <= text.length; end++) {
			expect(streamed(text.slice(0, end))).not.toMatch(/<h[12]>/);
		}
	});

	it("resolves references and footnotes on every prefix that holds their definition", () => {
		const text = fixture("definitions.md");
		for (let end = 0; end <= text.length; end++) {
			const prefix = text.slice(0, end);
			const html = streamed(prefix, { gfm: true });
			if (prefix.includes("[docs]: https://example.com/docs\n")) {
				expect(html).toContain('<a href="https://example.com/docs">the docs</a>');
			}
			if (prefix.includes("[^1]: The footnote text.\n")) {
				expect(html).toContain("data-footnote-ref");
			}
		}
	});

	it("renders a finished text as a whole-document render does", () => {
		for (const name of ["fence-container-table.md", "chat-20-blocks.md", "definitions.md"]) {
			const text = fixture(name);
			const whole = renderToStaticMarkup(<Markdown remarkPlugins={[remarkGfm]}>{text}</Markdown>);
			expect(withoutBlockNewlines(streamed(text, { gfm: true }))).toBe(withoutBlockNewlines(whole));
		}
	});

	it("renders the S1 output when isStreaming is false", () => {
		const text = fixture("chat-20-blocks.md");
		expect(renderToStaticMarkup(<Markdown isStreaming={false}>{text}</Markdown>)).toBe(
			renderToStaticMarkup(<Markdown>{text}</Markdown>),
		);
	});
});

// Records the text of each paragraph it renders; module level, as a component must be.
const rendered: string[] = [];
function CountingParagraph({ children }: { children?: ReactNode }) {
	rendered.push(String(children));
	return <p>{children}</p>;
}

describe("streaming: only the end renders again (user story 2)", () => {
	// One paragraph per block, so a render of the counting `p` is a render of its block.
	const paragraphs = Array.from(
		{ length: 24 },
		(_, index) => `Paragraph ${index} has **bold** and \`code\`.\n\n`,
	).join("");

	it("renders 1 block per appended character and at most 2 when a block starts", () => {
		rendered.length = 0;
		const view = (text: string) => (
			// Inline objects and arrays, new on every render, as most call sites write them.
			<Markdown components={{ p: CountingParagraph }} isStreaming plugins={[]} remarkPlugins={[]}>
				{text}
			</Markdown>
		);
		const from = paragraphs.length - 200;
		const { rerender } = render(view(paragraphs.slice(0, from)));
		for (let end = from + 1; end <= paragraphs.length; end++) {
			rendered.length = 0;
			rerender(view(paragraphs.slice(0, end)));
			const startsBlock = paragraphs.slice(end - 3, end - 1) === "\n\n";
			expect(rendered.length).toBeLessThanOrEqual(startsBlock ? 2 : 1);
		}
	});

	function countingParser() {
		const counter = { parses: 0 };
		const countParses = () => () => {
			counter.parses++;
		};
		return { counter, countParses };
	}

	it("parses once when Markdown re-renders with equal inline props", () => {
		const { counter, countParses } = countingParser();
		const view = (text: string, more: PluggableList = []) => (
			<Markdown components={{ p: CountingParagraph }} remarkPlugins={[countParses, ...more]}>
				{text}
			</Markdown>
		);
		const { rerender } = render(view("a"));
		for (let index = 0; index < 9; index++) rerender(view("a"));
		expect(counter.parses).toBe(1);
		rerender(view("b"));
		expect(counter.parses).toBe(2);
		rerender(view("b", [remarkGfm]));
		expect(counter.parses).toBe(3);
	});

	it("parses once when MarkdownHooks re-renders with equal inline props", async () => {
		const { counter, countParses } = countingParser();
		const view = (text: string) => (
			<MarkdownHooks remarkPlugins={[countParses]}>{text}</MarkdownHooks>
		);
		const { container, rerender } = render(view("a"));
		await waitFor(() => expect(container.innerHTML).toBe("<p>a</p>"));
		for (let index = 0; index < 9; index++) {
			await act(async () => {
				rerender(view("a"));
			});
		}
		expect(counter.parses).toBe(1);
		rerender(view("b"));
		await waitFor(() => expect(container.innerHTML).toBe("<p>b</p>"));
		expect(counter.parses).toBe(2);
	});

	it("does not parse again when a streaming render repeats with equal props", () => {
		const { counter, countParses } = countingParser();
		const view = () => (
			<Markdown isStreaming remarkPlugins={[countParses]}>
				{paragraphs}
			</Markdown>
		);
		const { rerender } = render(view());
		const first = counter.parses;
		rerender(view());
		expect(counter.parses).toBe(first);
	});
});

// A stand-in for a block that draws (S3) or runs (S5): it may act only once its block is
// complete (AGENTS.md rule 3).
const calls = { draw: 0, execute: 0, seenIncomplete: [] as boolean[] };
function GuardedCode({ children }: { children?: ReactNode }) {
	const incomplete = useIsIncomplete();
	calls.seenIncomplete.push(incomplete);
	useEffect(() => {
		if (incomplete) return;
		calls.draw++;
		calls.execute++;
	}, [incomplete]);
	return <pre>{children}</pre>;
}

describe("streaming: nothing draws or runs from an incomplete block (user story 3)", () => {
	it("calls draw and execute 0 times while streaming, then once per code block", () => {
		calls.draw = 0;
		calls.execute = 0;
		calls.seenIncomplete.length = 0;
		const text = fixture("fence-container-table.md");
		const view = (prefix: string, isStreaming: boolean) => (
			<Markdown components={{ pre: GuardedCode }} isStreaming={isStreaming}>
				{prefix}
			</Markdown>
		);
		const { rerender } = render(view("", true));
		for (let end = 1; end <= text.length; end++) rerender(view(text.slice(0, end), true));
		expect(calls.draw).toBe(0);
		expect(calls.execute).toBe(0);
		expect(calls.seenIncomplete.length).toBeGreaterThan(0);
		expect(calls.seenIncomplete.every(Boolean)).toBe(true);

		rerender(view(text, false));
		expect(calls.draw).toBe(1);
		expect(calls.execute).toBe(1);
	});

	it("is complete outside a streaming render", () => {
		calls.seenIncomplete.length = 0;
		render(<Markdown components={{ pre: GuardedCode }}>{"```\nx\n```\n"}</Markdown>);
		expect(calls.seenIncomplete).toEqual([false]);
	});

	it("puts no trace of the signal on default elements", () => {
		expect(streamed("```js\na\n```\n\ntext\n").toLowerCase()).not.toContain("incomplete");
	});
});

describe("streaming with the syntax on (user story 4)", () => {
	const plugins: Plugin[] = [{ name: "test-syntax", blockKinds: [], syntax: true }];

	function nest(levels: number): string {
		let nested = "";
		for (let level = 0; level < levels; level++) nested += `::: l${level}\n`;
		nested += "**inner**\n";
		for (let level = 0; level < levels; level++) nested += ":::\n";
		return nested;
	}

	it("renders every prefix of fence-container-table.md without throwing", () => {
		const text = fixture("fence-container-table.md");
		for (let end = 0; end <= text.length; end++) {
			expect(() =>
				renderToStaticMarkup(
					<Markdown isStreaming plugins={plugins} remarkPlugins={[remarkGfm]}>
						{text.slice(0, end)}
					</Markdown>,
				),
			).not.toThrow();
		}
	});

	it("renders a finished text with containers as the whole-document render does", () => {
		const text = fixture("fence-container-table.md");
		const whole = renderToStaticMarkup(<Markdown plugins={plugins}>{text}</Markdown>);
		const blocks = renderToStaticMarkup(
			<Markdown isStreaming plugins={plugins}>
				{text}
			</Markdown>,
		);
		expect(withoutBlockNewlines(blocks)).toBe(withoutBlockNewlines(whole));
		expect(whole).toContain("<div>");
	});

	it.each([true, false])(
		"shows a 9-level nest's `:::` lines as text (isStreaming %s)",
		(isStreaming) => {
			const html = renderToStaticMarkup(
				<Markdown isStreaming={isStreaming} plugins={plugins}>
					{`a\n\n${nest(9)}\n==b==\n`}
				</Markdown>,
			);
			expect(html).toContain("::: l8");
			expect(html).toContain("<strong>inner</strong>");
			expect(html).toContain("<mark>b</mark>");
			expect(html).not.toContain("<div>");
		},
	);
});
