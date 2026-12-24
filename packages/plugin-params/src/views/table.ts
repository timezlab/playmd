// Tables from cells, from columns of values, or from a data block (FR-019, FR-024).
import type { ElementContent } from "hast";
import type { RowsBody, TableBody, ValuesBody } from "../declarations/body.js";
import { isFormulaObject } from "../document/resolve-body.js";
import { documentStepsReason } from "../expression/evaluate.js";
import { type Cell, describe, isArrayValue } from "../expression/values.js";
import { CELL_STEPS, CHARACTER_STEPS, limitText, MAX_TABLE_CELLS } from "../limits.js";
import type { BlockView, EvaluationRun } from "./block-view.js";
import { element, errorElement } from "./elements.js";
import {
	comparison,
	evaluateField,
	type ShownValue,
	showCell,
	valueElement,
} from "./shown-value.js";

interface Column {
	readonly label: ShownValue;
	/** Its cells, or why the formula that makes all of them failed. */
	readonly cells: readonly ShownValue[] | { readonly reason: string };
}

type TableState =
	| { readonly ok: true; readonly columns: readonly Column[]; readonly rows: number }
	| { readonly ok: false; readonly reason: string };

const failure = (reason: string) => ({ ok: false, reason }) as const;

export const tableView: BlockView<TableState> = {
	evaluate(spec, run) {
		const state = readTable(spec as TableBody, run);
		return !state.ok || run.spendShown(charactersOf(state) * CHARACTER_STEPS)
			? state
			: failure(documentStepsReason);
	},
	show(state, baseline) {
		if (!state.ok) return { state: "error", reason: state.reason };
		const before = baseline?.ok ? baseline.columns : [];
		const head = state.columns.map(({ label }) => element("th", { scope: "col" }, content(label)));
		// A table whose columns all failed still has a row for the reasons.
		const rows = Array.from({ length: Math.max(state.rows, 1) }, (_, row) =>
			element(
				"tr",
				{},
				...state.columns.flatMap(({ cells }, column): ElementContent[] => {
					if ("reason" in cells) {
						if (row > 0) return [];
						const span = state.rows > 1 ? { rowSpan: state.rows } : {};
						return [element("td", span, errorElement(cells.reason))];
					}
					const cell = cells[row];
					const old = before[column]?.cells;
					return cell
						? [element("td", {}, ...cellContent(cell, Array.isArray(old) ? old[row] : undefined))]
						: [];
				}),
			),
		);
		return {
			state: "content",
			children: [
				element(
					"table",
					{ className: ["playmd-table"] },
					element("thead", {}, element("tr", {}, ...head)),
					element("tbody", {}, ...rows),
				),
			],
		};
	},
};

function readTable(body: TableBody, run: EvaluationRun): TableState {
	if ("data" in body) return fromData(body.data, run);
	return "rows" in body ? fromRows(body, run) : fromValues(body, run);
}

function charactersOf({ columns }: { readonly columns: readonly Column[] }): number {
	const shown = columns.flatMap(({ label, cells }) =>
		"reason" in cells ? [label] : [label, ...cells],
	);
	return shown.reduce((sum, value) => sum + (value.ok ? value.text.length : 0), 0);
}

function content(shown: ShownValue): ElementContent | string {
	return shown.ok ? shown.text : errorElement(shown.reason);
}

function cellContent(
	shown: ShownValue,
	before: ShownValue | undefined,
): (ElementContent | string)[] {
	const { ghost } = comparison(shown, before);
	return ghost ? [valueElement("span", shown), " ", ghost] : [content(shown)];
}

/** Why the page will not draw this many cells; pays for them when it will. */
function cellsProblem(count: number, run: EvaluationRun): string | undefined {
	if (count > MAX_TABLE_CELLS) {
		return `a table can show at most ${limitText(MAX_TABLE_CELLS)} cells; this one has ${limitText(count)}`;
	}
	return run.spendShown(count * CELL_STEPS) ? undefined : documentStepsReason;
}

function fromData(name: string, run: EvaluationRun): TableState {
	const table = run.table(name);
	if (!table) return failure(`unknown data block "${name}"`);
	const problem = cellsProblem(table.rows * table.columns.size, run);
	if (problem) return failure(problem);
	const columns = [...table.columns].map(([label, cells]) => ({
		label: showCell(label, true),
		cells: cells.map((cell) => showCell(cell, true)),
	}));
	return { ok: true, columns, rows: table.rows };
}

function fromRows(body: RowsBody, run: EvaluationRun): TableState {
	const { columns: names, rows } = body;
	const wrong = rows.findIndex((row) => row.length !== names.length);
	if (wrong >= 0) {
		const count = rows[wrong]?.length ?? 0;
		return failure(
			`row ${wrong + 1} has ${count} ${count === 1 ? "cell" : "cells"}, not ${names.length}`,
		);
	}
	const problem = cellsProblem(rows.length * names.length, run);
	if (problem) return failure(problem);
	// Row by row, the order a reader finds them in.
	const cells = rows.map((row) => row.map((cell) => evaluateField(cell, run)));
	const columns = names.map((name, column) => ({
		label: evaluateField(name, run),
		cells: cells.flatMap((row) => row[column] ?? []),
	}));
	return { ok: true, columns, rows: rows.length };
}

function fromValues(body: ValuesBody, run: EvaluationRun): TableState {
	const made = body.columns.map(({ label, values }) => ({
		label: evaluateField(label, run),
		values: isFormulaObject(values)
			? evaluateArray(values.$, run)
			: { list: values, isExact: true },
	}));
	const lengths = made.flatMap(({ label, values }) =>
		"list" in values ? [{ label, length: values.list.length }] : [],
	);
	const [first] = lengths;
	const rows = first?.length ?? 0;
	const other = lengths.find(({ length }) => length !== rows);
	if (first && other) {
		const name = ({ label }: { readonly label: ShownValue }) =>
			label.ok ? `"${label.text}"` : "a column";
		return failure(
			`the columns have different lengths: ${name(first)} has ${rows} values, ${name(other)} has ${other.length}`,
		);
	}
	const problem = cellsProblem(rows * lengths.length, run);
	if (problem) return failure(problem);
	const columns = made.map(({ label, values }) => ({
		label,
		cells:
			"list" in values
				? values.list.map((cell) => evaluateField(cell, run, values.isExact))
				: values,
	}));
	return { ok: true, columns, rows };
}

/** The items one formula makes for a whole column. */
function evaluateArray(
	formula: string,
	run: EvaluationRun,
): { readonly list: readonly Cell[]; readonly isExact: boolean } | { readonly reason: string } {
	const result = run.evaluate(formula);
	if (!result.ok) return result;
	if (isArrayValue(result.value)) return { list: result.value.items, isExact: result.isRounded };
	return { reason: `"values" needs an array, got ${describe(result.value)}` };
}
