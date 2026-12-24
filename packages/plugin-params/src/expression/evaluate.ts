// The one place in the repo that evaluates a formula (ADR 0003): a walk over the tree of
// parse-formula.ts. It returns a value or a reason, and never throws (FR-012).
import { limitText, MAX_DOCUMENT_STEPS, MAX_EVAL_STEPS } from "../limits.js";
import { type Argument, functions } from "./functions.js";
import type { BinaryOperator, Formula, FormulaNode } from "./parse-formula.js";
import {
	booleanAt,
	combine,
	type DataTable,
	describe,
	equalAt,
	FormulaFailure,
	finite,
	isArrayValue,
	mapValue,
	numberAt,
	type Spend,
	type Value,
} from "./values.js";

/** What a formula can name. Maps, so `constructor` is an unknown name like any other. */
export interface Scope {
	readonly parameters: ReadonlyMap<string, number | string | boolean>;
	readonly data: ReadonlyMap<string, DataTable>;
}

/** The steps left in one pass over the document (FR-011). Passed down, never global. */
export interface Budget {
	stepsLeft: number;
}

export function createBudget(steps: number = MAX_DOCUMENT_STEPS): Budget {
	return { stepsLeft: steps };
}

export type Evaluated =
	| { readonly ok: true; readonly value: Value }
	| { readonly ok: false; readonly reason: string };

/**
 * Takes `steps` from the document's budget; false when they do not fit. The budget is then
 * spent, so every later block of the pass fails too, whatever it costs.
 */
export function spendDocumentSteps(budget: Budget, steps: number): boolean {
	if (steps <= budget.stepsLeft) {
		budget.stepsLeft -= steps;
		return true;
	}
	budget.stepsLeft = 0;
	return false;
}

export const documentStepsReason = `the formulas of this document need more than ${limitText(MAX_DOCUMENT_STEPS)} steps`;

export function evaluateFormula(formula: Formula, scope: Scope, budget: Budget): Evaluated {
	let stepsLeft = MAX_EVAL_STEPS;
	const spend: Spend = (steps) => {
		if (steps > stepsLeft) {
			throw new FormulaFailure(`the formula needs more than ${limitText(MAX_EVAL_STEPS)} steps`);
		}
		stepsLeft -= steps;
		if (!spendDocumentSteps(budget, steps)) throw new FormulaFailure(documentStepsReason);
	};
	try {
		return { ok: true, value: walk(formula.tree, scope, spend) };
	} catch (error) {
		if (error instanceof FormulaFailure) return { ok: false, reason: error.message };
		throw error;
	}
}

function walk(node: FormulaNode, scope: Scope, spend: Spend): Value {
	spend(1);
	switch (node.type) {
		case "number":
			return finite(node.value);
		case "text":
		case "boolean":
			return node.value;
		case "name":
			return lookUp(node.name, scope);
		case "unary": {
			const operand = walk(node.operand, scope, spend);
			return mapValue(operand, spend, (index) =>
				node.operator === "-" ? -numberAt("-", operand, index) : !booleanAt("!", operand, index),
			);
		}
		case "binary": {
			const left = walk(node.left, scope, spend);
			// One value on the left can decide alone; the right side is then not evaluated.
			if ((node.operator === "&&" || node.operator === "||") && !isArrayValue(left)) {
				const decides = node.operator === "||";
				if (booleanAt(node.operator, left, 0) === decides) return decides;
			}
			const right = walk(node.right, scope, spend);
			const compute = binaryOperators[node.operator];
			return combine(left, right, spend, (index) => compute(left, right, index));
		}
		case "conditional": {
			const test = walk(node.test, scope, spend);
			if (typeof test !== "boolean") {
				throw new FormulaFailure(`? needs one true or false, got ${describe(test)}`);
			}
			return walk(test ? node.yes : node.no, scope, spend);
		}
		case "call":
			return callFunction(node.name, node.args, scope, spend);
		default: {
			const never: never = node;
			throw new FormulaFailure(`cannot evaluate ${String(never)}`);
		}
	}
}

function lookUp(name: string, scope: Scope): Value {
	const value = scope.parameters.get(name);
	if (value !== undefined) return value;
	if (scope.data.has(name)) {
		throw new FormulaFailure(
			`"${name}" is a data block; use col(${name}, "column") or len(${name})`,
		);
	}
	throw new FormulaFailure(`unknown name "${name}"`);
}

function callFunction(
	name: string,
	nodes: readonly FormulaNode[],
	scope: Scope,
	spend: Spend,
): Value {
	const definition = functions.get(name);
	if (!definition) throw new FormulaFailure(`unknown function "${name}"`);
	const args = nodes.map((node, position): Argument => {
		if (definition.takesData && position === 0 && node.type === "name") {
			const table = scope.data.get(node.name);
			if (table) {
				spend(1);
				return { dataName: node.name, table };
			}
		}
		return walk(node, scope, spend);
	});
	return definition.call(args, spend);
}

type ItemOperator = (left: Value, right: Value, index: number) => number | boolean;

function arithmetic(symbol: string, compute: (a: number, b: number) => number): ItemOperator {
	return (left, right, index) =>
		finite(compute(numberAt(symbol, left, index), numberAt(symbol, right, index)));
}

function comparison(symbol: string, compute: (a: number, b: number) => boolean): ItemOperator {
	return (left, right, index) =>
		compute(numberAt(symbol, left, index), numberAt(symbol, right, index));
}

const binaryOperators: Readonly<Record<BinaryOperator, ItemOperator>> = {
	"+": arithmetic("+", (a, b) => a + b),
	"-": arithmetic("-", (a, b) => a - b),
	"*": arithmetic("*", (a, b) => a * b),
	"/": arithmetic("/", (a, b) => a / b),
	"%": arithmetic("%", (a, b) => a % b),
	"<": comparison("<", (a, b) => a < b),
	"<=": comparison("<=", (a, b) => a <= b),
	">": comparison(">", (a, b) => a > b),
	">=": comparison(">=", (a, b) => a >= b),
	"==": (left, right, index) => equalAt("==", left, right, index),
	"!=": (left, right, index) => !equalAt("!=", left, right, index),
	// Both sides are read, so a wrong type on either side is an error whatever the other holds.
	"&&": (left, right, index) => {
		const a = booleanAt("&&", left, index);
		return booleanAt("&&", right, index) && a;
	},
	"||": (left, right, index) => {
		const a = booleanAt("||", left, index);
		return booleanAt("||", right, index) || a;
	},
};
