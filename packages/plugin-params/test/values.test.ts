import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type BlockKind, type BoundBody, type Plugin, toHastSync } from "@playmd/core";
import type { ElementContent } from "hast";
import { describe, expect, it } from "vitest";
import { BoundDocument, type DocumentJson } from "../src/document/bound-document.js";
import { staticParamsPlugin } from "../src/index.js";
import { formatDifference, formatNumber } from "../src/views/format-number.js";
import { fixture } from "./render.js";

// SC-008: every metric, cell and chart point of params.md at three settings, against values that
// compute-values.mjs computed without this package.

interface Expected {
	readonly setting: Readonly<Record<string, number>>;
	readonly energy: number;
	readonly doubled: number;
	readonly curve: readonly number[];
	readonly loan: readonly {
		readonly year: number;
		readonly owed: number;
		readonly interest: number;
	}[];
	readonly revenue: number;
}

const expected: Record<string, Expected> = JSON.parse(
	readFileSync(join(import.meta.dirname, "fixtures", "params-values.json"), "utf8"),
);

/** Stands for the `chart` of plugin-echarts, which has its own tests: it keeps the option. */
const chart: BlockKind = {
	name: "chart",
	match: { fence: ["chart"] },
	parse: (input) => ({ ok: true, spec: JSON.parse(input.source) }),
	bind: ({ value }) => ({ ok: true, spec: value }),
	draw: () => Promise.reject(new Error("not drawn here")),
};
const plugins: Plugin[] = [staticParamsPlugin(), { name: "chart", blockKinds: [chart] }];

const tree = toHastSync({ plugins, children: fixture("params.md") });
const document = new BoundDocument(tree.data?.playmdDocument as DocumentJson);

const textOf = (node: ElementContent): string => {
	if (node.type === "text") return node.value;
	return node.type === "element" ? node.children.map(textOf).join("") : "";
};

function texts(node: ElementContent, tagName: string): string[] {
	if (node.type !== "element") return [];
	if (node.tagName === tagName) return [textOf(node)];
	return node.children.flatMap((child) => texts(child, tagName));
}

describe.each(Object.keys(expected))("the fixture, %s", (name) => {
	const values = expected[name];
	const defaults = expected.defaults;
	if (!values || !defaults) throw new Error("no values");
	const setting = new Map(Object.entries(values.setting));
	const pass = document.next(document.open(), setting, setting);
	const contents = document.blocks.map((block) => ({
		kind: block.kind,
		content: document.contentOf(block.id, pass),
	}));
	const [energy, doubled, curve, loan, revenue, sales] = contents;
	const children = (entry: (typeof contents)[number] | undefined): ElementContent[] => {
		if (entry?.content?.state !== "content") throw new Error(`no content: ${entry?.kind}`);
		return entry.content.children;
	};
	const ghost = (value: number, before: number) =>
		formatNumber(value, false) === formatNumber(before, false)
			? ""
			: ` ${formatNumber(before, false)} ${formatDifference(value - before)}`;

	it("has the blocks of the document", () => {
		expect(contents.map(({ kind }) => kind)).toEqual([
			"metric",
			"binding",
			"chart",
			"table",
			"metric",
			"table",
		]);
	});

	it("shows the metrics and the sentence", () => {
		expect(children(energy).map(textOf).join("")).toBe(
			`Kinetic energy ${formatNumber(values.energy, false)} kJ${ghost(values.energy, defaults.energy)}`,
		);
		expect(children(doubled).map(textOf).join("")).toBe(formatNumber(values.doubled, true));
		expect(children(revenue).map(textOf).join("")).toBe(
			`Revenue in ${values.setting.year} ${formatNumber(values.revenue, false)}${ghost(values.revenue, defaults.revenue)}`,
		);
	});

	it("gives the chart its 50 points, and the default ones beside them", () => {
		if (curve?.content?.state !== "body") throw new Error("no body");
		const { value, baseline, compare }: BoundBody = curve.content.body;
		const points = (option: unknown) =>
			(option as { series: { data: number[] }[] } | undefined)?.series[0]?.data;
		const close = (list: readonly number[]) => list.map((point) => expect.closeTo(point, 9));
		expect(points(value)).toEqual(close(values.curve));
		expect(compare).toBe(true);
		expect(points(baseline)).toEqual(name === "defaults" ? undefined : close(defaults.curve));
	});

	it("shows the loan row by row", () => {
		const [node] = children(loan);
		if (!node) throw new Error("no table");
		const cells = values.loan.flatMap((row, index) => {
			const before = defaults.loan[index];
			const cell = (now: string, then: string | undefined) =>
				then === undefined || then === now ? now : `${now} ${then}`;
			const owed = (value: number) => String(Number(value.toFixed(2)) + 0);
			return [
				String(row.year),
				cell(owed(row.owed), before && owed(before.owed)),
				cell(formatNumber(row.interest, false), before && formatNumber(before.interest, false)),
			];
		});
		expect(texts(node, "td")).toEqual(cells);
	});

	it("shows the data block as written", () => {
		const [node] = children(sales);
		if (!node) throw new Error("no table");
		expect(texts(node, "th")).toEqual(["year", "region", "revenue"]);
		expect(texts(node, "td").slice(-3)).toEqual(["2025", "South, and islands", "95"]);
	});
});
