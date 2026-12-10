import { describe, expect, it } from "vitest";
import {
	defaultDarkTheme,
	defaultLightTheme,
	type EngineTheme,
	scopeOf,
	themeId,
} from "../src/index.js";

// data-model.md EngineTheme and Scope.

describe("themeId", () => {
	it("is equal for equal values in a different key order", () => {
		const reordered: EngineTheme = {
			fonts: { code: defaultLightTheme.fonts.code, body: defaultLightTheme.fonts.body },
			palette: defaultLightTheme.palette,
			ink: defaultLightTheme.ink,
			paper: defaultLightTheme.paper,
			mode: "light",
		};
		expect(themeId(reordered)).toBe(themeId(defaultLightTheme));
	});

	it("changes when one colour changes", () => {
		const changed: EngineTheme = { ...defaultLightTheme, ink: "#000001" };
		expect(themeId(changed)).not.toBe(themeId(defaultLightTheme));
		expect(themeId(defaultDarkTheme)).not.toBe(themeId(defaultLightTheme));
	});

	it("ships frozen defaults", () => {
		expect(Object.isFrozen(defaultLightTheme)).toBe(true);
		expect(Object.isFrozen(defaultLightTheme.palette.red)).toBe(true);
	});
});

describe("scopeOf", () => {
	const input = { source: "a -> b", themeId: themeId(defaultLightTheme), position: 10 };

	it("is short, lowercase and starts with pm-", () => {
		const scope = scopeOf(input);
		expect(scope).toMatch(/^pm-[0-9a-z]+$/);
		expect(scope.length).toBeLessThanOrEqual(14);
	});

	it("is stable, and differs by position, source and theme (FR-015)", () => {
		expect(scopeOf(input)).toBe(scopeOf({ ...input }));
		expect(scopeOf({ ...input, position: 11 })).not.toBe(scopeOf(input));
		expect(scopeOf({ ...input, source: "a -> c" })).not.toBe(scopeOf(input));
		expect(scopeOf({ ...input, themeId: themeId(defaultDarkTheme) })).not.toBe(scopeOf(input));
	});
});
