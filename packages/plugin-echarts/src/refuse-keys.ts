// What an echarts body may not hold (spec 004 FR-010, research R5): anything that would make the
// engine load an image or a map, and keys that would reach an object's prototype when ECharts
// merges the option into its own. The body is plain JSON, so nothing in it is ever run.

/** Keys whose value ECharts would load, or that need a registered map. */
const refusedKeys = new Set(["image", "graphic", "geo", "map"]);
/** Keys that reach a prototype in a deep merge. */
const prototypeKeys = new Set(["__proto__", "constructor", "prototype"]);
const maxDepth = 64;

export interface Refusal {
	readonly path: string;
	readonly why: string;
}

/** The first thing in the option that the plugin refuses, with its path, or `undefined`. */
export function findRefusal(value: unknown, path = "", depth = 0): Refusal | undefined {
	if (depth > maxDepth) return { path, why: `is nested deeper than ${maxDepth} levels` };
	if (typeof value === "string") {
		return /^\s*image:\/\//i.test(value)
			? { path, why: "is an image:// URL, which the chart would load" }
			: undefined;
	}
	if (Array.isArray(value)) {
		for (const [index, item] of value.entries()) {
			const found = findRefusal(item, `${path}[${index}]`, depth + 1);
			if (found) return found;
		}
		return undefined;
	}
	if (typeof value !== "object" || value === null) return undefined;
	for (const [key, item] of Object.entries(value)) {
		const at = path === "" ? key : `${path}.${key}`;
		if (prototypeKeys.has(key)) return { path: at, why: "would reach an object's prototype" };
		if (refusedKeys.has(key))
			return { path: at, why: "would make the chart load an image or a map" };
		if (/url$/i.test(key)) return { path: at, why: "is a URL the chart would load" };
		const found = findRefusal(item, at, depth + 1);
		if (found) return found;
	}
	return undefined;
}
