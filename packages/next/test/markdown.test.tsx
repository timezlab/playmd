import { type BlockKind, defaultDarkTheme, type Plugin } from "@playmd/core";
import { graphvizPlugin } from "@playmd/plugin-graphviz";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown } from "../src/index.js";

// Spec 004 T044 (US4, research R7): `Markdown` is MarkdownAsync with a server host kept per
// theme for the process, so the poster cache serves every request.

function countingPlugin() {
	const calls = { draw: 0 };
	const kind: BlockKind<string> = {
		name: "count",
		match: { fence: ["count"] },
		where: "both",
		parse: (input) => ({ ok: true, spec: input.source }),
		draw: async (source) => {
			calls.draw++;
			return { format: "svg", text: `<svg width="1" height="1"><title>${source}</title></svg>` };
		},
	};
	const plugin: Plugin = { name: "count", blockKinds: [kind] };
	return { calls, plugins: [plugin] };
}

describe("@playmd/next Markdown", () => {
	it("draws a Graphviz block into the server HTML", async () => {
		const html = renderToString(
			await Markdown({
				children: "```dot\ndigraph { a -> b }\n```\n",
				plugins: [graphvizPlugin()],
			}),
		);
		expect(html).toMatch(/<div class="playmd-block" data-kind="dot"><svg/);
		expect(html).not.toContain("playmd-fallback");
	});

	it("keeps one host per theme: a second request is served from its cache", async () => {
		const { calls, plugins } = countingPlugin();
		const children = "```count\nsame text\n```\n";
		await Markdown({ children, plugins });
		await Markdown({ children, plugins });
		expect(calls.draw).toBe(1);
		await Markdown({ children, plugins, theme: defaultDarkTheme });
		expect(calls.draw).toBe(2);
		await Markdown({ children, plugins, theme: defaultDarkTheme });
		expect(calls.draw).toBe(2);
	});
});
