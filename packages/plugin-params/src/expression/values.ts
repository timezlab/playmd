// The values of the language and how an operation reads them, item by item
// (specs/005-params-expressions/contracts/expression-language.md).
import { limitText, MAX_ARRAY_LENGTH } from "../limits.js";

/** One item of an array, or one cell of a data block. `null` is an empty cell. */
export type Cell = number | string | boolean | null;

/** Where the items of an array came from: a column of a data block, for the text of an error. */
export interface ColumnOrigin {
	readonly column: string;
	/** The 1-based row of each item; absent when item `i` is row `i + 1`. */
	readonly rows?: readonly number[] | undefined;
}

export interface ArrayValue {
	readonly items: readonly Cell[];
	readonly origin?: ColumnOrigin | undefined;
}

export type Value = number | string | boolean | ArrayValue;

/** The columns of a data block, as formulas read them. */
export interface DataTable {
	readonly rows: number;
	readonly columns: ReadonlyMap<string, readonly Cell[]>;
}

/** A failed evaluation on its way to `evaluateFormula`, which turns it into a reason. */
export class FormulaFailure extends Error {}

/** Takes steps from the budgets; throws a `FormulaFailure` when one runs out. */
export type Spend = (steps: number) => void;

type Wanted = "a number" | "true or false" | "text";

const maxShownCell = 40;

export function isArrayValue(value: Value): value is ArrayValue {
	return typeof value === "object";
}

export function describe(value: Value | null): string {
	if (value === null) return "an empty cell";
	if (typeof value === "number") return "a number";
	if (typeof value === "string") return "text";
	return typeof value === "boolean" ? "true or false" : "an array";
}

export function checkArrayLength(length: number): void {
	if (length > MAX_ARRAY_LENGTH) {
		throw new FormulaFailure(`an array can hold at most ${limitText(MAX_ARRAY_LENGTH)} items`);
	}
}

export function finite(result: number): number {
	if (!Number.isFinite(result)) throw new FormulaFailure("the result is not a finite number");
	return result;
}

function itemAt(value: Value, index: number): Cell {
	return isArrayValue(value) ? (value.items[index] ?? null) : value;
}

/** `column "revenue", row 3 is "n/a", not a number`, when the item came from a data block. */
function cellFailure(value: Value, index: number, wanted: string): FormulaFailure | undefined {
	if (!isArrayValue(value) || !value.origin) return undefined;
	const cell = itemAt(value, index);
	let shown = String(cell);
	if (cell === null) shown = "empty";
	else if (typeof cell === "string") {
		shown = `"${cell.length > maxShownCell ? `${cell.slice(0, maxShownCell)}…` : cell}"`;
	}
	const row = value.origin.rows?.[index] ?? index + 1;
	return new FormulaFailure(
		`column "${value.origin.column}", row ${row} is ${shown}, not ${wanted}`,
	);
}

/** Item `index` of `value` as a number, or a failure that names the operation. */
export function numberAt(operation: string, value: Value, index: number): number {
	const item = itemAt(value, index);
	if (typeof item === "number") return item;
	throw wrongType(operation, value, index, "a number", "numbers");
}

export function booleanAt(operation: string, value: Value, index: number): boolean {
	const item = itemAt(value, index);
	if (typeof item === "boolean") return item;
	throw wrongType(operation, value, index, "true or false", "true or false");
}

function wrongType(
	operation: string,
	value: Value,
	index: number,
	wanted: Wanted,
	needs: string,
): FormulaFailure {
	return (
		cellFailure(value, index, wanted) ??
		new FormulaFailure(`${operation} needs ${needs}, got ${describe(itemAt(value, index))}`)
	);
}

/** `==` for one pair of items: one type on both sides, and an empty cell equals nothing. */
export function equalAt(operation: string, left: Value, right: Value, index: number): boolean {
	const a = itemAt(left, index);
	const b = itemAt(right, index);
	if (a === null || b === null) return false;
	if (typeof a === typeof b) return a === b;
	throw (
		cellFailure(left, index, describe(b)) ??
		cellFailure(right, index, describe(a)) ??
		new FormulaFailure(
			`${operation} compares two values of one type, got ${describe(a)} and ${describe(b)}`,
		)
	);
}

/** Applies `compute` to each item of an array, or once to a single value. */
export function mapValue(value: Value, spend: Spend, compute: (index: number) => Cell): Value {
	if (!isArrayValue(value)) return compute(0) as Value;
	const length = value.items.length;
	spend(2 * length);
	return { items: Array.from({ length }, (_, index) => compute(index)) };
}

/** Applies `compute` pair by pair: a single value goes with every item, two arrays need one length. */
export function combine(
	left: Value,
	right: Value,
	spend: Spend,
	compute: (index: number) => Cell,
): Value {
	const lengths = [left, right].filter(isArrayValue).map((array) => array.items.length);
	const [length, other] = lengths;
	if (length === undefined) return compute(0) as Value;
	if (other !== undefined) checkSameLength(length, other);
	spend((1 + lengths.length) * length);
	return { items: Array.from({ length }, (_, index) => compute(index)) };
}

export function checkSameLength(first: number, second: number): void {
	if (first !== second) {
		throw new FormulaFailure(`arrays of ${first} and ${second} items cannot be combined`);
	}
}
