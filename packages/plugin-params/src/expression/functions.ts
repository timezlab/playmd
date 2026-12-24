// The whitelist of functions (contracts/expression-language.md, "Functions"). A formula can call
// these and nothing else: they are looked up in a Map, never as a property of an object.
import {
	type ArrayValue,
	booleanAt,
	type Cell,
	checkArrayLength,
	checkSameLength,
	combine,
	type DataTable,
	describe,
	FormulaFailure,
	finite,
	isArrayValue,
	mapValue,
	numberAt,
	type Spend,
	type Value,
} from "./values.js";

/** A data block named as an argument of `col` or `len`: the only place its name may stand. */
export interface DataArgument {
	readonly dataName: string;
	readonly table: DataTable;
}

export type Argument = Value | DataArgument;

export interface FunctionDefinition {
	readonly minArguments: number;
	readonly maxArguments: number;
	/** The first argument may be the name of a data block. */
	readonly takesData?: boolean | undefined;
	call(args: readonly Argument[], spend: Spend): Value;
}

const maxDigits = 10;
/** 10 to the power 0 to `maxDigits`, each exact. */
const powersOfTen = Array.from({ length: maxDigits + 1 }, (_, digits) => Number(`1e${digits}`));
/** A double holds 15 decimal digits for certain. */
const maxSignificant = 1e15;

export function isDataArgument(argument: Argument): argument is DataArgument {
	return typeof argument === "object" && "dataName" in argument;
}

/** Argument `index`; the arity is checked while parsing, so a missing one is a bug here. */
function plainArgument(name: string, args: readonly Argument[], index: number): Value {
	const argument = args[index];
	if (argument === undefined || isDataArgument(argument)) {
		throw new FormulaFailure(`${name} cannot use this argument`);
	}
	return argument;
}

function arrayOf(name: string, value: Value): ArrayValue {
	if (isArrayValue(value)) return value;
	throw new FormulaFailure(`${name} needs an array, got ${describe(value)}`);
}

function numberFunction(name: string, compute: (x: number) => number): FunctionDefinition {
	return {
		minArguments: 1,
		maxArguments: 1,
		call(args, spend) {
			const x = plainArgument(name, args, 0);
			return mapValue(x, spend, (index) => finite(compute(numberAt(name, x, index))));
		},
	};
}

/** One number from a whole array; an empty one gives `empty`, or a failure when it has none. */
function reduce(
	name: string,
	array: ArrayValue,
	spend: Spend,
	step: (total: number, item: number) => number,
	empty?: number,
): number {
	const length = array.items.length;
	if (length === 0) {
		if (empty !== undefined) return empty;
		throw new FormulaFailure(`${name} of an empty array has no value`);
	}
	spend(length);
	let total = numberAt(name, array, 0);
	for (let index = 1; index < length; index++) total = step(total, numberAt(name, array, index));
	return finite(total);
}

function extreme(name: string, pick: (a: number, b: number) => number): FunctionDefinition {
	return {
		minArguments: 1,
		maxArguments: Number.POSITIVE_INFINITY,
		call(args, spend) {
			const first = plainArgument(name, args, 0);
			if (args.length === 1) {
				if (!isArrayValue(first)) {
					throw new FormulaFailure(`${name} needs an array, or two or more values`);
				}
				return reduce(name, first, spend, pick);
			}
			let result = first;
			for (let position = 1; position < args.length; position++) {
				const left = result;
				const right = plainArgument(name, args, position);
				result = combine(left, right, spend, (index) =>
					pick(numberAt(name, left, index), numberAt(name, right, index)),
				);
			}
			return result;
		},
	};
}

/**
 * Halves away from zero, on the decimal digits a person sees: `1.005` to 2 digits is `1.01`,
 * though the double is a little below it. So the number is compared with the double nearest to
 * the half, `2.01 / 2` here, not with the half itself. Dividing two whole numbers gives the
 * nearest double; `size * scale` has an error of its own, and only finds the whole part. No text
 * is made: through one, a million steps of `round` took 100 ms (render-cost.md).
 */
function roundTo(x: number, digits: number): number {
	const size = Math.abs(x);
	const scale = powersOfTen[digits] ?? 1;
	const scaled = size * scale;
	// More digits asked for than a double holds: it is as round as it can be.
	if (scaled >= maxSignificant) return x;
	const whole = Math.floor(scaled);
	const half = (2 * whole + 1) / (2 * scale);
	const rounded = (size >= half ? whole + 1 : whole) / scale;
	return x < 0 ? -rounded : rounded;
}

const round: FunctionDefinition = {
	minArguments: 1,
	maxArguments: 2,
	call(args, spend) {
		const x = plainArgument("round", args, 0);
		const digits = args.length === 1 ? 0 : plainArgument("round", args, 1);
		return combine(x, digits, spend, (index) => {
			const count = numberAt("round", digits, index);
			if (!Number.isInteger(count) || count < 0 || count > maxDigits) {
				throw new FormulaFailure(`round takes 0 to ${maxDigits} digits, a whole number`);
			}
			return roundTo(numberAt("round", x, index), count);
		});
	},
};

const pow: FunctionDefinition = {
	minArguments: 2,
	maxArguments: 2,
	call(args, spend) {
		const x = plainArgument("pow", args, 0);
		const y = plainArgument("pow", args, 1);
		return combine(x, y, spend, (index) =>
			finite(numberAt("pow", x, index) ** numberAt("pow", y, index)),
		);
	},
};

/** How many items `range` makes: a last step that binary puts a hair past `end` does not count. */
function rangeLength(start: number, end: number, step: number): number {
	const exact = (end - start) / step;
	const nearest = Math.round(exact);
	const isWhole = nearest >= 1 && Math.abs(exact - nearest) <= 1e-9 * nearest;
	return Math.max(0, isWhole ? nearest : Math.ceil(exact));
}

const range: FunctionDefinition = {
	minArguments: 1,
	maxArguments: 3,
	call(args, spend) {
		const numbers = args.map((_, position) => {
			const value = plainArgument("range", args, position);
			if (typeof value === "number") return value;
			throw new FormulaFailure(`range needs single numbers, got ${describe(value)}`);
		});
		const [first = 0, second, step = 1] = numbers;
		const [start, end] = second === undefined ? [0, first] : [first, second];
		if (step === 0) throw new FormulaFailure("the step of range cannot be 0");
		const length = rangeLength(start, end, step);
		checkArrayLength(length);
		spend(length);
		return { items: Array.from({ length }, (_, index) => finite(start + index * step)) };
	},
};

const sum: FunctionDefinition = {
	minArguments: 1,
	maxArguments: 1,
	call(args, spend) {
		const array = arrayOf("sum", plainArgument("sum", args, 0));
		return reduce("sum", array, spend, (total, item) => total + item, 0);
	},
};

const mean: FunctionDefinition = {
	minArguments: 1,
	maxArguments: 1,
	call(args, spend) {
		const array = arrayOf("mean", plainArgument("mean", args, 0));
		return reduce("mean", array, spend, (total, item) => total + item) / array.items.length;
	},
};

const len: FunctionDefinition = {
	minArguments: 1,
	maxArguments: 1,
	takesData: true,
	call(args) {
		const argument = args[0];
		if (argument !== undefined && isDataArgument(argument)) return argument.table.rows;
		const value = plainArgument("len", args, 0);
		if (isArrayValue(value)) return value.items.length;
		throw new FormulaFailure(`len needs an array or a data block, got ${describe(value)}`);
	},
};

const col: FunctionDefinition = {
	minArguments: 2,
	maxArguments: 2,
	takesData: true,
	call(args, spend) {
		const data = args[0];
		if (data === undefined || !isDataArgument(data)) {
			throw new FormulaFailure("col needs the name of a data block first");
		}
		const column = plainArgument("col", args, 1);
		if (typeof column !== "string") {
			throw new FormulaFailure(`col needs the column name as text, got ${describe(column)}`);
		}
		const items = data.table.columns.get(column);
		if (!items) {
			throw new FormulaFailure(`data block "${data.dataName}" has no column "${column}"`);
		}
		checkArrayLength(items.length);
		spend(items.length);
		return { items, origin: { column } };
	},
};

const where: FunctionDefinition = {
	minArguments: 2,
	maxArguments: 2,
	call(args, spend) {
		const array = arrayOf("where", plainArgument("where", args, 0));
		const condition = plainArgument("where", args, 1);
		if (!isArrayValue(condition)) {
			throw new FormulaFailure("where needs one true or false for each item");
		}
		const length = array.items.length;
		checkSameLength(length, condition.items.length);
		spend(3 * length);
		const items: Cell[] = [];
		const rows: number[] = [];
		array.items.forEach((item, index) => {
			if (!booleanAt("where", condition, index)) return;
			items.push(item);
			rows.push(array.origin?.rows?.[index] ?? index + 1);
		});
		return array.origin ? { items, origin: { column: array.origin.column, rows } } : { items };
	},
};

export const functions: ReadonlyMap<string, FunctionDefinition> = new Map([
	["min", extreme("min", (a, b) => Math.min(a, b))],
	["max", extreme("max", (a, b) => Math.max(a, b))],
	["abs", numberFunction("abs", Math.abs)],
	["round", round],
	["floor", numberFunction("floor", Math.floor)],
	["ceil", numberFunction("ceil", Math.ceil)],
	["sqrt", numberFunction("sqrt", Math.sqrt)],
	["pow", pow],
	["log", numberFunction("log", Math.log)],
	["exp", numberFunction("exp", Math.exp)],
	["sum", sum],
	["mean", mean],
	["range", range],
	["len", len],
	["col", col],
	["where", where],
]);
