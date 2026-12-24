import { describe, expect, it } from "vitest";

// The value exports of @playmd/core (specs 001 to 004, contracts/public-api.md). A new export
// is a contract change: add it here and to the contract together.

describe("@playmd/core public api", () => {
	it("exports exactly these values", async () => {
		expect(Object.keys(await import("../src/index.js")).sort()).toEqual([
			"MAX_CONTAINER_DEPTH",
			"canonicalJson",
			"createBrowserHost",
			"createFile",
			"createProcessor",
			"createServerHost",
			"defaultDarkTheme",
			"defaultLightTheme",
			"defaultUrlTransform",
			"drawAndSeal",
			"fallbackElement",
			"filterTree",
			"invalidContent",
			"isSealed",
			"isSyntaxOn",
			"normalizeLineEndings",
			"paletteColors",
			"parseInfoString",
			"remoteImagesUrlTransform",
			"repairBlock",
			"resolveTree",
			"sanitizeSvg",
			"scopeOf",
			"seal",
			"splitBlocks",
			"themeId",
			"toHast",
			"toHastSync",
		]);
	});
});
