import { describe, expect, it } from "vitest";

// The value exports of @playmd/plugin-params/react (spec 005, contracts/public-api.md). A new
// export is a contract change: add it here and to the contract together.

describe("@playmd/plugin-params/react public api", () => {
	it("exports the interactive plugin and the URL state", async () => {
		expect(Object.keys(await import("../../src/react/index.js")).sort()).toEqual([
			"ParamsUrlState",
			"paramsPlugin",
		]);
	});

	it("adds only its islands to the plugin of the main entry", async () => {
		const { staticParamsPlugin } = await import("../../src/index.js");
		const { paramsPlugin } = await import("../../src/react/index.js");
		const { islands, ...rest } = paramsPlugin();
		expect(Object.keys(islands).sort()).toEqual(["Block", "Document"]);
		expect(rest).toEqual(staticParamsPlugin());
	});
});
