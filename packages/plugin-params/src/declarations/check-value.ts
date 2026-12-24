// The one check for a parameter's value (data-model.md "ParameterValue"; FR-003). Apart from
// parameter.ts so that a browser that only moves sliders does not load the schemas.
import type { Parameter, ParameterValue, RangeParameter } from "./parameter.js";

/** Letters, digits, underscore, space, dot and hyphen: safe in the source of a code cell (S5). */
export const textPattern = /^[\w .-]{0,64}$/;
/** How far from a step a value may be, as a part of one step: binary cannot hold 0.1. */
const stepTolerance = 1e-9;
/** The error division adds, as a part of the number of steps. */
const relativeTolerance = 2 ** -50;

/**
 * Whether `value` may be the value of `parameter`. The only check there is: the default, a
 * control and the URL all go through it.
 */
export function checkValue(parameter: Parameter, value: unknown): value is ParameterValue {
	switch (parameter.type) {
		case "range":
			return typeof value === "number" && isWithin(parameter, value) && isOnStep(parameter, value);
		case "number":
			return typeof value === "number" && isWithin(parameter, value);
		case "select":
			return parameter.options.some((option) => option === value);
		case "toggle":
			return typeof value === "boolean";
		case "text":
			return typeof value === "string" && textPattern.test(value);
		default: {
			const never: never = parameter;
			throw new Error(`unknown parameter ${String(never)}`);
		}
	}
}

export interface Bounds {
	readonly min?: number | undefined;
	readonly max?: number | undefined;
}

export function isWithin(bounds: Bounds, value: number): boolean {
	return (
		Number.isFinite(value) &&
		value >= (bounds.min ?? Number.NEGATIVE_INFINITY) &&
		value <= (bounds.max ?? Number.POSITIVE_INFINITY)
	);
}

function isOnStep(parameter: RangeParameter, value: number): boolean {
	const steps = (value - parameter.min) / parameter.step;
	const tolerance = Math.max(stepTolerance, Math.abs(steps) * relativeTolerance);
	return Math.abs(steps - Math.round(steps)) <= tolerance;
}
