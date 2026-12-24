// The reader's values of one document and what its blocks show for them (data-model.md
// "ParamsStore"). Plain TypeScript: the islands subscribe to it with `useSyncExternalStore`. It
// lives in memory and never writes to the document (rule 6).
import type { BoundContent } from "@playmd/core";
import { checkValue } from "../declarations/check-value.js";
import type { Parameter, ParameterValue } from "../declarations/parameter.js";
import {
	BoundDocument,
	type DocumentJson,
	defaultValues,
	type Pass,
	type Values,
} from "../document/bound-document.js";

/** What a listener follows: a parameter by its name, or a block by its id. */
export type StoreKey = string | number;
type Listener = () => void;

export class ParamsStore {
	readonly document: BoundDocument;
	readonly #parameters: ReadonlyMap<string, Parameter>;
	#live: Values;
	#committed: Values;
	/** Undefined until a value differs from its default: the page already shows the opening. */
	#pass: Pass | undefined;
	readonly #listeners = new Map<StoreKey, Set<Listener>>();
	readonly #commitListeners = new Set<Listener>();
	/** The content made for each block's present result, so React gets one object for one result. */
	readonly #contents = new Map<number, { entry: unknown; content: BoundContent | undefined }>();

	/** `previous`: the store of the text before this one, whose values are kept where allowed. */
	constructor(json: DocumentJson, previous?: ParamsStore) {
		this.document = new BoundDocument(json);
		this.#parameters = new Map(json.parameters.map((parameter) => [parameter.name, parameter]));
		const defaults = defaultValues(json.parameters);
		this.#live = previous ? this.#allowed(previous.#live) : defaults;
		this.#committed = previous ? this.#allowed(previous.#committed) : defaults;
		if (!isSame(this.#live, defaults) || !isSame(this.#committed, defaults)) {
			this.#pass = this.document.next(this.document.open(), this.#live, this.#committed);
		}
	}

	/** The parameters a `params` block declared; undefined for one that is an error box. */
	controlsOf(id: number): readonly Parameter[] | undefined {
		return this.document.controls.get(id)?.flatMap((name) => this.#parameters.get(name) ?? []);
	}

	valueOf(name: string): ParameterValue | undefined {
		return this.#live.get(name);
	}

	/** What a block shows with every parameter at its default. */
	openingOf(id: number): BoundContent | undefined {
		return this.document.contentOf(id, this.document.open());
	}

	/** What a block shows now, or undefined while that is what the page opened with. */
	resultOf(id: number): BoundContent | undefined {
		const entry = this.#pass?.get(id);
		if (!this.#pass || !entry || entry === this.document.open().get(id)) return undefined;
		let made = this.#contents.get(id);
		if (made?.entry !== entry) {
			made = { entry, content: this.document.contentOf(id, this.#pass) };
			this.#contents.set(id, made);
		}
		return made.content;
	}

	/** A control moved. False, and nothing changes, when the parameter does not allow the value. */
	set(name: string, value: unknown): boolean {
		const parameter = this.#parameters.get(name);
		if (!parameter || !checkValue(parameter, value)) return false;
		this.#change(new Map(this.#live).set(name, value), this.#committed);
		return true;
	}

	/** A control was let go: the blocks with `bind=commit` follow. */
	commit(): void {
		const before = this.#committed;
		this.#change(this.#live, this.#live);
		if (this.#committed !== before) for (const listener of this.#commitListeners) listener();
	}

	/** The values as of the last release. */
	get committed(): Values {
		return this.#committed;
	}

	/** Whether the reader has changed nothing, or taken every change back. */
	get isAtDefaults(): boolean {
		const defaults = defaultValues(this.document.parameters);
		return isSame(this.#live, defaults) && isSame(this.#committed, defaults);
	}

	/** Takes over the values of a link: a parameter it leaves out, or a wrong value, is a default. */
	restore(values: Values): void {
		const allowed = this.#allowed(values);
		this.#change(allowed, allowed);
	}

	/** Calls `listener` after each release that changed a value; not after `restore`. */
	onCommit(listener: Listener): () => void {
		this.#commitListeners.add(listener);
		return () => this.#commitListeners.delete(listener);
	}

	subscribe(key: StoreKey, listener: Listener): () => void {
		const listeners = this.#listeners.get(key) ?? new Set();
		this.#listeners.set(key, listeners.add(listener));
		return () => listeners.delete(listener);
	}

	#change(live: Values, committed: Values): void {
		if (isSame(live, this.#live) && isSame(committed, this.#committed)) return;
		const changed: StoreKey[] = [...live.keys()].filter(
			(name) => live.get(name) !== this.#live.get(name),
		);
		const before = this.#pass ?? this.document.open();
		const pass = this.document.next(before, live, committed);
		for (const { id } of this.document.blocks) {
			if (pass.get(id) !== before.get(id)) changed.push(id);
		}
		// Everything is in place before the first listener reads it.
		this.#live = live;
		this.#committed = committed;
		this.#pass = pass;
		for (const key of changed) for (const listener of this.#listeners.get(key) ?? []) listener();
	}

	#allowed(values: Values): Values {
		return new Map(
			this.document.parameters.map((parameter) => {
				const value = values.get(parameter.name);
				return [parameter.name, checkValue(parameter, value) ? value : parameter.default];
			}),
		);
	}
}

/** Both hold the same names: the parameters of one document. */
function isSame(a: Values, b: Values): boolean {
	return [...a].every(([name, value]) => b.get(name) === value);
}
