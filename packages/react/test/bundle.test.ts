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

	// Spec 004 US1 (research R1, SC-001): the sealers load when a poster of their format is
	// first sealed, so no page carries css-tree or parse5 up front.
	it.each(["markdown-only", "math-only", "code-only"])(
		"holds no sealer parser in the initial chunk of %s",
		async (entry) => {
			const { initialModuleIds } = await bundleEntry(entry, packageAliases("source"));
			const ids = initialModuleIds.map((id) => id.replaceAll("\\", "/"));
			for (const name of ["css-tree", "source-map-js", "parse5"]) {
				expect(ids.filter((id) => id.includes(name))).toEqual([]);
			}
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

// Spec 004 US6 (research R9, SC-005): a page with one diagram plugin holds no module of the
// other three engines in any chunk, and loads its own engine only when a block needs it.
describe("a page with one diagram plugin", () => {
	const engines = {
		"dot-only": "node_modules/@viz-js/viz/",
		"d2-only": "node_modules/@d2lang/d2/",
		"echarts-only": "node_modules/echarts/",
		"mermaid-only": "node_modules/mermaid/",
	};
	// ECharts draws through zrender, its own package.
	const alsoOf: Record<string, string[]> = { "echarts-only": ["node_modules/zrender/"] };
	const diagramBuildTimeoutMs = 180_000;

	it.each(Object.entries(engines))(
		"%s: no other engine in any chunk, and its own only after the first block",
		async (entry, own) => {
			const result = await bundleEntry(entry, packageAliases("source"));
			const all = result.moduleIds.map((id) => id.replaceAll("\\", "/"));
			const initial = result.initialModuleIds.map((id) => id.replaceAll("\\", "/"));
			const ownPaths = [own, ...(alsoOf[entry] ?? [])];
			for (const [other, path] of Object.entries(engines)) {
				if (other === entry) continue;
				const paths = [path, ...(alsoOf[other] ?? [])];
				expect(all.filter((id) => paths.some((p) => id.includes(p)))).toEqual([]);
			}
			expect(all.some((id) => id.includes(own))).toBe(true);
			expect(initial.filter((id) => ownPaths.some((p) => id.includes(p)))).toEqual([]);
		},
		diagramBuildTimeoutMs,
	);
});
