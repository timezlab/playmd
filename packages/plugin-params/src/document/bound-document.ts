// A document's formulas and their results (data-model.md "BoundDocument"). The binder builds it
// from the parsed blocks, and the browser from the same data as JSON, so a page and the browser
// that takes it over run the same code (FR-021, FR-028).
import type { BoundContent } from "@playmd/core";
import type { DataSet } from "../declarations/data-set.js";
import type { Parameter, ParameterValue } from "../declarations/parameter.js";
import {
	type Budget,
	createBudget,
	documentStepsReason,
	evaluateFormula,
	type Scope,
	spendDocumentSteps,
} from "../expression/evaluate.js";
import { type ParsedFormula, parseFormula } from "../expression/parse-formula.js";
import type { DataTable } from "../expression/values.js";
import { bindingView } from "../views/binding.js";
import type { BlockView, EvaluationRun } from "../views/block-view.js";
import { drawnBodyView } from "../views/drawn-body.js";
import { metricView } from "../views/metric.js";
import { tableView } from "../views/table.js";
import { formulasOf } from "./resolve-body.js";

/** One block with formulas: exactly what crosses to the browser. */
export interface BoundBlock {
	/** The block's index among the document's blocks. */
	readonly id: number;
	readonly kind: string;
	/** The body as JSON; for a binding, the text of its formula; for `params`, its names. */
	readonly spec: unknown;
	/** Follows every move of a control; false for `bind=commit`, which waits for the release. */
	readonly live: boolean;
	readonly compare: boolean;
}

/** `DocumentBinding.document`. Its author wrote it, so the browser parses the formulas again. */
export interface DocumentJson {
	readonly parameters: readonly Parameter[];
	readonly data: readonly DataSet[];
	readonly blocks: readonly BoundBlock[];
}

export type Values = ReadonlyMap<string, ParameterValue>;

/** What one block came to in a pass. The same object as before when it was not evaluated again. */
interface Entry {
	readonly state: unknown;
	/** The values of the parameters it reads, which its state depends on. */
	readonly values: readonly (ParameterValue | undefined)[];
	readonly steps: number;
	/** The document's budget ended here or before. */
	readonly ranOut: boolean;
	/** The budget had ended before this block, so its state is the same for any value. */
	readonly startedEmpty: boolean;
}

/** The result of every block for one set of values. */
export type Pass = ReadonlyMap<number, Entry>;

interface PreparedBlock extends BoundBlock {
	readonly view: BlockView;
	/** The parameters its formulas read, sorted. */
	readonly names: readonly string[];
}

const views: ReadonlyMap<string, BlockView> = new Map<string, BlockView>([
	["binding", bindingView],
	["metric", metricView as BlockView],
	["table", tableView as BlockView],
]);

/** The defaults of a document, which every page opens with. */
export function defaultValues(parameters: readonly Parameter[]): Values {
	return new Map(parameters.map((parameter) => [parameter.name, parameter.default]));
}

export class BoundDocument {
	readonly parameters: readonly Parameter[];
	/** The names each `params` block declares, by the block's id. */
	readonly controls: ReadonlyMap<number, readonly string[]>;
	/** The blocks a pass evaluates, in document order. */
	readonly blocks: readonly BoundBlock[];
	readonly #prepared: ReadonlyMap<number, PreparedBlock>;
	readonly #data: ReadonlyMap<string, DataTable>;
	readonly #formulas = new Map<string, ParsedFormula>();
	#opening: Pass | undefined;

	constructor(json: DocumentJson) {
		this.parameters = json.parameters;
		this.#data = new Map(json.data.map((set) => [set.name, tableOf(set)]));
		const declared = new Set(json.parameters.map((parameter) => parameter.name));
		// A `params` block holds no formula: it is in the JSON for its controls only.
		const isParams = (block: BoundBlock) => block.kind === "params";
		this.controls = new Map(
			json.blocks.filter(isParams).map((block) => [block.id, block.spec as readonly string[]]),
		);
		this.blocks = json.blocks.filter((block) => !isParams(block));
		this.#prepared = new Map(
			this.blocks.map((block) => {
				const view = views.get(block.kind) ?? (drawnBodyView as BlockView);
				return [block.id, { ...block, view, names: this.#namesOf(block, declared) }];
			}),
		);
	}

	/** Every block at the defaults; made once. */
	open(): Pass {
		this.#opening ??= this.#run(undefined, defaultValues(this.parameters));
		return this.#opening;
	}

	/**
	 * Every block for new values: a block is evaluated only when a value it reads differs from the
	 * previous pass and from the opening (FR-021). Blocks with `live: false` read `committed`.
	 */
	next(previous: Pass, live: Values, committed: Values): Pass {
		return this.#run(previous, live, committed);
	}

	/** What a block shows in a pass; undefined for a block this document does not evaluate. */
	contentOf(id: number, pass: Pass): BoundContent | undefined {
		const block = this.#prepared.get(id);
		const entry = pass.get(id);
		if (!block || !entry) return undefined;
		const opening = this.open().get(id);
		const baseline = block.compare && entry !== opening ? opening?.state : undefined;
		return block.view.show(entry.state, baseline, block.compare);
	}

	/**
	 * One pass over the document on one budget (FR-011). A block that is not evaluated again
	 * still pays what it cost, so the budget ends at the same block whatever changed.
	 */
	#run(previous: Pass | undefined, live: Values, committed: Values = live): Pass {
		const budget = createBudget();
		const pass = new Map<number, Entry>();
		for (const block of this.#prepared.values()) {
			const parameters = block.live ? live : committed;
			const values = block.names.map((name) => parameters.get(name));
			const entry =
				// The opening first: back at the defaults, a block is what the page opened with.
				reuse(this.#opening?.get(block.id), values, budget) ??
				reuse(previous?.get(block.id), values, budget) ??
				this.#evaluate(block, values, { parameters, data: this.#data }, budget);
			pass.set(block.id, entry);
		}
		return pass;
	}

	#evaluate(block: PreparedBlock, values: Entry["values"], scope: Scope, budget: Budget): Entry {
		const before = budget.stepsLeft;
		let ranOut = false;
		const run: EvaluationRun = {
			evaluate: (source) => {
				const parsed = this.#parse(source);
				if (!parsed.ok) return parsed;
				const result = evaluateFormula(parsed.formula, scope, budget);
				if (result.ok) return { ...result, isRounded: parsed.formula.isRounded };
				if (result.reason === documentStepsReason) ranOut = true;
				return result;
			},
			table: (name) => this.#data.get(name),
			spendShown: (steps) => {
				// A block that compares shows each value and its default.
				if (spendDocumentSteps(budget, block.compare ? 2 * steps : steps)) return true;
				ranOut = true;
				return false;
			},
		};
		const state = block.view.evaluate(block.spec, run);
		return {
			state,
			values,
			steps: before - budget.stepsLeft,
			ranOut,
			startedEmpty: before === 0,
		};
	}

	#parse(source: string): ParsedFormula {
		let parsed = this.#formulas.get(source);
		if (!parsed) {
			parsed = parseFormula(source);
			this.#formulas.set(source, parsed);
		}
		return parsed;
	}

	#namesOf(block: BoundBlock, declared: ReadonlySet<string>): string[] {
		const sources = block.kind === "binding" ? [String(block.spec)] : formulasOf(block.spec);
		const names = new Set<string>();
		for (const source of sources) {
			const parsed = this.#parse(source);
			if (!parsed.ok) continue;
			for (const name of parsed.formula.names) if (declared.has(name)) names.add(name);
		}
		return [...names].sort();
	}
}

/** `entry` when it still holds for these values and this budget, with its steps paid. */
function reuse(
	entry: Entry | undefined,
	values: Entry["values"],
	budget: Budget,
): Entry | undefined {
	if (!entry) return undefined;
	if (entry.ranOut) return entry.startedEmpty && budget.stepsLeft === 0 ? entry : undefined;
	if (entry.steps > budget.stepsLeft) return undefined;
	if (entry.values.some((value, index) => value !== values[index])) return undefined;
	budget.stepsLeft -= entry.steps;
	return entry;
}

function tableOf(set: DataSet): DataTable {
	return {
		rows: set.columns[0]?.cells.length ?? 0,
		columns: new Map(set.columns.map((column) => [column.name, column.cells])),
	};
}
