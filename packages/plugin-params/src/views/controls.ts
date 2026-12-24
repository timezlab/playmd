// The controls of a `params` block (contracts/public-api.md, "Markup"). A static
// page shows this hast; react/controls.tsx is the same markup with a reader behind it.
import type { Element } from "hast";
import type { Parameter, ParameterValue } from "../declarations/parameter.js";
import { classed, element } from "./elements.js";
import { formatNumber } from "./format-number.js";

/** Characters a `text` control takes: the bound of its value check. */
export const maxTextLength = 64;

/**
 * A control belongs to no form. Without this, a document shown inside a form of the page would add
 * its own fields to what that form sends, under names the document chose.
 */
export const noForm = { form: "" } as const;

/** The value with its unit, as the reader reads and hears it. */
export function parameterText(parameter: Parameter, value: ParameterValue): string {
	const text = typeof value === "number" ? formatNumber(value, true) : String(value);
	return "unit" in parameter && parameter.unit ? `${text} ${parameter.unit}` : text;
}

/** The name with its unit, then a space before the control. */
export function labelText(parameter: Parameter): string {
	const unit = "unit" in parameter && parameter.unit ? ` (${parameter.unit})` : "";
	return `${parameter.name}${unit} `;
}

/** One control per parameter. `isDisabled`: there is no script to answer the reader. */
export function controls(
	parameters: readonly Parameter[],
	values: ReadonlyMap<string, ParameterValue>,
	isDisabled: boolean,
): Element {
	return element(
		"div",
		{ className: ["playmd-params"], role: "group" },
		...parameters.map((parameter) =>
			control(parameter, values.get(parameter.name) ?? parameter.default, isDisabled),
		),
	);
}

function control(parameter: Parameter, value: ParameterValue, isDisabled: boolean): Element {
	const shown = parameterText(parameter, value);
	return classed(
		"div",
		"playmd-param",
		element("label", {}, labelText(parameter), field(parameter, value, shown, isDisabled)),
		// The control already says its value; without aria-hidden it would be read twice.
		element("span", { className: ["playmd-param-value"], ariaHidden: "true" }, shown),
	);
}

function field(
	parameter: Parameter,
	value: ParameterValue,
	shown: string,
	isDisabled: boolean,
): Element {
	const { name } = parameter;
	const own = { ...noForm, ...(isDisabled ? { disabled: true } : {}) };
	switch (parameter.type) {
		case "range": {
			const step = String(parameter.step);
			const [min, max] = [String(parameter.min), String(parameter.max)];
			// Without aria-valuetext a slider is announced as a bare number.
			const properties = { type: "range", name, min, max, step, value: String(value) };
			return element("input", { ...properties, ariaValueText: shown, ...own });
		}
		case "number": {
			const { min, max } = parameter;
			const bounds = {
				...(min === undefined ? {} : { min: String(min) }),
				...(max === undefined ? {} : { max: String(max) }),
			};
			const properties = { type: "number", name, ...bounds, step: "any", value: String(value) };
			return element("input", { ...properties, ...own });
		}
		case "select":
			return element(
				"select",
				{ name, ...own },
				...parameter.options.map((option) =>
					element(
						"option",
						{ value: String(option), ...(option === value ? { selected: true } : {}) },
						String(option),
					),
				),
			);
		case "toggle":
			return element("input", { type: "checkbox", name, checked: value === true, ...own });
		case "text": {
			const properties = { type: "text", name, maxLength: maxTextLength, value: String(value) };
			return element("input", { ...properties, ...own });
		}
		default: {
			const never: never = parameter;
			throw new Error(`unknown parameter ${String(never)}`);
		}
	}
}
