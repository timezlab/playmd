import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createServerHost } from "@playmd/core";
import { d2Plugin } from "@playmd/plugin-d2";
import { echartsPlugin } from "@playmd/plugin-echarts";
import { graphvizPlugin } from "@playmd/plugin-graphviz";
import { mermaidPlugin } from "@playmd/plugin-mermaid";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { section } from "../../core/test/block-helpers.js";
import { MarkdownAsync } from "../src/index.js";

// Spec 004 US2 scenarios 1 and 2, and the roadmap's S3b line 2: on a server host the HTML holds
// one sealed picture per D2, Graphviz and ECharts block, labels as text, before any script
// runs; a Mermaid block shows its source in its box.

const valid = (name: string) =>
	section(
		readFileSync(resolve(`packages/plugin-${name}/test/fixtures/diagrams.md`), "utf8"),
		"valid",
	);

const plugins = [graphvizPlugin(), d2Plugin(), echartsPlugin(), mermaidPlugin()];

async function serverHtml(children: string): Promise<string> {
	return renderToString(await MarkdownAsync({ children, plugins, host: createServerHost() }));
}

/** What follows each block wrapper's opening tag, in order. */
function pictures(html: string): string[] {
	return html.split(/<div class="playmd-block" data-kind="[^"]*">/).slice(1);
}

describe("diagrams in the server HTML", () => {
	it.each([
		["graphviz", 3, ["parse", "cache", "name"]],
		["d2", 3, ["reader", "cache", "author"]],
		["echarts", 3, ["Blocks per document"]],
	])("holds one sealed svg per %s block, labels as text", async (name, count, labels) => {
		const html = await serverHtml(valid(name));
		const found = pictures(html);
		expect(found).toHaveLength(count);
		for (const picture of found) {
			expect(picture).toMatch(/^\s*<svg/);
			expect(picture).not.toContain("playmd-fallback");
		}
		for (const label of labels) expect(html).toMatch(new RegExp(`<text[^>]*>[^<]*${label}`));
		expect(html).not.toMatch(/<script|\son[a-z]+=/i);
	});

	it("shows each Mermaid block's source in its box", async () => {
		const html = await serverHtml(valid("mermaid"));
		const found = pictures(html);
		expect(found).toHaveLength(5);
		for (const picture of found) expect(picture).toMatch(/^\s*<pre class="playmd-fallback"/);
		expect(html).toContain("sequenceDiagram");
		expect(html).not.toContain("<svg");
	});
});
