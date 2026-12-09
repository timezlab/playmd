// The one equality rule for props (research R8, data-model.md "Equality of options"). React's
// `memo` compares props with `Object.is`, which fails for the inline objects and arrays most
// call sites write (`components={{ p: P }}`, `remarkPlugins={[a]}`), so these compare their
// entries instead. Never deeper than a plugin's options object: react.dev warns against deep
// comparison of unknown depth.

// Props whose value is a record of entries: same keys, each value `Object.is`.
const recordProps = new Set(["components", "remarkRehypeOptions"]);

// Props whose value is a list: same length, each entry `Object.is`, or a `[plugin, ...options]`
// tuple compared item by item, an options object one level deep.
const listProps = new Set([
	"allowedElements",
	"disallowedElements",
	"plugins",
	"rehypePlugins",
	"remarkPlugins",
]);

/** Whether two prop objects would render the same output. Functions compare by identity. */
export function sameOptions(previous: object, next: object): boolean {
	const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
	for (const key of keys) {
		const a: unknown = Reflect.get(previous, key);
		const b: unknown = Reflect.get(next, key);
		if (Object.is(a, b)) continue;
		if (recordProps.has(key) ? sameRecord(a, b) : listProps.has(key) && sameList(a, b)) continue;
		return false;
	}
	return true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sameRecord(a: unknown, b: unknown): boolean {
	if (!isRecord(a) || !isRecord(b)) return false;
	const keys = Object.keys(a);
	if (keys.length !== Object.keys(b).length) return false;
	return keys.every((key) => Object.hasOwn(b, key) && Object.is(a[key], b[key]));
}

function sameList(a: unknown, b: unknown): boolean {
	if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
	return a.every((entry: unknown, index) => sameEntry(entry, b[index]));
}

function sameEntry(a: unknown, b: unknown): boolean {
	if (Object.is(a, b)) return true;
	if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
	return a.every((item: unknown, index) => Object.is(item, b[index]) || sameRecord(item, b[index]));
}
