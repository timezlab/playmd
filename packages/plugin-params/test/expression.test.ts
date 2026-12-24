import { describe, expect, it } from "vitest";
import {
	type Budget,
	createBudget,
	evaluateFormula,
	type Scope,
} from "../src/expression/evaluate.js";
import { parseFormula } from "../src/expression/parse-formula.js";
import { type Cell, isArrayValue } from "../src/expression/values.js";
import {
	MAX_ARRAY_LENGTH,
	MAX_DOCUMENT_STEPS,
	MAX_EVAL_STEPS,
	MAX_FORMULA_DEPTH,
	MAX_FORMULA_LENGTH,
} from "../src/limits.js";

// contracts/expression-language.md, row by row (FR-007, FR-008, FR-010, FR-012).

const sales = {
	rows: 4,
	columns: new Map<string, readonly Cell[]>([
		["year", [2023, 2024, 2024, 2025]],
		["revenue", [10, 20, "n/a", 40]],
		["cost", [1, 2, null, 4]],
		["region", ["north", "south", "north", "south"]],
		["open", [true, false, true, true]],
	]),
};

const scope: Scope = {
	parameters: new Map<string, number | string | boolean>([
		["speed", 60],
		["mass", 1200],
		["rate", 0.05],
		["label", "a-b"],
		["on", true],
	]),
	data: new Map([["sales", sales]]),
};

/** The value, with an array as its items; a reason as `Error(reason)` text. */
function run(source: string, budget: Budget = createBudget()): unknown {
	const parsed = parseFormula(source);
	if (!parsed.ok) return `error: ${parsed.reason}`;
	const result = evaluateFormula(parsed.formula, scope, budget);
	if (!result.ok) return `error: ${result.reason}`;
	return isArrayValue(result.value) ? result.value.items : result.value;
}

describe("grammar", () => {
	it.each([
		["1 + 2 * 3", 7],
		["(1 + 2) * 3", 9],
		["10 - 4 - 3", 3],
		["24 / 4 / 2", 3],
		["7 % 4 * 2", 6],
		["-2 * -3", 6],
		["--2", 2],
		["2 - -2", 4],
		["1 + 1 == 2", true],
		["1 < 2 == true", true],
		["1 < 2 && 3 < 2 || true", true],
		["true || false && false", true],
		["!true == false", true],
		["false ? 1 : true ? 2 : 3", 2],
		["true ? false ? 1 : 2 : 3", 2],
		["1 > 2 || 2 > 1 ? 10 : 20", 10],
		["1.5e3 + 2E-1 + 1e+1", 1510.2],
		["0.5", 0.5],
		["\t1\n+\r\n 2 ", 3],
		["'it\\'s' == \"it's\"", true],
		["\"a\\\\b\" == 'a\\\\b'", true],
		['"say \\"hi\\"" == \'say "hi"\'', true],
		["_x1 == 1", 'error: unknown name "_x1"'],
	])("%s", (source, expected) => {
		expect(run(source)).toEqual(expected);
	});

	it.each([
		["", "the formula is empty"],
		["  ", "the formula is empty"],
		["1 +", "the formula ends too early"],
		["(1", 'expected ")" before the end of the formula'],
		["1 2", 'unexpected "2" at character 3'],
		["1)", 'unexpected ")" at character 2'],
		["2x", 'unexpected "x" at character 2'],
		[".5", 'unexpected "." at character 1'],
		["window.x", 'unexpected "." at character 7'],
		["col(sales)[0]", 'unexpected "[" at character 11'],
		["[1, 2]", 'unexpected "[" at character 1'],
		["{}", 'unexpected "{" at character 1'],
		["a; b", 'unexpected ";" at character 2'],
		["a => b", 'unexpected "=" at character 3; use == to compare'],
		["2 ^ 3", 'unexpected "^" at character 3; use pow(x, y)'],
		["2 ** 3", 'unexpected "*" at character 4; use pow(x, y)'],
		["a = 5", 'unexpected "=" at character 3; use == to compare'],
		["on & on", 'unexpected "&" at character 4; use &&'],
		["on | on", 'unexpected "|" at character 4; use ||'],
		["true ? 1", 'expected ":" before the end of the formula'],
		["pow(1; 2)", 'unexpected ";" at character 6'],
		["pow(1 2)", 'unexpected "2" at character 7'],
		["`a`", 'unexpected "`" at character 1'],
		["1 + 😀", 'unexpected "😀" at character 5'],
		["'open", "the text that starts at character 1 is never closed"],
		["'a\\n'", 'unexpected "\\" at character 3; only \\\\, \\" and \\\' are escapes'],
		[`${"a".repeat(65)} + 1`, "a name can have at most 64 characters"],
		["foo(1)", 'unknown function "foo"'],
		["constructor(1)", 'unknown function "constructor"'],
		["speed(1)", 'unknown function "speed"'],
		["min + 1", '"min" is a function; write min(...)'],
		["(min)(1)", '"min" is a function; write min(...)'],
		["speed", 60],
		["sales", '"sales" is a data block; use col(sales, "column") or len(sales)'],
		["sales + 1", '"sales" is a data block; use col(sales, "column") or len(sales)'],
	])("%s gives its reason", (source, reason) => {
		expect(run(source)).toBe(typeof reason === "string" ? `error: ${reason}` : reason);
	});
});

describe("operators", () => {
	it.each([
		["speed / 3.6", 60 / 3.6],
		["-7 % 3", -1],
		["range(3) + 1", [1, 2, 3]],
		["10 - range(3)", [10, 9, 8]],
		["range(3) * range(3)", [0, 1, 4]],
		["-range(3)", [-0, -1, -2]],
		["range(3) >= 1", [false, true, true]],
		["1 != range(3)", [true, false, true]],
		["range(3) > 0 && range(3) < 2", [false, true, false]],
		["range(3) < 1 || range(3) > 1", [true, false, true]],
		["!(range(3) > 0)", [true, false, false]],
		['"a" == "a"', true],
		["true != false", true],
		['label == "a-b"', true],
		['col(sales, "region") == "south"', [false, true, false, true]],
		// An empty cell equals nothing.
		['col(sales, "cost") == 2', [false, true, false, false]],
		['col(sales, "cost") != 2', [true, false, true, true]],
		// The side that does not decide is not evaluated.
		["false && sped", false],
		["true || sped", true],
		["true ? 1 : sped", 1],
		["false ? sped : 2", 2],
		["false && range(3) > 1", false],
	])("%s", (source, expected) => {
		expect(run(source)).toEqual(expected);
	});

	it.each([
		["sped * 2", 'unknown name "sped"'],
		["true && sped", 'unknown name "sped"'],
		["range(3) > 5 && sped", 'unknown name "sped"'],
		['"a" * 2', "* needs numbers, got text"],
		['2 - "a"', "- needs numbers, got text"],
		['"a" + "b"', "+ needs numbers, got text"],
		["-true", "- needs numbers, got true or false"],
		["1 < 2 < 3", "< needs numbers, got true or false"],
		["1 && true", "&& needs true or false, got a number"],
		["true && 1", "&& needs true or false, got a number"],
		["false || range(2)", "|| needs true or false, got a number"],
		['!"a"', "! needs true or false, got text"],
		['1 == "1"', "== compares two values of one type, got a number and text"],
		['true != "true"', "!= compares two values of one type, got true or false and text"],
		["1 ? 2 : 3", "? needs one true or false, got a number"],
		["range(3) > 1 ? 2 : 3", "? needs one true or false, got an array"],
		["1 / 0", "the result is not a finite number"],
		["0 / 0", "the result is not a finite number"],
		["5 % 0", "the result is not a finite number"],
		["1e999", "the result is not a finite number"],
		["1e200 * 1e200", "the result is not a finite number"],
		["1 / range(3)", "the result is not a finite number"],
		["range(5) + range(6)", "arrays of 5 and 6 items cannot be combined"],
		["range(2) > 0 && range(3) > 0", "arrays of 2 and 3 items cannot be combined"],
		['col(sales, "revenue") * 2', 'column "revenue", row 3 is "n/a", not a number'],
		['col(sales, "cost") * 2', 'column "cost", row 3 is empty, not a number'],
		['col(sales, "open") * 2', 'column "open", row 1 is true, not a number'],
		['!col(sales, "year")', 'column "year", row 1 is 2023, not true or false'],
		['col(sales, "revenue") == 20', 'column "revenue", row 3 is "n/a", not a number'],
	])("%s gives its reason", (source, reason) => {
		expect(run(source)).toBe(`error: ${reason}`);
	});
});

describe("functions", () => {
	it.each([
		["abs(-2)", 2],
		["abs(range(-1, 2))", [1, 0, 1]],
		["floor(-1.5)", -2],
		["ceil(1.2)", 2],
		["sqrt(range(5) * range(5))", [0, 1, 2, 3, 4]],
		["log(1)", 0],
		["log(exp(1))", 1],
		["exp(0)", 1],
		["pow(2, 10)", 1024],
		["pow(range(4), 2)", [0, 1, 4, 9]],
		["pow(2, range(4))", [1, 2, 4, 8]],
		["round(2.5)", 3],
		["round(-2.5)", -3],
		["round(-0.4)", -0],
		["round(1.005, 2)", 1.01],
		["round(-1.005, 2)", -1.01],
		// The double just below the one a person sees as 1.005.
		["round(1.0049999999999997, 2)", 1],
		["round(0.285, 2)", 0.29],
		["round(8.5, 1)", 8.5],
		// More digits than a double holds: left as it is, not moved by one.
		["round(4223492.569355574, 9)", 4223492.569355574],
		["round(1234.5678, 0)", 1235],
		["round(0.00000012345, 10)", 1.235e-7],
		["round(1e300, 10)", 1e300],
		["round(range(3) / 3, 2)", [0, 0.33, 0.67]],
		["min(range(3, 6))", 3],
		["max(range(3, 6))", 5],
		["min(4, 2, 3)", 2],
		["max(1, range(3))", [1, 1, 2]],
		["min(range(3), 1, 2 - range(3))", [0, 1, 0]],
		["sum(range(5))", 10],
		["sum(range(0))", 0],
		["mean(range(5))", 2],
		["len(range(7))", 7],
		["len(sales)", 4],
		["range(3)", [0, 1, 2]],
		["range(2.5)", [0, 1, 2]],
		["range(0)", []],
		["range(-3)", []],
		["range(2, 5)", [2, 3, 4]],
		["range(5, 2)", []],
		["range(5, 2, -1)", [5, 4, 3]],
		["range(0, 1, 0.25)", [0, 0.25, 0.5, 0.75]],
		// 0.3 / 0.1 is 2.9999999999999996 and (1.3 - 1) / 0.1 is 3.0000000000000004 in binary.
		["len(range(0, 0.3, 0.1))", 3],
		["len(range(1, 1.3, 0.1))", 3],
		['col(sales, "year")', [2023, 2024, 2024, 2025]],
		['col(sales, label == "a-b" ? "open" : "year")', [true, false, true, true]],
		["where(range(5), range(5) % 2 == 0)", [0, 2, 4]],
		["where(range(2), range(2) > 5)", []],
		['sum(where(col(sales, "year"), col(sales, "region") == "north"))', 4047],
		['len(where(col(sales, "region"), col(sales, "open")))', 3],
		['sum(where(col(sales, "revenue"), col(sales, "year") != 2024))', 50],
	])("%s", (source, expected) => {
		expect(run(source)).toEqual(expected);
	});

	it.each([
		["abs()", "abs takes 1 argument, got 0"],
		["abs(1, 2)", "abs takes 1 argument, got 2"],
		["pow(1)", "pow takes 2 arguments, got 1"],
		["round(1, 2, 3)", "round takes 1 or 2 arguments, got 3"],
		["range()", "range takes 1 to 3 arguments, got 0"],
		["min()", "min takes at least 1 argument, got 0"],
		['sqrt("a")', "sqrt needs numbers, got text"],
		["sqrt(-1)", "the result is not a finite number"],
		["log(0)", "the result is not a finite number"],
		["pow(-8, 1 / 3)", "the result is not a finite number"],
		["exp(1000)", "the result is not a finite number"],
		["round(1, 11)", "round takes 0 to 10 digits, a whole number"],
		["round(1, 1.5)", "round takes 0 to 10 digits, a whole number"],
		["round(1, -1)", "round takes 0 to 10 digits, a whole number"],
		["min(5)", "min needs an array, or two or more values"],
		["min(range(0))", "min of an empty array has no value"],
		["mean(range(0))", "mean of an empty array has no value"],
		["sum(5)", "sum needs an array, got a number"],
		["mean(true)", "mean needs an array, got true or false"],
		["len(5)", "len needs an array or a data block, got a number"],
		["range(range(3))", "range needs single numbers, got an array"],
		['range("3")', "range needs single numbers, got text"],
		["range(0, 5, 0)", "the step of range cannot be 0"],
		["range(1000000000)", "an array can hold at most 10,000 items"],
		["range(0, 1, 1e-300)", "an array can hold at most 10,000 items"],
		["range(-1e308, 1e308)", "an array can hold at most 10,000 items"],
		['col(speed, "a")', "col needs the name of a data block first"],
		['col("sales", "a")', "col needs the name of a data block first"],
		['col(nope, "a")', 'unknown name "nope"'],
		["col(sales, 1)", "col needs the column name as text, got a number"],
		['col(sales, "revenu")', 'data block "sales" has no column "revenu"'],
		['col(sales, "constructor")', 'data block "sales" has no column "constructor"'],
		["where(5, true)", "where needs an array, got a number"],
		["where(range(3), true)", "where needs one true or false for each item"],
		["where(range(3), range(3))", "where needs true or false, got a number"],
		["where(range(5), range(6) > 1)", "arrays of 5 and 6 items cannot be combined"],
		[
			'where(col(sales, "year"), col(sales, "cost"))',
			'column "cost", row 1 is 1, not true or false',
		],
		['sum(col(sales, "revenue"))', 'column "revenue", row 3 is "n/a", not a number'],
		// `where` keeps the row numbers of the data block.
		[
			'sum(where(col(sales, "revenue"), col(sales, "year") == 2024))',
			'column "revenue", row 3 is "n/a", not a number',
		],
	])("%s gives its reason", (source, reason) => {
		expect(run(source)).toBe(`error: ${reason}`);
	});

	it("cuts a long cell in a reason", () => {
		const long = {
			rows: 1,
			columns: new Map<string, readonly Cell[]>([["c", ["x".repeat(5000)]]]),
		};
		const parsed = parseFormula('sum(col(long, "c"))');
		if (!parsed.ok) throw new Error(parsed.reason);
		const result = evaluateFormula(
			parsed.formula,
			{ parameters: new Map(), data: new Map([["long", long]]) },
			createBudget(),
		);
		expect(result).toEqual({
			ok: false,
			reason: `column "c", row 1 is "${"x".repeat(40)}…", not a number`,
		});
	});
});

describe("limits", () => {
	it("bounds the length of a formula", () => {
		const at = `1${" ".repeat(MAX_FORMULA_LENGTH - 1)}`;
		expect(run(at)).toBe(1);
		expect(run(`${at} `)).toBe("error: the formula is longer than 1,000 characters");
	});

	it.each([
		["parentheses", (depth: number) => "(".repeat(depth) + 1 + ")".repeat(depth)],
		["unary operators", (depth: number) => `${"-".repeat(depth)}1`],
		["calls", (depth: number) => "abs(".repeat(depth) + 1 + ")".repeat(depth)],
		["conditions", (depth: number) => `${"true ? 1 : ".repeat(depth)}1`],
	])("bounds the nesting of %s", (_name, nest) => {
		expect(typeof run(nest(MAX_FORMULA_DEPTH))).toBe("number");
		expect(run(nest(MAX_FORMULA_DEPTH + 1))).toBe(
			`error: the formula is nested more than ${MAX_FORMULA_DEPTH} levels deep`,
		);
	});

	it("gives a reason, not a throw, for 20,000 parentheses", () => {
		expect(run("(".repeat(20_000))).toBe("error: the formula is longer than 1,000 characters");
	});

	it("walks a long chain without nesting it", () => {
		expect(run(`0${"+1".repeat(499)}`)).toBe(499);
	});

	it("bounds the length of an array", () => {
		expect(run(`len(range(${MAX_ARRAY_LENGTH}))`)).toBe(MAX_ARRAY_LENGTH);
		expect(run(`len(range(${MAX_ARRAY_LENGTH + 1}))`)).toBe(
			`error: an array can hold at most ${MAX_ARRAY_LENGTH.toLocaleString("en-US")} items`,
		);
	});

	it("bounds the steps of one evaluation", () => {
		const step = `sum(range(${MAX_ARRAY_LENGTH}))`;
		// One term makes and reads every item once.
		const fits = Math.floor(MAX_EVAL_STEPS / (2 * MAX_ARRAY_LENGTH + 10));
		expect(typeof run(Array(fits).fill(step).join("+"))).toBe("number");
		expect(
			run(
				Array(fits + 2)
					.fill(step)
					.join("+"),
			),
		).toBe(`error: the formula needs more than ${MAX_EVAL_STEPS.toLocaleString("en-US")} steps`);
	});

	it("bounds the steps of a whole pass, and takes them from one budget", () => {
		const budget = createBudget();
		expect(budget.stepsLeft).toBe(MAX_DOCUMENT_STEPS);
		expect(run("1 + 2", budget)).toBe(3);
		expect(budget.stepsLeft).toBe(MAX_DOCUMENT_STEPS - 3);
		expect(run("1 + 2", createBudget(3))).toBe(3);
		const small = createBudget(2);
		const reason = `error: the formulas of this document need more than ${MAX_DOCUMENT_STEPS.toLocaleString("en-US")} steps`;
		expect(run("1 + 2", small)).toBe(reason);
		expect(run("1", small)).toBe(reason);
		expect(small.stepsLeft).toBe(0);
	});
});

describe("what the tree says about a formula", () => {
	const parse = (source: string) => {
		const parsed = parseFormula(source);
		if (!parsed.ok) throw new Error(parsed.reason);
		return parsed.formula;
	};

	it("lists the parameters and data blocks it reads, once each", () => {
		const formula = parse('speed * speed + sum(col(sales, "speed")) + (on ? rate : 1)');
		expect([...formula.names].sort()).toEqual(["on", "rate", "sales", "speed"]);
		expect(formula.source).toContain("speed * speed");
	});

	it.each([
		["round(speed)", true],
		["round(speed, 2)", true],
		["(floor(speed))", true],
		["ceil(speed)", true],
		["on ? round(speed) : floor(speed)", true],
		["on ? round(speed) : speed", false],
		["round(speed) + 1", false],
		["-round(speed)", false],
		["speed", false],
	])("isRounded of %s is %s", (source, expected) => {
		expect(parse(source).isRounded).toBe(expected);
	});
});
