import { describe, expect, it } from "vitest";

// The value exports of @playmd/next (spec 004, contracts/public-api.md). A new export is a
// contract change: add it here and to the contract together.

describe("@playmd/next public api", () => {
	it("exports exactly Markdown", async () => {
		expect(Object.keys(await import("../src/index.js")).sort()).toEqual(["Markdown"]);
	});
});
