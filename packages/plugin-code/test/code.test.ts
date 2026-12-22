import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	type BlockData,
	createServerHost,
	defaultDarkTheme,
	defaultLightTheme,
	type EngineTheme,
	toHast,
} from "@playmd/core";
import type { Element, Root, RootContent } from "hast";
import { describe, expect, it, vi } from "vitest";
import { codePlugin } from "../src/index.js";

// Shiki through a server host (US1 scenario 2, FR-019, FR-022, research R8 and R11).

const fixture = readFileSync(
	join(import.meta.dirname, "../../core/test/fixtures/blocks/code.md"),
	"utf8",
);

function elements(node: Root | RootContent): Element[] {
	const found: Element[] = [];
	if (node.type === "element") found.push(node);
	if ("children" in node) for (const child of node.children) found.push(...elements(child));
	return found;
}

function textOf(node: Root | RootContent): string {
	if (node.type === "text") return node.value;
	if ("children" in node) return node.children.map(textOf).join("");
	return "";
}

function blockData(tree: Root): BlockData[] {
	return elements(tree).flatMap((element) =>
		element.data?.playmdBlock ? [element.data.playmdBlock] : [],
	);
}

/** Every colour in the `style` attributes of a tree, lowercased. */
function colours(tree: Root): string[] {
	return elements(tree).flatMap((element) =>
		[...String(element.properties.style ?? "").matchAll(/#[0-9a-f]{3,8}\b/gi)].map((match) =>
			match[0].toLowerCase(),
		),
	);
}

/** Every colour a theme holds, lowercased. */
function themeColours(theme: EngineTheme): Set<string> {
	const values = [
		theme.paper,
		theme.ink,
		...Object.values(theme.palette).flatMap((entry) => [entry.text, entry.background]),
		...Object.values(theme.code ?? {}),
	];
	return new Set(values.map((value) => value.toLowerCase()));
}

async function render(children: string, options: Parameters<typeof codePlugin>[0] = {}) {
	return toHast({
		children,
		plugins: [codePlugin(options)],
		host: createServerHost(),
	});
}

describe("code drawn on the server", () => {
	it("colours python and ts, and keeps the code text", async () => {
		const tree = await render(fixture);
		const drawn = blockData(tree).filter((data) => data.poster);
		// python, ts, and `python {run=}`.
		expect(drawn.map((data) => data.block.kind)).toEqual(["code", "code", "code"]);
		for (const data of drawn) {
			const poster = data.poster as Root;
			const pre = elements(poster).find((element) => element.tagName === "pre");
			expect(pre).toBeDefined();
			expect(colours(poster).length).toBeGreaterThan(2);
			expect(textOf(poster)).toBe(data.block.source);
		}
	});

	it("gives an unknown language, no language and attributes only a plain code block", async () => {
		const tree = await render(fixture);
		const all = elements(tree);
		expect(all.some((element) => String(element.properties.className).includes("error"))).toBe(
			false,
		);
		for (const text of [
			"plain text in an unknown language",
			"no language at all",
			"attributes only",
		]) {
			const code = all.find(
				(element) => element.tagName === "code" && textOf(element).startsWith(text),
			);
			expect(code, text).toBeDefined();
			const pre = all.find((element) => element.children.includes(code as Element));
			expect(pre?.tagName, text).toBe("pre");
			expect(colours({ type: "root", children: [pre as Element] }), text).toEqual([]);
		}
	});

	it("renders `python {run=}` as Python", async () => {
		const [data] = blockData(await render('```python {run=}\nprint("x")\n```\n'));
		expect(data?.block.state).toBe("ready");
		expect(data?.poster && colours(data.poster).length).toBeGreaterThan(1);
	});

	it("does not colour a block over 100,000 characters", async () => {
		const [data] = blockData(await render(`\`\`\`python\n${"x".repeat(100_001)}\n\`\`\`\n`));
		expect(data?.block).toMatchObject({ state: "fallback", note: "too large to draw" });
	});

	it("uses a consumer's language map in place of the built-in one", async () => {
		const languages = { python: () => import("@shikijs/langs/python") };
		const tree = await render("```python\nx = 1\n```\n\n```ts\nconst x = 1;\n```\n", {
			languages,
		});
		expect(blockData(tree).map((data) => data.poster !== undefined)).toEqual([true, false]);
	});
});

describe("code colours come from the theme (FR-022)", () => {
	const source = '```python\ndef f(x):\n    return "s" + str(1)  # c\n```\n';
	const red: EngineTheme = {
		...defaultLightTheme,
		code: { keyword: "#aa0000", string: "#00aa00", comment: "#0000aa", number: "#aaaa00" },
	};
	const blue: EngineTheme = {
		...defaultLightTheme,
		code: { keyword: "#0000ff", string: "#ff00ff", comment: "#00ffff", number: "#ff8800" },
	};

	async function posterWith(theme: EngineTheme): Promise<Root> {
		const [data] = blockData(
			await toHast({
				children: source,
				plugins: [codePlugin()],
				theme,
				host: createServerHost({ theme }),
			}),
		);
		if (!data?.poster) throw new Error("no poster");
		return data.poster;
	}

	it.each([
		["red", red],
		["blue", blue],
		["the default dark theme", defaultDarkTheme],
	])("uses only colours of the %s theme", async (_name, theme) => {
		const used = colours(await posterWith(theme));
		const allowed = themeColours(theme);
		expect(used.length).toBeGreaterThan(0);
		expect(used.filter((colour) => !allowed.has(colour))).toEqual([]);
	});

	it("gives two themes different token colours for the same fence", async () => {
		const fromRed = new Set(colours(await posterWith(red)));
		const fromBlue = new Set(colours(await posterWith(blue)));
		expect(fromRed.has("#aa0000")).toBe(true);
		expect(fromBlue.has("#0000ff")).toBe(true);
		expect(fromRed.has("#0000ff")).toBe(false);
	});
});

// A slow machine must not change the picture: Shiki cuts a line short after 500 ms by default,
// which made the server and browser trees differ under load (spec 004, found by same-tree).
describe("code drawn on a slow machine", () => {
	it("gives the same tokens when every clock read jumps a second", async () => {
		const fence = '```python\nprint("hello")\n```\n';
		const steady = JSON.stringify(await render(fence));
		let now = Date.now();
		const clock = vi.spyOn(Date, "now").mockImplementation(() => {
			now += 1_000;
			return now;
		});
		try {
			expect(JSON.stringify(await render(fence))).toBe(steady);
		} finally {
			clock.mockRestore();
		}
	});
});
