import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createServerHost } from "@playmd/core";
import { codePlugin } from "@playmd/plugin-code";
import { mathPlugin } from "@playmd/plugin-math";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarkdownAsync } from "../src/index.js";

// SC-001: with a server host, the server HTML holds every formula typeset and every code block
// coloured, so nothing waits for the browser.

const allBlocks = readFileSync(
	join(import.meta.dirname, "../../core/test/fixtures/blocks/all-blocks.md"),
	"utf8",
);

describe("posters in the server HTML (SC-001)", async () => {
	const html = renderToString(
		await MarkdownAsync({
			children: allBlocks,
			plugins: [mathPlugin(), codePlugin()],
			host: createServerHost(),
		}),
	);

	it("typesets every formula", () => {
		for (const source of ["a + b", "e^{i\\pi} + 1 = 0", "\\int_0^\\infty e^{-x}\\,dx = 1"]) {
			const escaped = source.replaceAll("&", "&amp;");
			expect(html).toContain(`<annotation encoding="application/x-tex">${escaped}</annotation>`);
		}
		expect(html.match(/class="katex"/g)).toHaveLength(3);
	});

	it("colours every code block", () => {
		expect(html.match(/<pre class="shiki/g)).toHaveLength(2);
		expect(html).toContain("answer");
	});

	it("leaves nothing for the browser to draw, and keeps prices as text", () => {
		expect(html).not.toContain("playmd-drawing");
		expect(html).not.toContain("playmd-pending");
		expect(html).toContain("a price of $5 and $10.");
	});
});
