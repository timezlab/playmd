import { describe, expect, it } from "vitest";

// The value exports of @playmd/plugin-d2 (spec 004, contracts/public-api.md): one plugin
// factory. A new export is a contract change: add it here and to the contract together.

describe("@playmd/plugin-d2 public api", () => {
	it("exports exactly the plugin factory", async () => {
		expect(Object.keys(await import("../src/index.js")).sort()).toEqual(["d2Plugin"]);
	});

	it("gives one `d2` kind, drawn where the contract says", async () => {
		const { d2Plugin } = await import("../src/index.js");
		const kinds = d2Plugin().blockKinds.map((kind) => [kind.name, kind.match.fence, kind.where]);
		expect(kinds).toEqual([["d2", ["d2"], "both"]]);
	});
});
