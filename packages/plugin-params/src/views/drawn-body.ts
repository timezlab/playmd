import { type ResolvedBody, resolveBody } from "../document/resolve-body.js";
import { isArrayValue } from "../expression/values.js";
import {
	CHARACTER_STEPS,
	ITEM_STEPS,
	limitText,
	MAX_DOCUMENT_STEPS,
	PICTURE_STEPS,
} from "../limits.js";
import type { BlockView } from "./block-view.js";

const tooMuchReason = `the pictures and formulas of this document need more than ${limitText(MAX_DOCUMENT_STEPS)} steps; this one no longer fits`;

/**
 * The body of a drawn kind of another plugin (`chart`): plain JSON with its formulas replaced. The
 * kind's own `bind` then checks it, and its engine draws it.
 */
export const drawnBodyView: BlockView<ResolvedBody> = {
	evaluate(spec, run) {
		const body = resolveBody(spec, (formula) => {
			const result = run.evaluate(formula);
			if (!result.ok) return result;
			const { value } = result;
			return { ok: true, value: isArrayValue(value) ? value.items : value };
		});
		// Before anything makes a text of the body: two formulas can name one long cell.
		if (!body.ok || run.spendShown(PICTURE_STEPS + stepsOf(body.value))) return body;
		return { ok: false, reason: tooMuchReason };
	},
	show(state, baseline, compare) {
		if (!state.ok) return { state: "error", reason: state.reason };
		const differs =
			baseline?.ok === true && JSON.stringify(baseline.value) !== JSON.stringify(state.value);
		return {
			state: "body",
			body: { value: state.value, compare, ...(differs ? { baseline: baseline.value } : {}) },
		};
	},
};

/** What drawing costs for the items of a body, written by hand or made by a formula. */
function stepsOf(value: unknown): number {
	if (typeof value === "string") return ITEM_STEPS + value.length * CHARACTER_STEPS;
	if (typeof value !== "object" || value === null) return ITEM_STEPS;
	return Object.values(value).reduce((steps: number, item) => steps + stepsOf(item), 0);
}
