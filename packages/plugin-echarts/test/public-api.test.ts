import { describe, expect, it } from "vitest";

// The value exports of @playmd/plugin-echarts (specs 004 and 005, contracts/public-api.md): one
// plugin factory. A new export is a contract change: add it here and to the contract together.

describe("@playmd/plugin-echarts public api", () => {
	it("exports exactly the plugin factory", async () => {
		expect(Object.keys(await import("../src/index.js")).sort()).toEqual(["echartsPlugin"]);
	});

	it("gives the kinds of the contract, drawn where it says, `chart` with formulas", async () => {
		const { echartsPlugin } = await import("../src/index.js");
		const kinds = echartsPlugin().blockKinds.map((kind) => [
			kind.name,
			kind.match.fence,
			kind.where,
			typeof kind.bind,
		]);
		expect(kinds).toEqual([
			["echarts", ["echarts"], "both", "undefined"],
			["chart", ["chart"], "both", "function"],
		]);
	});
});
