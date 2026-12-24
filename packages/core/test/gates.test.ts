// Rule 1 in AGENTS.md says packages/core has no React and no DOM. These tests run the real
// linter and type-checker on a violation, so a config edit that switches a gate off fails here
// instead of going unnoticed. Each failing case has a control that passes, to show the failure
// comes from the violation and not from a broken setup.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const repoRoot = join(import.meta.dirname, "..", "..", "..");
const coreDir = join(repoRoot, "packages", "core");
// The packages' own bin scripts, run through the current Node. The shims in node_modules/.bin
// are `sh` scripts on every platform, and Windows cannot spawn them (ENOENT).
const biomeScript = join(repoRoot, "node_modules", "@biomejs", "biome", "bin", "biome");
const tscScript = join(repoRoot, "node_modules", "typescript", "bin", "tsc");

function runNodeScript(script: string, args: string[]) {
	return spawnSync(process.execPath, [script, ...args], { cwd: repoRoot, encoding: "utf8" });
}

// Probe files live in a scratch folder inside the package, because the rules and the
// `extends` paths are matched on the real location. The folder is removed after each test.
// Do not run this while `biome check .` or a build runs on the same tree.
const scratchDirs: string[] = [];

function makeScratchDir(parentDir: string) {
	const scratchDir = mkdtempSync(join(parentDir, "scratch-"));
	scratchDirs.push(scratchDir);
	return scratchDir;
}

afterEach(() => {
	for (const scratchDir of scratchDirs.splice(0)) {
		rmSync(scratchDir, { recursive: true, force: true });
	}
});

function lintProbe(parentDir: string, source: string) {
	const probePath = join(makeScratchDir(parentDir), "probe.ts");
	writeFileSync(probePath, source);
	return runNodeScript(biomeScript, ["lint", probePath]);
}

describe("lint: core imports", () => {
	const coreSourceDir = join(coreDir, "src");
	const coreTestDir = join(coreDir, "test");
	const cases = [
		["react", 'import { useState } from "react";\nexport const hook = useState;\n'],
		[
			"react-dom/server",
			'import { renderToString } from "react-dom/server";\nexport const render = renderToString;\n',
		],
		["node:fs", 'import { readFileSync } from "node:fs";\nexport const read = readFileSync;\n'],
	] as const;

	it("accepts a plain module", () => {
		const result = lintProbe(coreSourceDir, "export const one = 1;\n");
		expect(result.status, result.stdout + result.stderr).toBe(0);
	});

	it.each(cases)("rejects %s in packages/core/src", (_name, source) => {
		const result = lintProbe(coreSourceDir, source);
		expect(result.status).not.toBe(0);
		expect(result.stdout + result.stderr).toContain("noRestrictedImports");
	});

	it("rejects react in packages/core/test too", () => {
		const result = lintProbe(
			coreTestDir,
			'import { useState } from "react";\nexport const hook = useState;\n',
		);
		expect(result.status).not.toBe(0);
		expect(result.stdout + result.stderr).toContain("noRestrictedImports");
	});

	it("still allows node: imports in tests, which run on Node", () => {
		const result = lintProbe(
			coreTestDir,
			'import { readFileSync } from "node:fs";\nexport const read = readFileSync;\n',
		);
		expect(result.status, result.stdout + result.stderr).toBe(0);
	});
});

describe("typecheck: core has no DOM", () => {
	function typecheckSource(source: string) {
		const scratchDir = makeScratchDir(join(coreDir, "test"));
		writeFileSync(join(scratchDir, "probe.ts"), source);
		writeFileSync(
			join(scratchDir, "tsconfig.json"),
			JSON.stringify({
				extends: "../../tsconfig.json",
				compilerOptions: { rootDir: ".", noEmit: true },
				include: ["probe.ts"],
				exclude: [],
			}),
		);
		return runNodeScript(tscScript, ["-p", scratchDir]);
	}

	it("accepts code that uses only ES and the URL global", () => {
		const result = typecheckSource('export const host = new URL("https://example.com").host;\n');
		expect(result.status, result.stdout + result.stderr).toBe(0);
	});

	it("rejects the DOM global document", () => {
		const result = typecheckSource("export const body = document.body;\n");
		expect(result.status).not.toBe(0);
		expect(result.stdout + result.stderr).toContain("document");
	});

	it("rejects DOM types such as HTMLElement", () => {
		const result = typecheckSource("export const make = (): HTMLElement | null => null;\n");
		expect(result.status).not.toBe(0);
		expect(result.stdout + result.stderr).toContain("HTMLElement");
	});
});

// Plans 003 and 004: the plugin packages hold the same line as core (no React, no DOM, no node: in src).
describe.each([
	"plugin-math",
	"plugin-code",
	"plugin-columns",
	"plugin-ink",
	"plugin-graphviz",
	"plugin-d2",
	"plugin-echarts",
	"plugin-mermaid",
	"plugin-params",
])("gates for packages/%s", (name) => {
	const packageDir = join(repoRoot, "packages", name);

	it("accepts a plain module in src", () => {
		const result = lintProbe(join(packageDir, "src"), "export const one = 1;\n");
		expect(result.status, result.stdout + result.stderr).toBe(0);
	});

	it.each([
		["react", 'import { useState } from "react";\nexport const hook = useState;\n'],
		["node:fs", 'import { readFileSync } from "node:fs";\nexport const read = readFileSync;\n'],
	])("rejects %s in src", (_import, source) => {
		const result = lintProbe(join(packageDir, "src"), source);
		expect(result.status).not.toBe(0);
		expect(result.stdout + result.stderr).toContain("noRestrictedImports");
	});

	it("rejects react in test", () => {
		const result = lintProbe(
			join(packageDir, "test"),
			'import { useState } from "react";\nexport const hook = useState;\n',
		);
		expect(result.status).not.toBe(0);
		expect(result.stdout + result.stderr).toContain("noRestrictedImports");
	});

	it("rejects the DOM global document in the type check", () => {
		const scratchDir = makeScratchDir(join(packageDir, "test"));
		writeFileSync(join(scratchDir, "probe.ts"), "export const body = document.body;\n");
		writeFileSync(
			join(scratchDir, "tsconfig.json"),
			JSON.stringify({
				extends: "../../tsconfig.json",
				compilerOptions: { rootDir: ".", noEmit: true },
				include: ["probe.ts"],
				exclude: [],
			}),
		);
		const result = runNodeScript(tscScript, ["-p", scratchDir]);
		expect(result.status).not.toBe(0);
		expect(result.stdout + result.stderr).toContain("document");
	});
});

// Plan 005: a plugin's /react entry is the one place in a plugin package where React may be.
describe("gates for a plugin's /react entry", () => {
	const paramsDir = join(repoRoot, "packages", "plugin-params");
	const reactSource = join(paramsDir, "src", "react");
	const usesReact = 'import { useState } from "react";\nexport const hook = useState;\n';

	it.each(["src", "test"])("accepts react in %s/react", (folder) => {
		const result = lintProbe(join(paramsDir, folder, "react"), usesReact);
		expect(result.status, result.stdout + result.stderr).toBe(0);
	});

	it.each([
		["next", 'import { headers } from "next/headers";\nexport const read = headers;\n'],
		[
			"another plugin",
			'import { mathPlugin } from "@playmd/plugin-math";\nexport const make = mathPlugin;\n',
		],
		["node:fs", 'import { readFileSync } from "node:fs";\nexport const read = readFileSync;\n'],
	])("rejects %s in src/react", (_name, source) => {
		const result = lintProbe(reactSource, source);
		expect(result.status).not.toBe(0);
		expect(result.stdout + result.stderr).toContain("noRestrictedImports");
	});
});
