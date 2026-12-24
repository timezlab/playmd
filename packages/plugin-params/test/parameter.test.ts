import { describe, expect, it } from "vitest";
import { checkValue } from "../src/declarations/check-value.js";
import { type Parameter, parseParameters } from "../src/declarations/parameter.js";

// data-model.md "Parameter" and "ParameterValue" (FR-003, FR-006).

function one(definition: unknown, name = "speed"): Parameter {
	const parsed = parseParameters(JSON.stringify({ [name]: definition }));
	if (!parsed.ok) throw new Error(parsed.reason);
	const [parameter] = parsed.parameters;
	if (!parameter) throw new Error("no parameter");
	return parameter;
}

const reasonOf = (text: string) => {
	const parsed = parseParameters(text);
	return parsed.ok ? "ok" : parsed.reason;
};
const reason = (definition: unknown, name = "speed") =>
	reasonOf(JSON.stringify({ [name]: definition }));

const range = { type: "range", min: 0, max: 200, step: 5, default: 60, unit: "km/h" };

describe("a params body", () => {
	it("keeps the order and the fields of the document", () => {
		const parsed = parseParameters(
			JSON.stringify({
				speed: range,
				n: { type: "number", default: 3 },
				metal: { type: "select", options: ["iron", 5], default: 5 },
				on: { type: "toggle", default: true },
				tag: { type: "text", default: "a-b c.d" },
			}),
		);
		expect(parsed).toEqual({
			ok: true,
			parameters: [
				{ name: "speed", ...range },
				{ name: "n", type: "number", default: 3 },
				{ name: "metal", type: "select", options: ["iron", 5], default: 5 },
				{ name: "on", type: "toggle", default: true },
				{ name: "tag", type: "text", default: "a-b c.d" },
			],
		});
	});

	it("uses a step of 1 when a range has none", () => {
		expect(one({ type: "range", min: 0, max: 5, default: 2 })).toMatchObject({ step: 1 });
	});

	it.each([
		["not json", "the body is not JSON"],
		["[]", "the body must be a JSON object of parameters"],
		["null", "the body must be a JSON object of parameters"],
		["{}", "the body declares no parameter"],
	])("refuses %s", (text, expected) => {
		expect(reasonOf(text)).toContain(expected);
	});

	it.each([
		["a b", '"a b" is not a name: use letters, digits and _, starting with a letter or _'],
		["2x", '"2x" is not a name: use letters, digits and _, starting with a letter or _'],
		["é", '"é" is not a name: use letters, digits and _, starting with a letter or _'],
		["a".repeat(65), "a name can have at most 64 characters"],
		["sum", '"sum" is a function of the language: choose another name'],
		["true", '"true" is a reserved name: choose another name'],
		["constructor", '"constructor" is a reserved name: choose another name'],
		["prototype", '"prototype" is a reserved name: choose another name'],
	])("refuses the name %s", (name, expected) => {
		expect(reason(range, name)).toBe(expected);
	});

	it("refuses __proto__ written as a key", () => {
		expect(reasonOf(`{"__proto__": ${JSON.stringify(range)}}`)).toBe(
			'"__proto__" is a reserved name: choose another name',
		);
	});

	it("refuses a repeated key, which JSON.parse would drop silently, and names its line", () => {
		const definition = '{ "type": "toggle", "default": true }';
		const text = `{\n  "a": ${definition},\n  "b": ${definition},\n  "a": ${definition}\n}`;
		expect(parseParameters(text)).toEqual({
			ok: false,
			reason: '"a" is declared twice in this block',
			line: 4,
		});
		// The same key written with an escape is the same key.
		expect(reasonOf(`{"a": ${definition}, "\\u0061": ${definition}}`)).toBe(
			'"a" is declared twice in this block',
		);
	});

	it("does not take a key inside a definition, or in a text, for a repeated one", () => {
		expect(
			reasonOf(
				'{"a": {"type": "select", "options": ["{\\"b\\": 1", "b"], "default": "b"}, "b": {"type": "toggle", "default": true}}',
			),
		).toBe("ok");
	});

	it("names the line of the parameter that is wrong", () => {
		const text =
			'{\n  "a": { "type": "toggle", "default": true },\n\n  "b": { "type": "toggle" }\n}';
		expect(parseParameters(text)).toEqual({
			ok: false,
			reason: 'b: "default" is missing',
			line: 4,
		});
	});
});

describe("a parameter's fields", () => {
	it.each([
		[5, "speed: must be an object with a type and a default"],
		[{}, 'speed: "type" must be range, number, select, toggle or text'],
		[{ type: "slider" }, 'speed: "type" must be range, number, select, toggle or text'],
		[{ ...range, color: 1 }, 'speed: a range has no field "color"'],
		[{ type: "toggle", default: true, unit: "m" }, 'speed: a toggle has no field "unit"'],
		[{ ...range, min: undefined }, 'speed: "min" is missing'],
		[{ ...range, max: "200" }, 'speed: "max" must be a number'],
		[{ ...range, min: 200 }, 'speed: "min" must be below "max"'],
		[{ ...range, step: 0 }, 'speed: "step" must be above 0'],
		[{ ...range, default: undefined }, 'speed: "default" is missing'],
		[{ ...range, default: 201 }, 'speed: "default" must be from 0 to 200'],
		[{ ...range, default: 62 }, 'speed: "default" must be on a step of 5 from 0'],
		[{ ...range, unit: "" }, 'speed: "unit" must be a text of 1 to 20 characters'],
		[{ ...range, unit: "x".repeat(21) }, 'speed: "unit" must be a text of 1 to 20 characters'],
		[{ type: "number", min: 3, max: 3, default: 3 }, 'speed: "min" must be below "max"'],
		[{ type: "number", min: 3, default: 2 }, 'speed: "default" must be 3 or more'],
		[{ type: "number", max: 3, default: 4 }, 'speed: "default" must be 3 or less'],
		[{ type: "number", default: true }, 'speed: "default" must be a number'],
		[
			{ type: "select", options: [], default: 1 },
			'speed: "options" must be a list of 1 to 100 numbers or texts of at most 64 characters',
		],
		[
			{ type: "select", options: Array.from({ length: 101 }, (_, index) => index), default: 1 },
			'speed: "options" must be a list of 1 to 100 numbers or texts of at most 64 characters',
		],
		[
			{ type: "select", options: ["x".repeat(65)], default: "x" },
			'speed: "options" must be a list of 1 to 100 numbers or texts of at most 64 characters',
		],
		[
			{ type: "select", options: [true], default: true },
			'speed: "options" must be a list of 1 to 100 numbers or texts of at most 64 characters',
		],
		[{ type: "select", options: [1, "1"], default: 1 }, 'speed: "options" holds "1" twice'],
		[{ type: "select", options: [1, 2], default: 3 }, 'speed: "default" must be one of "options"'],
		[
			{ type: "select", options: [1, 2], default: "1" },
			'speed: "default" must be one of "options"',
		],
		[{ type: "toggle", default: "true" }, 'speed: "default" must be true or false'],
		[
			{ type: "text", default: "<b>" },
			'speed: "default" may hold letters, digits, _, space, dot and hyphen, at most 64',
		],
		[
			{ type: "text", default: "a\nb" },
			'speed: "default" may hold letters, digits, _, space, dot and hyphen, at most 64',
		],
	])("%j gives %s", (definition, expected) => {
		expect(reason(definition)).toBe(expected);
	});

	it("refuses a number JSON turns into Infinity", () => {
		expect(reasonOf('{"a": {"type": "number", "default": 1e999}}')).toBe(
			'a: "default" must be a number',
		);
	});
});

describe("checkValue, the one check for every source", () => {
	const cases: readonly (readonly [unknown, unknown, boolean])[] = [
		[range, 90, true],
		[range, 0, true],
		[range, 200, true],
		[range, 201, false],
		[range, -5, false],
		[range, 62, false],
		[range, Number.NaN, false],
		[range, Number.POSITIVE_INFINITY, false],
		[range, "90", false],
		[range, undefined, false],
		// Steps that binary cannot hold exactly.
		[{ type: "range", min: 0, max: 1, step: 0.1, default: 0 }, 0.3, true],
		[{ type: "range", min: 0, max: 1, step: 0.1, default: 0 }, 0.1 + 0.2, true],
		[{ type: "range", min: 0, max: 1, step: 0.1, default: 0 }, 0.35, false],
		[{ type: "range", min: 0, max: 1e7, step: 0.01, default: 0 }, 9876543.21, true],
		[{ type: "number", default: 1 }, -1e9, true],
		[{ type: "number", min: 0, default: 1 }, -1, false],
		[{ type: "select", options: ["a", 1], default: "a" }, 1, true],
		[{ type: "select", options: ["a", 1], default: "a" }, "1", false],
		[{ type: "select", options: ["a", 1], default: "a" }, "b", false],
		[{ type: "toggle", default: true }, false, true],
		[{ type: "toggle", default: true }, 0, false],
		[{ type: "text", default: "" }, "a b_c.d-1", true],
		[{ type: "text", default: "" }, "x".repeat(64), true],
		[{ type: "text", default: "" }, "x".repeat(65), false],
		[{ type: "text", default: "" }, "{{ x }}", false],
		[{ type: "text", default: "" }, "a\n", false],
		[{ type: "text", default: "" }, "é", false],
	];
	it.each(cases)("%j with %j is %s", (definition, value, expected) => {
		expect(checkValue(one(definition), value)).toBe(expected);
	});
});
