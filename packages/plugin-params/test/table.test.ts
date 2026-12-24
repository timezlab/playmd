import type { ElementContent } from "hast";
import { toHtml } from "hast-util-to-html";
import { describe, expect, it } from "vitest";
import { BoundDocument } from "../src/document/bound-document.js";
import { MAX_TABLE_CELLS } from "../src/limits.js";
import { afterControls, failed, fence, html } from "./render.js";

// `table` blocks (data-model.md "Block bodies", FR-019, FR-024).

const table = (head: readonly string[], rows: readonly (readonly string[])[]) => {
	const row = (cells: readonly string[], tag: string) =>
		`<tr>${cells.map((cell) => (cell.startsWith("<t") ? cell : `<${tag}>${cell}</${tag}>`)).join("")}</tr>`;
	return `<table class="playmd-table"><thead><tr>${head.map((name) => `<th scope="col">${name}</th>`).join("")}</tr></thead><tbody>${rows.map((cells) => row(cells, "td")).join("")}</tbody></table>`;
};
const block = (inner: string) => `<playmd-block>${inner}</playmd-block>`;

describe("the three bodies", () => {
	it("shows columns and rows, with formulas in any cell or name", () => {
		const body = {
			columns: ["n", { $: "name" }],
			rows: [
				[1234.5678, { $: "1000 / 6" }],
				["text", true],
				[null, { $: "round(1000 / 6, 2)" }],
			],
		};
		expect(afterControls(fence("table", body))).toBe(
			block(
				table(
					["n", "x-y"],
					[
						["1234.5678", "166.7"],
						["text", "true"],
						["", "166.67"],
					],
				),
			),
		);
	});

	it("shows columns that formulas make", () => {
		const body = {
			columns: [
				{ label: "i", values: { $: "range(3)" } },
				{ label: { $: '"i / a"' }, values: { $: "range(3) / a" } },
				{ label: "own", values: [1.23456, { $: "a" }, "z"] },
			],
		};
		expect(afterControls(fence("table", body))).toBe(
			block(
				table(
					["i", "i / a", "own"],
					[
						["0", "0", "1.23456"],
						["1", "0.5", "2"],
						["2", "1", "z"],
					],
				),
			),
		);
	});

	it("shows a data block whole, each number with all its digits", () => {
		const text = `${fence("table", { data: "d" })}${fence("data {name=d}", 'a,b\n1.23456789,"<b>x</b>"\n,true')}`;
		expect(html(text)).toContain(
			table(
				["a", "b"],
				[
					["1.23456789", "&#x3C;b>x&#x3C;/b>"],
					["", "true"],
				],
			),
		);
	});
});

describe("what is wrong", () => {
	it("fails one cell alone", () => {
		const body = { columns: ["a", "b"], rows: [[{ $: "nope" }, { $: "a" }]] };
		expect(afterControls(fence("table", body))).toBe(
			block(table(["a", "b"], [[failed('unknown name "nope"'), "2"]])),
		);
	});

	it("fails one column alone, in one cell over its rows", () => {
		const body = {
			columns: [
				{ label: "a", values: { $: "range(2) / 0" } },
				{ label: "b", values: { $: "range(2)" } },
				{ label: "c", values: { $: "a" } },
			],
		};
		const wide = (reason: string) => `<td rowspan="2">${failed(reason)}</td>`;
		expect(afterControls(fence("table", body))).toBe(
			block(
				table(
					["a", "b", "c"],
					[
						[
							wide("the result is not a finite number"),
							"0",
							wide('"values" needs an array, got a number'),
						],
						["1"],
					],
				),
			),
		);
	});

	it("still shows the reasons when every column failed", () => {
		const body = { columns: [{ label: "a", values: { $: "nope" } }] };
		expect(afterControls(fence("table", body))).toContain(failed('unknown name "nope"'));
	});

	it.each([
		["[]", "the body must be a JSON object"],
		[{}, 'a table needs "columns" with "rows", "columns" with "values", or "data"'],
		[{ columns: ["a"] }, 'a table needs "columns" with "rows", "columns" with "values", or "data"'],
		[{ columns: [], rows: [] }, '"columns" must be a list of at least one name'],
		[{ columns: ["a", 5], rows: [] }, '"columns.1" must be text or a formula'],
		[{ columns: ["a", "b"], rows: [[1, 2], [1]] }, "row 2 has 1 cell, not 2"],
		[
			{ columns: ["a"], rows: [[[1]]] },
			'"rows.0.0" must be a number, text, true, false, null or a formula',
		],
		[{ columns: ["a"], rows: [1] }, '"rows.0" must be a list of cells'],
		[{ columns: [{ label: "a" }] }, '"columns.0.values" is missing'],
		[{ columns: [{ label: "a", values: 5 }] }, '"columns.0.values" must be a list or a formula'],
		[{ data: 5 }, '"data" must be the name of a data block'],
		[{ data: { $: "name" } }, '"data" must be the name of a data block'],
		[{ data: "d", rows: [] }, 'a table has no field "rows" beside "data"'],
		[{ data: "nope" }, 'unknown data block "nope"'],
		[{ columns: ["a"], rows: [], color: 1 }, 'a table has no field "color"'],
		[
			{
				columns: [
					{ label: "a", values: [1, 2] },
					{ label: "b", values: { $: "range(3)" } },
				],
			},
			'the columns have different lengths: "a" has 2 values, "b" has 3',
		],
		[{ columns: ["a"], rows: [[{ $: "1", b: 2 }]] }, "rows[0][0]: a formula is"],
	])("refuses %j", (body, reason) => {
		const page = afterControls(fence("table", body));
		expect(page).toContain('class="playmd-error"');
		expect(page).toContain(reason);
	});

	it("refuses more cells than a page can draw at once, however they are made", () => {
		const half = MAX_TABLE_CELLS / 2 + 1;
		const reason = "a table can show at most 4,000 cells; this one has 4,002";
		const made = {
			columns: ["a", "b"].map((label) => ({ label, values: { $: `range(${half})` } })),
		};
		expect(afterControls(fence("table", made))).toContain(reason);
		const rows = Array.from({ length: half }, () => [1, 2]);
		expect(afterControls(fence("table", { columns: ["a", "b"], rows }))).toContain(reason);
		const data = fence("data {name=d}", `a,b\n${"1,2\n".repeat(half)}`);
		expect(afterControls(`${data}${fence("table", { data: "d" })}`)).toContain(reason);
	});

	it.each([
		["{bind=never}", 'bind must be "live" or "commit", not "never"'],
		["{sort=a}", 'table takes no attribute "sort"'],
	])("refuses the attributes %s", (list, reason) => {
		expect(afterControls(fence(`table ${list}`, { columns: ["a"], rows: [] }))).toContain(reason);
	});
});

describe("the ghost of a cell", () => {
	function show(spec: unknown, x: number, compare = true): string {
		const document = new BoundDocument({
			parameters: [{ name: "x", type: "number", default: 2 }],
			data: [],
			blocks: [{ id: 0, kind: "table", spec, live: true, compare }],
		});
		const values = new Map([["x", x]]);
		const content = document.contentOf(0, document.next(document.open(), values, values));
		if (content?.state !== "content") throw new Error("no content");
		return toHtml(content.children as ElementContent[]);
	}
	const changed = (value: string, before: string) =>
		`<span class="playmd-value">${value}</span> <del class="playmd-baseline">${before}</del>`;
	const rows = {
		columns: ["a", "b", "c"],
		rows: [[1, { $: "x" }, { $: 'x > 2 ? "up" : "same"' }]],
	};
	const grown = { columns: [{ label: "n", values: { $: "range(x) + x" } }] };

	it("stands in each changed cell only", () => {
		expect(show(rows, 3)).toBe(
			table(["a", "b", "c"], [["1", changed("3", "2"), changed("up", "same")]]),
		);
		expect(show(rows, 3, false)).toBe(table(["a", "b", "c"], [["1", "3", "up"]]));
		expect(show(rows, 2)).toBe(table(["a", "b", "c"], [["1", "2", "same"]]));
	});

	it("is left out for a row the defaults do not have", () => {
		expect(show(grown, 3)).toBe(table(["n"], [[changed("3", "2")], [changed("4", "3")], ["5"]]));
		expect(show(grown, 1)).toBe(table(["n"], [[changed("1", "2")]]));
	});
});
