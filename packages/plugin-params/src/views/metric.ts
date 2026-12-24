import type { MetricBody } from "../declarations/body.js";
import type { BlockView } from "./block-view.js";
import { classed, errorElement } from "./elements.js";
import { comparison, type ShownValue, showField, valueElement } from "./shown-value.js";

interface MetricState {
	readonly label: ShownValue;
	readonly value: ShownValue;
	readonly unit?: ShownValue | undefined;
}

export const metricView: BlockView<MetricState> = {
	evaluate(spec, run) {
		const body = spec as MetricBody;
		return {
			label: showField(body.label, run),
			value: showField(body.value, run),
			...(body.unit === undefined ? {} : { unit: showField(body.unit, run) }),
		};
	},
	show(state, baseline) {
		const { ghost, difference } = comparison(state.value, baseline?.value);
		const text = (className: string, shown: ShownValue) =>
			shown.ok ? classed("span", className, shown.text) : errorElement(shown.reason);
		const parts = [
			text("playmd-metric-label", state.label),
			valueElement("strong", state.value),
			...(state.unit ? [text("playmd-unit", state.unit)] : []),
			...(ghost ? [ghost] : []),
			...(difference ? [difference] : []),
		];
		// Spaces between the parts: with no stylesheet, and for a screen reader, they are words.
		const children = parts.flatMap((part, index) => (index === 0 ? [part] : [" ", part]));
		return { state: "content", children: [classed("div", "playmd-metric", ...children)] };
	},
};
