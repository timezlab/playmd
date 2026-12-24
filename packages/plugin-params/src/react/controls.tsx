"use client";
// The controls of `views/controls.ts` with a reader behind them. The markup is the same; a test
// compares the two.
import { type ReactElement, useCallback, useState } from "react";
import type { Parameter, ParameterValue } from "../declarations/parameter.js";
import { labelText, maxTextLength, noForm, parameterText } from "../views/controls.js";
import type { ParamsStore } from "./params-store.js";
import { useValue } from "./use-store.js";

type Field = HTMLInputElement | HTMLSelectElement;

export function Controls(props: {
	readonly store: ParamsStore;
	readonly parameters: readonly Parameter[];
}): ReactElement {
	return (
		// biome-ignore lint/a11y/useSemanticElements: the contract's markup; a fieldset brings a border and a legend.
		<div className="playmd-params" role="group">
			{props.parameters.map((parameter) => (
				<Control key={parameter.name} parameter={parameter} store={props.store} />
			))}
		</div>
	);
}

/** Text in a field that the page does not show as it is: "2.50", or "250" out of range. */
interface Draft {
	readonly text: string;
	readonly isValid: boolean;
	/** The parameter's value while this text was typed: a draft ends when another source sets it. */
	readonly value: ParameterValue | undefined;
}

function Control(props: {
	readonly store: ParamsStore;
	readonly parameter: Parameter;
}): ReactElement {
	const { store, parameter } = props;
	const value = useValue(store, parameter);
	const [draft, setDraft] = useState<Draft>();
	const isDraftShown = draft !== undefined && draft.value === value;

	const update = useCallback(
		(field: Field) => {
			const isValid = store.set(parameter.name, readField(parameter, field));
			const text = field.value;
			const value = store.valueOf(parameter.name);
			setDraft(isValid && text === String(value) ? undefined : { text, isValid, value });
			return isValid;
		},
		[store, parameter],
	);
	// React's `onChange` is the browser's `input` event: every move. The browser's own `change`,
	// sent when a slider is let go or a field is left, has no prop in React.
	const listenForRelease = useCallback(
		(field: Field | null) => {
			if (!field) return undefined;
			const onRelease = () => {
				// Read here too: for a select this listener runs before React's.
				if (update(field)) setDraft(undefined);
				store.commit();
			};
			field.addEventListener("change", onRelease);
			return () => field.removeEventListener("change", onRelease);
		},
		[store, update],
	);

	const shown = parameterText(parameter, value);
	const common = {
		...noForm,
		name: parameter.name,
		onChange: (event: { readonly currentTarget: Field }) => {
			update(event.currentTarget);
		},
		ref: listenForRelease,
	};
	const typed = {
		...common,
		value: isDraftShown ? draft.text : String(value),
		"aria-invalid": isDraftShown && !draft.isValid ? true : undefined,
	};
	const field = (): ReactElement => {
		switch (parameter.type) {
			case "range": {
				const { min, max, step } = parameter;
				return (
					<input {...typed} aria-valuetext={shown} max={max} min={min} step={step} type="range" />
				);
			}
			case "number":
				return (
					<input {...typed} max={parameter.max} min={parameter.min} step="any" type="number" />
				);
			case "select":
				return (
					<select {...common} value={String(value)}>
						{parameter.options.map((option) => (
							<option key={String(option)} value={String(option)}>
								{String(option)}
							</option>
						))}
					</select>
				);
			case "toggle":
				return <input {...common} checked={value === true} type="checkbox" />;
			case "text":
				return <input {...typed} maxLength={maxTextLength} type="text" />;
			default: {
				const never: never = parameter;
				throw new Error(`unknown parameter ${String(never)}`);
			}
		}
	};
	return (
		<div className="playmd-param">
			{/* biome-ignore lint/a11y/noLabelWithoutControl: `field()` below is the control. */}
			<label>
				{labelText(parameter)}
				{field()}
			</label>
			<span aria-hidden="true" className="playmd-param-value">
				{shown}
			</span>
		</div>
	);
}

/** What a field holds, as the parameter's own type; `ParamsStore.set` decides whether it may be. */
function readField(parameter: Parameter, field: Field): unknown {
	switch (parameter.type) {
		case "range":
		case "number":
			// An empty field is no number; `Number("")` would be 0.
			return field.value.trim() === "" ? undefined : Number(field.value);
		case "select":
			return parameter.options.find((option) => String(option) === field.value);
		case "toggle":
			return field instanceof HTMLInputElement && field.checked;
		case "text":
			return field.value;
		default: {
			const never: never = parameter;
			throw new Error(`unknown parameter ${String(never)}`);
		}
	}
}
