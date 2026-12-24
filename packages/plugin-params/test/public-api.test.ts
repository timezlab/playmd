import { describe, expect, it } from "vitest";

// The value exports of the main entry of @playmd/plugin-params (spec 005,
// contracts/public-api.md). A new export is a contract change: add it here and to the contract
// together. The ./react entry has its own test in test/react/.

describe("@playmd/plugin-params public api", () => {
	it("exports exactly the plugin without React", async () => {
		expect(Object.keys(await import("../src/index.js")).sort()).toEqual(["staticParamsPlugin"]);
	});

	it("gives the five kinds of the contract, all filled by the plugin's binder", async () => {
		const { staticParamsPlugin } = await import("../src/index.js");
		const { blockKinds, binder } = staticParamsPlugin();
		expect(typeof binder?.bind).toBe("function");
		expect(blockKinds.map((kind) => [kind.name, kind.match, kind.bound])).toEqual([
			["params", { fence: ["params"] }, true],
			["data", { fence: ["data"] }, true],
			["metric", { fence: ["metric"] }, true],
			["table", { fence: ["table"] }, true],
			["binding", { node: ["playmdBinding"] }, true],
		]);
	});
});
