// The body of a `params` block (data-model.md "Parameter"; FR-002, FR-006).
import * as z from "zod/mini";
import { checkValue, isWithin, textPattern } from "./check-value.js";
import { isJsonObject, readJson, topLevelKeys } from "./json-body.js";
import { nameProblem } from "./names.js";

export type ParameterValue = number | string | boolean;

const maxUnitLength = 20;
const maxOptions = 100;
const maxOptionLength = 64;

const optionsRule = `must be a list of 1 to ${maxOptions} numbers or texts of at most ${maxOptionLength} characters`;
const unitRule = `must be a text of 1 to ${maxUnitLength} characters`;
const textRule = "may hold letters, digits, _, space, dot and hyphen, at most 64";

/** The message of a field, which differs when the field is not there at all. */
function rule(message: string) {
	return {
		error: (issue: { readonly input?: unknown }) =>
			issue.input === undefined ? "is missing" : message,
	};
}

const numberField = z.number(rule("must be a number"));
const unitField = z.optional(
	z.string(unitRule).check(z.minLength(1, unitRule), z.maxLength(maxUnitLength, unitRule)),
);
const optionField = z.union(
	[z.number(), z.string().check(z.maxLength(maxOptionLength, optionsRule))],
	optionsRule,
);

const rangeSchema = z.strictObject({
	type: z.literal("range"),
	min: numberField,
	max: numberField,
	step: z._default(z.number("must be a number").check(z.positive("must be above 0")), 1),
	default: numberField,
	unit: unitField,
});
const numberSchema = z.strictObject({
	type: z.literal("number"),
	min: z.optional(z.number("must be a number")),
	max: z.optional(z.number("must be a number")),
	default: numberField,
	unit: unitField,
});
const selectSchema = z.strictObject({
	type: z.literal("select"),
	options: z
		.array(optionField, rule(optionsRule))
		.check(z.minLength(1, optionsRule), z.maxLength(maxOptions, optionsRule)),
	default: z.union([z.number(), z.string()], rule('must be one of "options"')),
});
const toggleSchema = z.strictObject({
	type: z.literal("toggle"),
	default: z.boolean(rule("must be true or false")),
});
const textSchema = z.strictObject({
	type: z.literal("text"),
	default: z.string(rule(textRule)).check(z.regex(textPattern, textRule)),
});

type Named<Definition> = Definition & { readonly name: string };
export type RangeParameter = Named<z.infer<typeof rangeSchema>>;
export type NumberParameter = Named<z.infer<typeof numberSchema>>;
export type SelectParameter = Named<z.infer<typeof selectSchema>>;
export type ToggleParameter = Named<z.infer<typeof toggleSchema>>;
export type TextParameter = Named<z.infer<typeof textSchema>>;
export type Parameter =
	| RangeParameter
	| NumberParameter
	| SelectParameter
	| ToggleParameter
	| TextParameter;

const schemas = {
	range: rangeSchema,
	number: numberSchema,
	select: selectSchema,
	toggle: toggleSchema,
	text: textSchema,
} as const;
const types = Object.keys(schemas) as readonly (keyof typeof schemas)[];

export type ParsedParameters =
	| { readonly ok: true; readonly parameters: readonly Parameter[] }
	| { readonly ok: false; readonly reason: string; readonly line?: number | undefined };

/** The parameters of one `params` body, in document order, or the first thing wrong with it. */
export function parseParameters(body: string): ParsedParameters {
	const json = readJson(body);
	if (!json.ok) return json;
	if (!isJsonObject(json.value)) {
		return { ok: false, reason: "the body must be a JSON object of parameters" };
	}
	const definitions = new Map(Object.entries(json.value));
	if (definitions.size === 0) return { ok: false, reason: "the body declares no parameter" };
	const seen = new Set<string>();
	const parameters: Parameter[] = [];
	// In the order of the text: an object puts keys that look like numbers first.
	for (const { key, line } of topLevelKeys(body)) {
		const problem = seen.has(key) ? `"${key}" is declared twice in this block` : nameProblem(key);
		if (problem) return { ok: false, reason: problem, line };
		seen.add(key);
		const parsed = parseDefinition(definitions.get(key));
		if ("problem" in parsed) return { ok: false, reason: `${key}: ${parsed.problem}`, line };
		parameters.push({ name: key, ...parsed.definition });
	}
	return { ok: true, parameters };
}

type Definition = z.infer<(typeof schemas)[keyof typeof schemas]>;

function parseDefinition(
	value: unknown,
): { readonly definition: Definition } | { readonly problem: string } {
	if (!isJsonObject(value)) return { problem: "must be an object with a type and a default" };
	const type = types.find((name) => name === value.type);
	if (!type) {
		return { problem: `"type" must be ${types.slice(0, -1).join(", ")} or ${types.at(-1)}` };
	}
	const parsed = schemas[type].safeParse(value);
	if (!parsed.success) {
		const issue = parsed.error.issues[0];
		if (issue?.code === "unrecognized_keys") {
			return { problem: `a ${type} has no field "${issue.keys[0]}"` };
		}
		return { problem: `"${String(issue?.path[0])}" ${issue?.message}` };
	}
	const definition: Definition = parsed.data;
	const problem = crossFieldProblem(definition);
	return problem ? { problem } : { definition };
}

/** The rules that compare two fields. */
function crossFieldProblem(definition: Definition): string | undefined {
	if (definition.type === "range" || definition.type === "number") {
		const { min, max } = definition;
		if (min !== undefined && max !== undefined && min >= max) return '"min" must be below "max"';
	}
	if (definition.type === "select") {
		const texts = definition.options.map(String);
		const twice = texts.find((text, index) => texts.indexOf(text) !== index);
		if (twice !== undefined) return `"options" holds "${twice}" twice`;
	}
	if (checkValue({ name: "", ...definition }, definition.default)) return undefined;
	return `"default" ${defaultRule(definition)}`;
}

function defaultRule(definition: Definition): string {
	switch (definition.type) {
		case "range":
			return isWithin(definition, definition.default)
				? `must be on a step of ${definition.step} from ${definition.min}`
				: `must be from ${definition.min} to ${definition.max}`;
		case "number": {
			const { min, max } = definition;
			if (min !== undefined && max !== undefined) return `must be from ${min} to ${max}`;
			return min === undefined ? `must be ${max} or less` : `must be ${min} or more`;
		}
		case "select":
			return 'must be one of "options"';
		case "toggle":
			return "must be true or false";
		case "text":
			return textRule;
		default: {
			const never: never = definition;
			throw new Error(`unknown definition ${String(never)}`);
		}
	}
}
