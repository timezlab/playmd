import type { Root } from "hast";
import type { Plugin } from "unified";
import { describe, expect, it } from "vitest";
import { toHast, toHastSync } from "../src/index.js";

// The core on its own (User Story 5): no React, no DOM. This file runs in vitest's default
// Node environment, where `document` does not exist.

describe("toHastSync and toHast", () => {
	it("run with no DOM", () => {
		expect(typeof (globalThis as { document?: unknown }).document).toBe("undefined");
		expect(toHastSync({ children: "a" }).children).toHaveLength(1);
	});

	it("give the same tree for the same input", async () => {
		const children = "# a\n\n*b* [c](/d)\n\n<i>e</i>";
		expect(await toHast({ children })).toEqual(toHastSync({ children }));
	});

	it("give the same tree for `\r\n`, `\r` and `\n` (FR-002)", () => {
		const lf = toHastSync({ children: "a\nb\n\nc" });
		expect(toHastSync({ children: "a\r\nb\r\n\r\nc" })).toEqual(lf);
		expect(toHastSync({ children: "a\rb\r\rc" })).toEqual(lf);
	});

	it("leave GFM off unless a plugin turns it on (FR-005)", () => {
		const tree = toHastSync({ children: "~a~ www.b.com" });
		expect(JSON.stringify(tree)).not.toContain('"del"');
		expect(JSON.stringify(tree)).not.toContain('"a","properties"');
	});

	it("run an async rehype plugin with toHast", async () => {
		const addClass: Plugin<[], Root> = () => async (tree) => {
			await Promise.resolve();
			const first = tree.children[0];
			if (first?.type === "element") first.properties = { className: ["x"] };
		};
		const tree = await toHast({ children: "a", rehypePlugins: [addClass] });
		expect(tree.children[0]).toMatchObject({ tagName: "p", properties: { className: ["x"] } });
	});

	it("let an error from the consumer's plugin reach the caller (ADR 0008 amendment)", async () => {
		const failing: Plugin<[], Root> = () => () => {
			throw new Error("plugin failed");
		};
		expect(() => toHastSync({ children: "a", rehypePlugins: [failing] })).toThrow("plugin failed");
		await expect(toHast({ children: "a", rehypePlugins: [failing] })).rejects.toThrow(
			"plugin failed",
		);
	});
});
