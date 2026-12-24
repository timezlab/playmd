// Tokens to a syntax tree. The tree has no node for assignment, member access, an index or a
// call on a value, so no formula can ask for one (ADR 0003).
import { limitText, MAX_FORMULA_DEPTH, MAX_FORMULA_LENGTH } from "../limits.js";
import { functions } from "./functions.js";
import { type Token, tokenize, unexpected } from "./tokenize.js";

export type FormulaNode =
	| { readonly type: "number"; readonly value: number }
	| { readonly type: "text"; readonly value: string }
	| { readonly type: "boolean"; readonly value: boolean }
	| { readonly type: "name"; readonly name: string }
	| { readonly type: "unary"; readonly operator: "-" | "!"; readonly operand: FormulaNode }
	| {
			readonly type: "binary";
			readonly operator: BinaryOperator;
			readonly left: FormulaNode;
			readonly right: FormulaNode;
	  }
	| {
			readonly type: "conditional";
			readonly test: FormulaNode;
			readonly yes: FormulaNode;
			readonly no: FormulaNode;
	  }
	| { readonly type: "call"; readonly name: string; readonly args: readonly FormulaNode[] };

export type BinaryOperator =
	| "||"
	| "&&"
	| "=="
	| "!="
	| "<"
	| "<="
	| ">"
	| ">="
	| "+"
	| "-"
	| "*"
	| "/"
	| "%";

/** A formula that parsed (data-model.md Formula). */
export interface Formula {
	readonly source: string;
	readonly tree: FormulaNode;
	/** The parameters and data blocks it reads. */
	readonly names: ReadonlySet<string>;
	/** Its last step rounds, so its result is shown with all its digits. */
	readonly isRounded: boolean;
}

export type ParsedFormula =
	| { readonly ok: true; readonly formula: Formula }
	| { readonly ok: false; readonly reason: string };

/** Binary operators from the loosest to the tightest; each level is left-associative. */
const levels: readonly (readonly BinaryOperator[])[] = [
	["||"],
	["&&"],
	["==", "!="],
	["<", "<=", ">", ">="],
	["+", "-"],
	["*", "/", "%"],
];

const roundingFunctions = new Set(["round", "floor", "ceil"]);

/** A failed parse on its way to `parseFormula`. */
class SyntaxFailure extends Error {}

export function parseFormula(source: string): ParsedFormula {
	if (source.length > MAX_FORMULA_LENGTH) {
		return {
			ok: false,
			reason: `the formula is longer than ${limitText(MAX_FORMULA_LENGTH)} characters`,
		};
	}
	const read = tokenize(source);
	if (!read.ok) return read;
	if (read.tokens.length === 0) return { ok: false, reason: "the formula is empty" };
	try {
		const parser = new Parser(read.tokens);
		const tree = parser.parseAll();
		return {
			ok: true,
			formula: { source, tree, names: parser.names, isRounded: endsInRounding(tree) },
		};
	} catch (error) {
		if (error instanceof SyntaxFailure) return { ok: false, reason: error.message };
		throw error;
	}
}

function endsInRounding(node: FormulaNode): boolean {
	if (node.type === "call") return roundingFunctions.has(node.name);
	return node.type === "conditional" && endsInRounding(node.yes) && endsInRounding(node.no);
}

class Parser {
	readonly names = new Set<string>();
	readonly #tokens: readonly Token[];
	#next = 0;
	#depth = 0;

	constructor(tokens: readonly Token[]) {
		this.#tokens = tokens;
	}

	parseAll(): FormulaNode {
		const tree = this.#conditional();
		const rest = this.#tokens[this.#next];
		if (rest) throw this.#unexpectedToken(rest);
		return tree;
	}

	/** Runs `parse` one level deeper, so no input can overflow the stack here or in the walk. */
	#nested<Result>(parse: () => Result): Result {
		if (this.#depth >= MAX_FORMULA_DEPTH) {
			throw new SyntaxFailure(
				`the formula is nested more than ${limitText(MAX_FORMULA_DEPTH)} levels deep`,
			);
		}
		this.#depth++;
		const result = parse();
		this.#depth--;
		return result;
	}

	#conditional(): FormulaNode {
		const test = this.#binary(0);
		if (!this.#take("?")) return test;
		return this.#nested(() => {
			const yes = this.#conditional();
			this.#expect(":");
			return { type: "conditional", test, yes, no: this.#conditional() };
		});
	}

	#binary(level: number): FormulaNode {
		const operators = levels[level];
		if (!operators) return this.#unary();
		let left = this.#binary(level + 1);
		for (;;) {
			const operator = operators.find((symbol) => this.#take(symbol));
			if (!operator) return left;
			left = { type: "binary", operator, left, right: this.#binary(level + 1) };
		}
	}

	#unary(): FormulaNode {
		for (const operator of ["-", "!"] as const) {
			if (this.#take(operator)) {
				return this.#nested(() => ({ type: "unary", operator, operand: this.#unary() }));
			}
		}
		return this.#primary();
	}

	#primary(): FormulaNode {
		const token = this.#tokens[this.#next];
		if (!token) throw new SyntaxFailure("the formula ends too early");
		this.#next++;
		switch (token.type) {
			case "number":
				return { type: "number", value: token.value };
			case "text":
				return { type: "text", value: token.value };
			case "name":
				return this.#name(token.value);
			default:
				break;
		}
		if (token.value !== "(") throw this.#unexpectedToken(token);
		return this.#nested(() => {
			const inner = this.#conditional();
			this.#expect(")");
			return inner;
		});
	}

	#name(name: string): FormulaNode {
		if (name === "true" || name === "false") return { type: "boolean", value: name === "true" };
		if (this.#take("(")) return this.#nested(() => this.#call(name));
		if (functions.has(name)) {
			throw new SyntaxFailure(`"${name}" is a function; write ${name}(...)`);
		}
		this.names.add(name);
		return { type: "name", name };
	}

	#call(name: string): FormulaNode {
		const definition = functions.get(name);
		if (!definition) throw new SyntaxFailure(`unknown function "${name}"`);
		const args: FormulaNode[] = [];
		if (!this.#take(")")) {
			do args.push(this.#conditional());
			while (this.#take(","));
			this.#expect(")");
		}
		const { minArguments: min, maxArguments: max } = definition;
		if (args.length < min || args.length > max) {
			throw new SyntaxFailure(`${name} takes ${arityText(min, max)}, got ${args.length}`);
		}
		return { type: "call", name, args };
	}

	#take(symbol: string): boolean {
		const token = this.#tokens[this.#next];
		if (token?.type !== "symbol" || token.value !== symbol) return false;
		this.#next++;
		return true;
	}

	#expect(symbol: string): void {
		if (this.#take(symbol)) return;
		const token = this.#tokens[this.#next];
		throw token
			? this.#unexpectedToken(token)
			: new SyntaxFailure(`expected "${symbol}" before the end of the formula`);
	}

	#unexpectedToken(token: Token): SyntaxFailure {
		const before = this.#tokens[this.#tokens.indexOf(token) - 1];
		const isPower = token.value === "*" && before?.value === "*" && before.at === token.at - 1;
		const shown = token.type === "text" ? `text ${token.value}` : String(token.value);
		return new SyntaxFailure(unexpected(shown, token.at, isPower ? "use pow(x, y)" : undefined));
	}
}

function arityText(min: number, max: number): string {
	const plural = (count: number) => (count === 1 ? "argument" : "arguments");
	if (max === Number.POSITIVE_INFINITY) return `at least ${min} ${plural(min)}`;
	if (min === max) return `${min} ${plural(min)}`;
	return `${min} ${max - min === 1 ? "or" : "to"} ${max} arguments`;
}
