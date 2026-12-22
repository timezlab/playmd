import { readFileSync } from "node:fs";
import { join } from "node:path";
import { toHastSync } from "@playmd/core";
import { describe, expect, it } from "vitest";
import { blocks, dataOf, fenceLine, section } from "../../core/test/block-helpers.js";
import { echartsPlugin } from "../src/index.js";

// Spec 004 FR-010 (research R5): an ECharts body is JSON, nothing in it is evaluated, and an
// option that would make the engine load something is refused before the engine sees it.

const fixture = readFileSync(join(import.meta.dirname, "fixtures", "diagrams.md"), "utf8");
const plugins = [echartsPlugin()];

function states(text: string) {
	return blocks(toHastSync({ children: text, plugins })).map((element) => dataOf(element).block);
}

describe("reading an echarts body", () => {
	it("accepts the valid fixture, and keeps a string formatter as a string", () => {
		const found = states(section(fixture, "valid"));
		expect(found.map((block) => block.state)).toEqual(["ready", "ready", "ready"]);
		const pie = found[2];
		if (pie?.state !== "ready") throw new Error("not ready");
		expect(JSON.stringify(pie.spec)).toContain('"formatter":"{b}: {d}%"');
	});

	it("gives the document line of a JSON error when V8 reports one", () => {
		const text = section(fixture, "broken");
		const [block] = states(text);
		expect(block).toMatchObject({ state: "error", kind: "echarts" });
		if (block?.state !== "error") throw new Error("not an error");
		expect(block.line).toBeGreaterThan(fenceLine(text, "echarts"));
		expect(block.reason).toContain("JSON");
	});

	it.each([
		["series[0].symbol", "image://"],
		["graphic", "graphic"],
		["geo", "geo"],
		["backgroundColor.image", "image"],
		["toolbox.feature.dataView.iconUrl", "iconUrl"],
		["series[0].__proto__", "__proto__"],
	])("refuses %s, naming its path", (path) => {
		const reasons = states(section(fixture, "refused")).map((block) =>
			block.state === "error" ? block.reason : `not an error: ${block.state}`,
		);
		expect(reasons.some((reason) => reason.includes(path))).toBe(true);
	});

	it("refuses every block of the refused section", () => {
		const found = states(section(fixture, "refused"));
		expect(found).toHaveLength(6);
		for (const block of found) expect(block.state).toBe("error");
	});

	it("refuses a body that is JSON but not an object", () => {
		expect(states("```echarts\n[1, 2]\n```\n")[0]).toMatchObject({ state: "error" });
	});

	it("refuses an attribute, naming it", () => {
		const [block] = states(section(fixture, "attributes"));
		expect(block).toMatchObject({ state: "error" });
		expect(block?.state === "error" && block.reason).toContain("width");
	});

	it("treats a function written as a string as text", () => {
		const [block] = states(section(fixture, "hostile"));
		expect(block?.state).toBe("ready");
		expect(JSON.stringify(block?.state === "ready" && block.spec)).toContain(
			"function () { alert(4) }",
		);
	});
});
