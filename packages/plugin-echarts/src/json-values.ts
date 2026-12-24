// Reading an option that is only known to be JSON.

export type Json = Readonly<Record<string, unknown>>;

export function isObject(value: unknown): value is Json {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** One component or a list of them, as ECharts accepts both. */
export function listOf(value: unknown): readonly Json[] {
	return (Array.isArray(value) ? value : [value]).filter(isObject);
}

/** The numbers, texts and empty objects in a value: what the engine reads one by one. */
export function valuesIn(value: unknown): number {
	if (typeof value !== "object" || value === null) return 1;
	let sum = 0;
	for (const item of Object.values(value)) sum += valuesIn(item);
	return Math.max(sum, 1);
}

export function hasKey(value: unknown, name: string): boolean {
	if (typeof value !== "object" || value === null) return false;
	if (Array.isArray(value)) return value.some((item) => hasKey(item, name));
	return Object.entries(value).some(([key, item]) => key === name || hasKey(item, name));
}

export function lengthOf(list: unknown): number {
	return Array.isArray(list) ? list.length : 0;
}

/** Not `Math.max(...numbers)`, which fails on a very long list. */
export function mostOf(numbers: readonly number[]): number {
	return numbers.reduce((most, number) => Math.max(most, number), 0);
}

/** Not `toLocaleString`: the text must be the same for every reader. */
export function count(value: number): string {
	return String(value).replace(/\B(?=(?:\d{3})+$)/g, ",");
}
