// ADR 0003: text of a document never becomes code (spec 005, FR-009). Biome's noGlobalEval does
// not cover the Function constructor, so this test reads the source.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const packagesDir = join(import.meta.dirname, "..", "..");
const makesCode = /\beval\s*\(|\bnew\s+Function\b|\bFunction\s*\(/;

function sourceFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return sourceFiles(path);
		return /\.tsx?$/.test(entry.name) ? [path] : [];
	});
}

describe("no code from text", () => {
	it.each(["eval(text)", "new Function(text)", 'Function("return 1")()'])(
		"the pattern catches %s",
		(code) => {
			expect(makesCode.test(code)).toBe(true);
		},
	);

	it("no file under packages/*/src calls eval or the Function constructor", () => {
		const files = readdirSync(packagesDir).flatMap((name) =>
			sourceFiles(join(packagesDir, name, "src")),
		);
		expect(files.length).toBeGreaterThan(50);
		const found = files.filter((path) => makesCode.test(readFileSync(path, "utf8")));
		expect(found).toEqual([]);
	});
});
