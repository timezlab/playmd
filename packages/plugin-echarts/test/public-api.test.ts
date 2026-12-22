import { describe, expect, it } from "vitest";

// The value exports of @playmd/plugin-echarts (spec 004, contracts/public-api.md): one plugin
// factory. A new export is a contract change: add it here and to the contract together.

describe("@playmd/plugin-echarts public api", () => {
	it("exports exactly the plugin factory", async () => {
		expect(Object.keys(await import("../src/index.js")).sort()).toEqual(["echartsPlugin"]);
	});

	it("gives one `echarts` kind, drawn where the contract says", async () => {
		const { echartsPlugin } = await import("../src/index.js");
		const kinds = echartsPlugin().blockKinds.map((kind) => [
			kind.name,
			kind.match.fence,
			kind.where,
		]);
		expect(kinds).toEqual([["echarts", ["echarts"], "both"]]);
	});
});
