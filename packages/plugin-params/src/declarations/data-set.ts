// The body of a `data` block: CSV or JSON to named columns (data-model.md "DataSet"; FR-018).
import type { BlockInput, ParseResult } from "@playmd/core";
import { attributeProblem, valueProblem } from "../document/block-attributes.js";
import type { Cell } from "../expression/values.js";
import { limitText, MAX_DATA_CELLS } from "../limits.js";
import { isJsonObject, readJson } from "./json-body.js";
import { nameProblem } from "./names.js";
import { type CsvCell, parseCsv } from "./parse-csv.js";

export interface DataColumn {
	readonly name: string;
	readonly cells: readonly Cell[];
}

/** A `data` block under its name: plain JSON, for the browser too. */
export interface DataSet {
	readonly name: string;
	/** Every column has as many cells as the others. */
	readonly columns: readonly DataColumn[];
}

const maxColumnName = 64;
/** A number as JSON writes it: `007` and `1.` are codes and typing errors, not numbers. */
const numberPattern = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;

type Columns =
	| { readonly ok: true; readonly columns: readonly DataColumn[] }
	| { readonly ok: false; readonly reason: string; readonly line?: number | undefined };

export function parseDataSet(
	input: Pick<BlockInput, "source" | "attributes" | "malformed">,
): ParseResult<DataSet> {
	const { attributes, source } = input;
	const { name, format } = attributes;
	const problem =
		attributeProblem("data", input, ["name", "format"]) ??
		(typeof name === "string" && name !== ""
			? nameProblem(name)
			: "a data block needs a name: {name=sales}") ??
		valueProblem(attributes, "format", ["csv", "json"]);
	if (problem !== undefined) return { ok: false, reason: problem };
	const isJson = format === undefined ? source.trimStart().startsWith("[") : format === "json";
	const parsed = isJson ? columnsOfJson(source) : columnsOfCsv(source);
	return parsed.ok ? { ok: true, spec: { name: String(name), columns: parsed.columns } } : parsed;
}

function columnsOfCsv(source: string): Columns {
	const csv = parseCsv(source);
	if (!csv.ok) return csv;
	const [header, ...rows] = csv.rows;
	if (!header) return { ok: false, reason: "the data has no header row" };
	const names = header.cells.map((cell) => cell.text);
	const problem = columnNamesProblem(names);
	if (problem) return { ok: false, reason: problem, line: header.line };
	for (const [index, { cells, line }] of rows.entries()) {
		if (cells.length !== names.length) {
			const count = `${cells.length} ${cells.length === 1 ? "cell" : "cells"}`;
			return { ok: false, reason: `row ${index + 1} has ${count}, not ${names.length}`, line };
		}
	}
	const columns = names.map((name, column) => ({
		name,
		cells: rows.map(({ cells }) => readCell(cells[column])),
	}));
	return { ok: true, columns };
}

function readCell(cell: CsvCell | undefined): Cell {
	if (!cell || cell.isQuoted) return cell?.text ?? null;
	const { text } = cell;
	if (text === "") return null;
	if (text === "true" || text === "false") return text === "true";
	const number = numberPattern.test(text) ? Number(text) : Number.NaN;
	return Number.isFinite(number) ? number : text;
}

function columnsOfJson(source: string): Columns {
	const json = readJson(source);
	if (!json.ok) return json;
	if (!Array.isArray(json.value)) {
		return { ok: false, reason: "JSON data must be an array of objects" };
	}
	const rows: readonly unknown[] = json.value;
	// A Map: `__proto__` is a column name like any other.
	const cells = new Map<string, Cell[]>();
	for (const [index, row] of rows.entries()) {
		if (!isJsonObject(row)) return { ok: false, reason: `row ${index + 1} is not an object` };
		for (const [name, cell] of Object.entries(row)) {
			if (!isCell(cell)) {
				const place = `row ${index + 1}, ${JSON.stringify(name)}`;
				return {
					ok: false,
					reason: `${place}: a cell must be a number, text, true, false or null`,
				};
			}
			let column = cells.get(name);
			if (!column) {
				// Before the column is made: rows times names can be thousands of times the text.
				if ((cells.size + 1) * rows.length > MAX_DATA_CELLS) {
					return {
						ok: false,
						reason: `a data block can hold at most ${limitText(MAX_DATA_CELLS)} cells`,
					};
				}
				// A row that leaves a name out has an empty cell there.
				column = new Array<Cell>(rows.length).fill(null);
				cells.set(name, column);
			}
			column[index] = cell;
		}
	}
	const problem = columnNamesProblem([...cells.keys()]);
	if (problem) return { ok: false, reason: problem };
	return { ok: true, columns: [...cells].map(([name, items]) => ({ name, cells: items })) };
}

function isCell(value: unknown): value is Cell {
	if (value === null || typeof value === "string" || typeof value === "boolean") return true;
	// `JSON.parse` reads 1e999 as Infinity.
	return Number.isFinite(value);
}

function columnNamesProblem(names: readonly string[]): string | undefined {
	const seen = new Set<string>();
	for (const [index, name] of names.entries()) {
		if (name === "") return `column ${index + 1} has no name`;
		if (name.length > maxColumnName) {
			return `the name of column ${index + 1} is longer than ${maxColumnName} characters`;
		}
		if (seen.has(name)) return `column "${name}" appears twice`;
		seen.add(name);
	}
	return undefined;
}
