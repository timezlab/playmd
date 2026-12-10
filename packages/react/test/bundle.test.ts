import { describe, expect, it } from "vitest";
import { bundleEntry, packageAliases } from "../scripts/bundle-entries.mjs";

// SC-006 and FR-025 (research R12): a page loads only the engines its plugins need, and a
// language grammar only when a document uses it.

const heavy = [
	"pyodide",
	"codemirror",
	"echarts",
	"shiki",
	"@shikijs",
	"plugin-code",
	"plugin-columns",
	"plugin-ink",
];
const buildTimeoutMs = 60_000;

describe("the initial chunk of a page", () => {
	it(
		"holds no heavy engine and no other plugin when only math is used",
		async () => {
			const { initialModuleIds } = await bundleEntry("math-only", packageAliases("source"));
			expect(initialModuleIds.some((id) => id.includes("katex"))).toBe(true);
			const ids = initialModuleIds.map((id) => id.replaceAll("\\", "/"));
			for (const name of heavy) expect(ids.filter((id) => id.includes(name))).toEqual([]);
		},
		buildTimeoutMs,
	);

	it(
		"holds no language grammar when only code is used",
		async () => {
			const { initialModuleIds } = await bundleEntry("code-only", packageAliases("source"));
			const ids = initialModuleIds.map((id) => id.replaceAll("\\", "/"));
			expect(ids.some((id) => id.includes("plugin-code"))).toBe(true);
			expect(ids.filter((id) => id.includes("@shikijs/langs"))).toEqual([]);
		},
		buildTimeoutMs,
	);
});
