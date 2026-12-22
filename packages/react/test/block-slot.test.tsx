// @vitest-environment jsdom
import {
	type BlockKind,
	createServerHost,
	type Plugin,
	type Poster,
	type SealedTree,
} from "@playmd/core";
import { render, waitFor } from "@testing-library/react";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { emitSealed, Markdown, MarkdownAsync } from "../src/index.js";

// Stage 7 for plugin blocks with a test-double kind (contracts/public-api.md, React section).

function picPlugin(options: { where?: "server" | "browser" | "both"; fail?: boolean } = {}) {
	const calls = { draw: 0 };
	const kind: BlockKind<string> = {
		name: "pic",
		match: { fence: ["pic"] },
		where: options.where ?? "both",
		parse: (input) =>
			input.source.startsWith("bad")
				? { ok: false, reason: "bad body", line: 1 }
				: { ok: true, spec: input.source },
		draw: async (spec): Promise<Poster> => {
			calls.draw++;
			if (options.fail) throw new Error("engine broke");
			return {
				format: "trusted-hast",
				engine: "test",
				tree: {
					type: "root",
					children: [
						{
							type: "element",
							tagName: "b",
							properties: { className: ["drawn"] },
							children: [{ type: "text", value: spec }],
						},
					],
				},
			};
		},
	};
	const plugins: Plugin[] = [{ name: "pic", blockKinds: [kind] }];
	return { calls, plugins };
}

const fence = (body: string) => `\`\`\`pic\n${body}\n\`\`\`\n`;

describe("plugin blocks in React", () => {
	it("shows a pending box while streaming", () => {
		const { calls, plugins } = picPlugin();
		const html = renderToStaticMarkup(
			<Markdown isStreaming plugins={plugins}>
				{fence("a")}
			</Markdown>,
		);
		expect(html).toContain('class="playmd-pending"');
		expect(html).toContain('aria-busy="true"');
		expect(calls.draw).toBe(0);
	});

	it("shows an error box with kind, line, reason and source", () => {
		const { plugins } = picPlugin();
		const html = renderToStaticMarkup(
			<Markdown plugins={plugins}>{`a\n\n${fence("bad x")}`}</Markdown>,
		);
		expect(html).toContain('class="playmd-error"');
		expect(html).toContain('role="note"');
		expect(html).toContain("<strong>pic</strong> line 4: bad body");
		expect(html).toContain("<pre><code>bad x</code></pre>");
	});

	it("shows the source, then the picture drawn in the browser", async () => {
		const { calls, plugins } = picPlugin();
		const view = render(<Markdown plugins={plugins}>{fence("hello")}</Markdown>);
		expect(view.container.querySelector("pre.playmd-drawing")?.textContent).toBe("hello");
		await waitFor(() => expect(view.container.querySelector("b.drawn")?.textContent).toBe("hello"));
		expect(view.container.querySelector("pre.playmd-drawing")).toBeNull();
		expect(calls.draw).toBe(1);
	});

	it("shows the fallback when the browser draw fails", async () => {
		const { plugins } = picPlugin({ fail: true });
		const view = render(<Markdown plugins={plugins}>{fence("hello")}</Markdown>);
		await waitFor(() => expect(view.container.querySelector("pre.playmd-fallback")).not.toBeNull());
	});

	it("shows the error box when the browser draw finds the source invalid (spec 004 R2)", async () => {
		const kind: BlockKind<string> = {
			name: "pic",
			match: { fence: ["pic"] },
			parse: (input) => ({ ok: true, spec: input.source }),
			draw: async () => ({ format: "invalid", reason: "no such node", line: 2 }),
		};
		const plugins: Plugin[] = [{ name: "pic", blockKinds: [kind] }];
		const view = render(<Markdown plugins={plugins}>{`a\n\n${fence("x\ny")}`}</Markdown>);
		await waitFor(() =>
			expect(view.container.querySelector(".playmd-error")?.textContent).toContain(
				"pic line 5: no such node",
			),
		);
		expect(view.container.querySelector("pre.playmd-fallback")).toBeNull();
	});

	it("refuses a hand-made tree passed to emitSealed", () => {
		const forged = {
			type: "root",
			children: [{ type: "text", value: "x" }],
		} as unknown as SealedTree;
		expect(emitSealed(forged)).toBeNull();
	});

	it("throws when components sets a reserved tag name", () => {
		const components = { "playmd-block": () => null } as unknown as Record<string, never>;
		expect(() => renderToStaticMarkup(<Markdown components={components}>{"a"}</Markdown>)).toThrow(
			"reserved tag name",
		);
	});

	it("puts the server-drawn poster in MarkdownAsync's HTML, with no drawing placeholder", async () => {
		const { calls, plugins } = picPlugin();
		const html = renderToString(
			await MarkdownAsync({ children: fence("served"), plugins, host: createServerHost() }),
		);
		expect(html).toContain('<b class="drawn">served</b>');
		expect(html).not.toContain("playmd-drawing");
		expect(calls.draw).toBe(1);
	});

	it("leaves a browser-only kind to the browser on the server host", async () => {
		const { calls, plugins } = picPlugin({ where: "browser" });
		const html = renderToString(
			await MarkdownAsync({ children: fence("later"), plugins, host: createServerHost() }),
		);
		expect(html).toContain('class="playmd-fallback"');
		expect(calls.draw).toBe(0);
	});

	it("draws a browser-only kind in the browser after a server render", async () => {
		const { calls, plugins } = picPlugin({ where: "browser" });
		const served = await MarkdownAsync({
			children: fence("later"),
			plugins,
			host: createServerHost(),
		});
		const view = render(served);
		expect(view.container.querySelector("pre.playmd-fallback")?.textContent).toBe("later");
		await waitFor(() => expect(view.container.querySelector("b.drawn")?.textContent).toBe("later"));
		expect(view.container.querySelector("pre.playmd-fallback")).toBeNull();
		expect(calls.draw).toBe(1);
	});
});
