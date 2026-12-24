import type { BoundContent } from "@playmd/core";
import type { DataTable, Value } from "../expression/values.js";

/** What a view may ask while a pass evaluates its block. Every answer is paid from the budget. */
export interface EvaluationRun {
	/** The value of a formula, or why it has none. */
	evaluate(
		formula: string,
	):
		| { readonly ok: true; readonly value: Value; readonly isRounded: boolean }
		| { readonly ok: false; readonly reason: string };
	table(name: string): DataTable | undefined;
	/** Pays for what the page will show; false when the document's budget is spent. */
	spendShown(steps: number): boolean;
}

/**
 * One kind of bound block. `evaluate` is what a change repeats; `show` makes the content from
 * the live and the default result, and does no work a budget should know of.
 */
export interface BlockView<State = unknown> {
	evaluate(spec: unknown, run: EvaluationRun): State;
	/** `baseline` is the state at the defaults, given only for `compare=baseline` after a change. */
	show(state: State, baseline: State | undefined, compare: boolean): BoundContent;
}
