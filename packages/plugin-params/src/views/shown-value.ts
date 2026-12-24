// One value as a reader sees it, and its comparison with the baseline (FR-013, FR-017, FR-024).
import type { Element } from "hast";
import { type FormulaObject, isFormulaObject } from "../document/resolve-body.js";
import { documentStepsReason } from "../expression/evaluate.js";
import { type Cell, isArrayValue, type Value } from "../expression/values.js";
import { limitText, SHOWN_STEPS } from "../limits.js";
import type { EvaluationRun } from "./block-view.js";
import { classed, errorElement } from "./elements.js";
import { formatDifference, formatNumber } from "./format-number.js";

export type ShownValue =
	| { readonly ok: true; readonly text: string; readonly number?: number | undefined }
	| { readonly ok: false; readonly reason: string };

/** `isExact`: its author rounded or wrote the number, so all its digits show. */
export function showCell(cell: Cell, isExact: boolean): ShownValue {
	if (typeof cell === "number") {
		return { ok: true, text: formatNumber(cell, isExact), number: cell };
	}
	return { ok: true, text: cell === null ? "" : String(cell) };
}

export function showValue(value: Value, isExact: boolean): ShownValue {
	if (!isArrayValue(value)) return showCell(value, isExact);
	return {
		ok: false,
		reason: `an array of ${limitText(value.items.length)} values has no single value to show`,
	};
}

/**
 * A field of a body: a formula is evaluated, anything else shows as its author wrote it.
 * `isExact` is false for a number that a formula of a whole column made.
 */
export function evaluateField(
	field: FormulaObject | Cell,
	run: EvaluationRun,
	isExact = true,
): ShownValue {
	if (!isFormulaObject(field)) return showCell(field, isExact);
	const result = run.evaluate(field.$);
	return result.ok ? showValue(result.value, result.isRounded) : result;
}

/** The same for a value that the page shows on its own, which costs more than a cell. */
export function showField(field: FormulaObject | Cell, run: EvaluationRun): ShownValue {
	return run.spendShown(SHOWN_STEPS)
		? evaluateField(field, run)
		: { ok: false, reason: documentStepsReason };
}

/** The value, or the error in its place. */
export function valueElement(tagName: string, shown: ShownValue): Element {
	return shown.ok ? classed(tagName, "playmd-value", shown.text) : errorElement(shown.reason);
}

/** What stands beside a value that differs from the baseline; empty when a reader sees no change. */
export function comparison(
	shown: ShownValue,
	baseline: ShownValue | undefined,
): { readonly ghost?: Element; readonly difference?: Element } {
	if (!shown.ok || !baseline?.ok || shown.text === baseline.text) return {};
	const ghost = classed("del", "playmd-baseline", baseline.text);
	if (shown.number === undefined || baseline.number === undefined) return { ghost };
	const difference = formatDifference(shown.number - baseline.number);
	return { ghost, difference: classed("span", "playmd-difference", difference) };
}
