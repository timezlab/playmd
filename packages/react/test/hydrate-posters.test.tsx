// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type BlockData, createServerHost, type Plugin, toHast, toHastSync } from "@playmd/core";
import { codePlugin } from "@playmd/plugin-code";
import { mathPlugin } from "@playmd/plugin-math";
import { act, waitFor } from "@testing-library/react";
import type { Element, Root, RootContent } from "hast";
import { createElement, type ReactElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { blockComponent } from "../src/block-component.js";
import { BlockSlot } from "../src/block-slot.js";
import { Markdown } from "../src/index.js";

// US3 on React's two paths (research R7):
// - `Markdown` rendered on a server and hydrated in the browser: both render the source, the
//   browser draws after hydration, and nothing mismatches;
// - `MarkdownAsync` with a server host (a Server Component): a drawn block is plain elements,
//   with no `BlockSlot`, so there is nothing to hydrate; a block still to draw hands
//   `BlockSlot` only plain data, which can cross to the client.

const allBlocks = readFileSync(
	join(import.meta.dirname, "../../core/test/fixtures/blocks/all-blocks.md"),
	"utf8",
);
const plugins: Plugin[] = [mathPlugin(), codePlugin()];

function blockElements(tree: Root): Element[] {
	const found: Element[] = [];
	const walk = (node: Root | RootContent) => {
		if (node.type === "element" && node.data?.playmdBlock) found.push(node);
		else if ("children" in node) for (const child of node.children) walk(child);
	};
	walk(tree);
	return found;
}

afterEach(() => {
	vi.restoreAllMocks();
	document.body.innerHTML = "";
});

describe("Markdown hydrated after a server render", () => {
	it("hydrates with no mismatch, then draws in the browser", async () => {
		const element = createElement(Markdown, { plugins }, allBlocks);
		const html = renderToString(element);
		expect(html).toContain("playmd-drawing");

		const container = document.createElement("div");
		// Test setup: the server's HTML, as the browser would receive it.
		container.innerHTML = html;
		document.body.append(container);
		const errors = vi.spyOn(console, "error");
		const recoverable = vi.fn();
		await act(async () => {
			hydrateRoot(container, element, { onRecoverableError: recoverable });
		});

		expect(recoverable).not.toHaveBeenCalled();
		expect(errors).not.toHaveBeenCalled();
		await waitFor(() => expect(container.querySelectorAll(".katex")).toHaveLength(3));
		await waitFor(() => expect(container.querySelectorAll("pre.shiki")).toHaveLength(2));
		expect(container.querySelector(".playmd-drawing")).toBeNull();
	});
});

describe("MarkdownAsync's blocks under Server Components", () => {
	it("renders a block drawn on the server as plain elements, with no BlockSlot", async () => {
		const tree = await toHast({ children: allBlocks, plugins, host: createServerHost() });
		const Block = blockComponent(plugins, undefined);
		const drawn = blockElements(tree);
		expect(drawn).toHaveLength(5);
		for (const node of drawn) {
			const rendered: ReactElement = Block({ node });
			expect(rendered.type).toBe(node.tagName === "playmd-inline" ? "span" : "div");
			expect(rendered.type).not.toBe(BlockSlot);
		}
	});

	it("gives BlockSlot only data that survives serialization", () => {
		const tree = toHastSync({ children: allBlocks, plugins });
		const ready = blockElements(tree)
			.map((node) => node.data?.playmdBlock as BlockData)
			.filter((data) => data.block.state === "ready");
		expect(ready).toHaveLength(5);
		for (const data of ready) {
			expect(JSON.parse(JSON.stringify(data.block))).toEqual(data.block);
		}
	});
});
