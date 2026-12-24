// Formulas inside a JSON body: `{ "$": "speed * 2" }` in the place of a value (FR-015).

/** Deeper than any chart option; a body nested further is refused, not walked. */
const maxDepth = 64;

export interface FormulaObject {
	readonly $: string;
}

/** A formula in a body whose shape `findBodyProblem` has passed. */
export function isFormulaObject(value: unknown): value is FormulaObject {
	return typeof value === "object" && value !== null && Object.hasOwn(value, "$");
}

/** `series[0].data`, from the path so far and the next key or index. */
function step(path: string, key: string | number): string {
	if (typeof key === "number") return `${path}[${key}]`;
	return path === "" ? key : `${path}.${key}`;
}

function entriesOf(value: object): (readonly [string | number, unknown])[] {
	return Array.isArray(value) ? [...value.entries()] : Object.entries(value);
}

/**
 * The first thing wrong with the formulas of a body as written, with its place, or undefined. A
 * key named `$` is always a formula: with another key beside it, or a value that is not text, it
 * is a mistake and never data.
 */
export function findBodyProblem(value: unknown, path = "", depth = 0): string | undefined {
	if (typeof value !== "object" || value === null) return undefined;
	const at = path === "" ? "the body" : path;
	if (depth > maxDepth) return `${at} is nested deeper than ${maxDepth} levels`;
	if (isFormulaObject(value)) {
		if (typeof value.$ === "string" && Object.keys(value).length === 1) return undefined;
		return `${at}: a formula is {"$": "text"}, with no other key`;
	}
	for (const [key, item] of entriesOf(value)) {
		const problem = findBodyProblem(item, step(path, key), depth + 1);
		if (problem) return problem;
	}
	return undefined;
}

/** The text of every formula in a body. */
export function formulasOf(value: unknown): string[] {
	if (typeof value !== "object" || value === null) return [];
	if (isFormulaObject(value)) return [value.$];
	return entriesOf(value).flatMap(([, item]) => formulasOf(item));
}

export type ResolvedBody =
	| { readonly ok: true; readonly value: unknown }
	| { readonly ok: false; readonly reason: string };

/**
 * The body with every formula replaced by what `evaluate` gives for it, as plain JSON, or the
 * first formula that failed with its place: `series[0].data: unknown name "rat"`.
 */
export function resolveBody(
	value: unknown,
	evaluate: (formula: string) => ResolvedBody,
	path = "",
): ResolvedBody {
	if (typeof value !== "object" || value === null) return { ok: true, value };
	if (isFormulaObject(value)) {
		const result = evaluate(value.$);
		return result.ok ? result : { ok: false, reason: `${path || "the body"}: ${result.reason}` };
	}
	const entries: [string | number, unknown][] = [];
	for (const [key, item] of entriesOf(value)) {
		const resolved = resolveBody(item, evaluate, step(path, key));
		if (!resolved.ok) return resolved;
		entries.push([key, resolved.value]);
	}
	// `fromEntries` defines the keys, so a `__proto__` in the body stays a plain key.
	return {
		ok: true,
		value: Array.isArray(value) ? entries.map(([, item]) => item) : Object.fromEntries(entries),
	};
}
