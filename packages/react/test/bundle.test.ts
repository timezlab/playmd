import { describe, expect, it, vi } from "vitest";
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

	// Spec 005 SC-009: 327,448 bytes at the end of S3b, plus 1%.
	it(
		"grows by at most 1% over S3b when no block of S4 is used",
		async () => {
			// Vitest sets NODE_ENV to "test", with which the dependencies' development code is
			// bundled; a page, and measure-bundle.mjs, gets the production code.
			vi.stubEnv("NODE_ENV", "production");
			const { initial } = await bundleEntry("markdown-only", packageAliases("source")).finally(() =>
				vi.unstubAllEnvs(),
			);
			expect(initial.raw).toBeLessThanOrEqual(330_722);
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

// Spec 005 US5 (FR-031): a page with parameters pays for the chart engine only when a chart is
// drawn in the browser.
describe("a page with parameters", () => {
	const enginePaths = ["node_modules/echarts/", "node_modules/zrender/"];
	const engineModules = (ids: readonly string[]) =>
		ids
			.map((id) => id.replaceAll("\\", "/"))
			.filter((id) => enginePaths.some((path) => id.includes(path)));

	it(
		"holds no chart engine in any chunk without the plugin that draws charts",
		async () => {
			const { moduleIds } = await bundleEntry("params-only", packageAliases("source"));
			expect(moduleIds.some((id) => id.includes("plugin-params"))).toBe(true);
			expect(engineModules(moduleIds)).toEqual([]);
		},
		buildTimeoutMs,
	);

	it(
		"loads the chart engine only after the first chart",
		async () => {
			const result = await bundleEntry("chart-only", packageAliases("source"));
			expect(engineModules(result.initialModuleIds)).toEqual([]);
			expect(engineModules(result.moduleIds).length).toBeGreaterThan(0);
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
