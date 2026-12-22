import { describe, expect, it } from "vitest";

// The value exports of @playmd/plugin-mermaid (spec 004, contracts/public-api.md): one plugin
// factory. A new export is a contract change: add it here and to the contract together.

describe("@playmd/plugin-mermaid public api", () => {
	it("exports exactly the plugin factory", async () => {
		expect(Object.keys(await import("../src/index.js")).sort()).toEqual(["mermaidPlugin"]);
	});

	it("gives one `mermaid` kind, drawn where the contract says", async () => {
		const { mermaidPlugin } = await import("../src/index.js");
		const kinds = mermaidPlugin().blockKinds.map((kind) => [
			kind.name,
			kind.match.fence,
			kind.where,
		]);
		expect(kinds).toEqual([["mermaid", ["mermaid"], "browser"]]);
	});
});
