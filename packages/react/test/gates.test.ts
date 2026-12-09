// ARCHITECTURE.md fixes the dependency direction: next and the plugins import react, never the
// other way. These tests run the real linter on a violation, so a config edit that switches the
// rule off fails here. Each failing case has a control that passes. Same pattern as
// packages/core/test/gates.test.ts.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const repoRoot = join(import.meta.dirname, "..", "..", "..");
const reactSourceDir = join(repoRoot, "packages", "react", "src");
// The package's own bin script, run through the current Node: the sh shim in node_modules/.bin
// cannot be spawned on Windows.
const biomeScript = join(repoRoot, "node_modules", "@biomejs", "biome", "bin", "biome");

// Probe files live in a scratch folder inside src, because the rule is matched on the real
// location. Do not run this while `biome check .` or a build runs on the same tree.
const scratchDirs: string[] = [];

afterEach(() => {
	for (const scratchDir of scratchDirs.splice(0)) {
		rmSync(scratchDir, { recursive: true, force: true });
	}
});

function lintProbe(source: string) {
	const scratchDir = mkdtempSync(join(reactSourceDir, "scratch-"));
	scratchDirs.push(scratchDir);
	const probePath = join(scratchDir, "probe.ts");
	writeFileSync(probePath, source);
	return spawnSync(process.execPath, [biomeScript, "lint", probePath], {
		cwd: repoRoot,
		encoding: "utf8",
	});
}

describe("lint: react imports", () => {
	const cases = [
		["next", 'import { headers } from "next/headers";\nexport const read = headers;\n'],
		["next (bare)", 'import next from "next";\nexport const app = next;\n'],
		[
			"a playmd plugin",
			'import { mathPlugin } from "@playmd/plugin-math";\nexport const plugin = mathPlugin;\n',
		],
	] as const;

	it("accepts an import of @playmd/core", () => {
		const result = lintProbe(
			'import { toHastSync } from "@playmd/core";\nexport const run = toHastSync;\n',
		);
		expect(result.status, result.stdout + result.stderr).toBe(0);
	});

	it.each(cases)("rejects %s in packages/react/src", (_name, source) => {
		const result = lintProbe(source);
		expect(result.status).not.toBe(0);
		expect(result.stdout + result.stderr).toContain("noRestrictedImports");
	});
});

// Research R7: React's server build has no createContext, so the incomplete signal's context
// lives in client modules that a server component reaches only as a client reference.
describe("client boundary for the incomplete signal", () => {
	const read = (name: string) => readFileSync(join(reactSourceDir, name), "utf8");

	it.each(["block-context.ts", "streaming-markdown.tsx"])('%s starts with "use client"', (name) => {
		expect(read(name).startsWith('"use client";')).toBe(true);
	});

	it("markdown.ts does not import the context module", () => {
		expect(read("markdown.ts")).not.toContain("block-context");
	});
});
