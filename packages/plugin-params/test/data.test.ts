import { describe, expect, it } from "vitest";
import { parseDataSet } from "../src/declarations/data-set.js";
import { MAX_ARRAY_LENGTH, MAX_DATA_CELLS } from "../src/limits.js";
import { afterControls, bound, failed, fence, html } from "./render.js";

// `data` blocks (data-model.md "DataSet", FR-018, research R11).

const input = (source: string, attributes: Record<string, string | true> = { name: "d" }) => ({
	source,
	attributes,
	display: "block" as const,
	line: 1,
});

/** The columns of a right body, as an object to read easily. */
function columns(source: string, attributes?: Record<string, string | true>) {
	const parsed = parseDataSet(input(source, attributes));
	if (!parsed.ok) throw new Error(parsed.reason);
	return Object.fromEntries(parsed.spec.columns.map(({ name, cells }) => [name, cells]));
}

describe("CSV", () => {
	it.each([
		[
			"types",
			"a,b,c,d\n1,x,true,\n-2.5e3,y z,false,0",
			{ a: [1, -2500], b: ["x", "y z"], c: [true, false], d: [null, 0] },
		],
		[
			"quotes, commas and line breaks",
			'a,"b, c"\n"x ""y""\nz","1,5"',
			{ a: ['x "y"\nz'], "b, c": ["1,5"] },
		],
		["a quoted number as text", 'a\n"5"\n""', { a: ["5", ""] }],
		[
			"what only looks like a number as text",
			"a\n007\n1.\n0x10\n1e999\nNaN\n+1",
			{ a: ["007", "1.", "0x10", "1e999", "NaN", "+1"] },
		],
		["spaces around cells", 'a , b\n 1 , "x" \n2,\ty z', { a: [1, 2], b: ["x", "y z"] }],
		["a quote inside a cell", 'a\n5" pipe', { a: ['5" pipe'] }],
		["Windows and trailing line breaks", "a,b\r\n1,2\r\n\r\n", { a: [1], b: [2] }],
		["a header alone", "a,b", { a: [], b: [] }],
		[
			"names of properties of every object",
			"__proto__,constructor\n1,2",
			{ ["__proto__"]: [1], constructor: [2] },
		],
	])("reads %s", (_name, source, expected) => {
		expect(columns(source)).toEqual(expected);
	});

	it.each([
		["", "the data has no header row", undefined],
		["a,b\n1,2\n3", "row 2 has 1 cell, not 2", 3],
		["a,b\n1,2,3", "row 1 has 3 cells, not 2", 2],
		['a,b\n1,"2\n3', "a quoted cell is never closed", 2],
		['a,b\n"1"2,3', "unexpected text after a quoted cell", 2],
		["a,b,a\n1,2,3", 'column "a" appears twice', 1],
		["a,\n1,2", "column 2 has no name", 1],
		[`${"a".repeat(65)}\n1`, "the name of column 1 is longer than 64 characters", 1],
	])("refuses %j", (source, reason, line) => {
		expect(parseDataSet(input(source))).toEqual({ ok: false, reason, line });
	});
});

describe("JSON", () => {
	it("is what a body that starts with [ holds", () => {
		expect(columns(' [{"a":1,"b":"x"},{"b":null,"c":true}]')).toEqual({
			a: [1, null],
			b: ["x", null],
			c: [null, true],
		});
		expect(columns("[]")).toEqual({});
	});

	it("is read as the format says", () => {
		expect(columns("[a\n1", { name: "d", format: "csv" })).toEqual({ "[a": [1] });
		expect(parseDataSet(input("a\n1", { name: "d", format: "json" }))).toMatchObject({
			ok: false,
			reason: expect.stringContaining("the body is not JSON"),
		});
	});

	it.each([
		['{"a":1}', "JSON data must be an array of objects", { format: "json" }],
		["[1]", "row 1 is not an object", {}],
		['[{"a":1},{"a":[2]}]', 'row 2, "a": a cell must be a number, text, true, false or null', {}],
		['[{"a":1e999}]', 'row 1, "a": a cell must be a number, text, true, false or null', {}],
	])("refuses %s", (source, reason, attributes) => {
		expect(parseDataSet(input(source, { name: "d", ...attributes }))).toEqual({
			ok: false,
			reason,
		});
	});
});

describe("the size of a data block", () => {
	// A row of JSON names its own columns, so a short text can ask for rows times names cells.
	const sparse = (rows: number) =>
		JSON.stringify(Array.from({ length: rows }, (_, row) => ({ [`c${row}`]: 1 })));

	it("is bounded in cells, not only in characters", () => {
		expect(MAX_DATA_CELLS).toBe(100_000);
		expect(columns(sparse(316)).c315).toHaveLength(316);
		expect(parseDataSet(input(sparse(317)))).toEqual({
			ok: false,
			reason: "a data block can hold at most 100,000 cells",
		});
	});
});

describe("the attributes of a data block", () => {
	it.each([
		[{}, "a data block needs a name: {name=sales}"],
		[{ name: true as const }, "a data block needs a name: {name=sales}"],
		[{ name: "" }, "a data block needs a name: {name=sales}"],
		[{ name: "my data" }, '"my data" is not a name'],
		[{ name: "sum" }, '"sum" is a function of the language: choose another name'],
		[{ name: "d", format: "xml" }, 'format must be "csv" or "json", not "xml"'],
		[{ name: "d", bind: "live" }, 'data takes no attribute "bind"'],
	])("refuses %j", (attributes, reason) => {
		expect(parseDataSet(input("a\n1", attributes))).toMatchObject({
			ok: false,
			reason: expect.stringContaining(reason),
		});
	});
});

describe("data in a document", () => {
	const sales = fence("data {name=sales}", 'year,revenue\n2024,10\n2025,"n/a"\n2025,30');

	it("shows nothing", () => {
		expect(html(sales)).toBe("<playmd-block></playmd-block>");
	});

	it("answers formulas, before and after its block", () => {
		expect(
			afterControls(`{{ sum(col(d, "a")) }} {{ len(d) }}\n\n${fence("data {name=d}", "a\n1\n2")}`),
		).toContain(`<p>${bound("3")} ${bound("2")}</p>`);
	});

	it.each([
		['sum(col(sales, "revenue"))', 'column "revenue", row 2 is "n/a", not a number'],
		[
			'sum(where(col(sales, "revenue"), col(sales, "year") == 2025))',
			'column "revenue", row 2 is "n/a", not a number',
		],
		['sum(col(sales, "profit"))', 'data block "sales" has no column "profit"'],
		["sales", '"sales" is a data block; use col(sales, "column") or len(sales)'],
	])("names the place that is wrong: %s", (formula, reason) => {
		expect(afterControls(`${sales}{{ ${formula} }}`)).toContain(failed(reason));
	});

	it("shares one name space with parameters", () => {
		const twice = fence("data {name=a}", "a\n1");
		expect(afterControls(twice)).toContain(
			'"a" is declared twice; the first is in the block on line 1',
		);
		expect(html(`${sales}${sales}`)).toContain(
			'<strong>data</strong> line 8: "sales" is declared twice; the first is in the block on line 1',
		);
	});

	it("shows an error box when it is wrong, and its name is then unknown", () => {
		const page = afterControls(`${fence("data {name=d}", "a,b\n1")}{{ len(d) }}`);
		expect(page).toMatch(/<strong>data<\/strong> line \d+: row 1 has 1 cell, not 2/);
		expect(page).toContain(failed('unknown name "d"'));
	});

	it("may hold more rows than an array may hold items; only its use fails", () => {
		const rows = Array.from({ length: MAX_ARRAY_LENGTH + 1 }, (_, row) => row % 10);
		const text = `${fence("data {name=d}", `a\n${rows.join("\n")}`)}{{ len(d) }} {{ sum(col(d, "a")) }}`;
		expect(afterControls(text)).toContain(
			`${bound("10,001")} <playmd-inline>${failed("an array can hold at most 10,000 items")}</playmd-inline>`,
		);
	});
});
