// The reader's values in the hash of an address (data-model.md "URL segment"; research R8):
// `#kinetic-energy&p.speed=90`. A segment that starts with the prefix and a dot is ours; every
// other one belongs to the page and is never read, changed or moved.
import { checkValue } from "../declarations/check-value.js";
import type { Parameter, ParameterValue } from "../declarations/parameter.js";
import type { Values } from "../document/bound-document.js";

/** The segments of a hash that holds the leading `#`, or is empty. */
const segmentsOf = (hash: string) => (hash.length > 1 ? hash.slice(1).split("&") : []);

const isOwn = (segment: string, prefix: string) => segment.startsWith(`${prefix}.`);

function decode(text: string): string | undefined {
	try {
		return decodeURIComponent(text);
	} catch {
		// Not a valid encoding: a segment nobody wrote with `writeSegments`, so it is dropped.
		return undefined;
	}
}

function nameOf(segment: string, prefix: string): string | undefined {
	const name = segment.slice(prefix.length + 1);
	const end = name.indexOf("=");
	return end < 0 ? undefined : decode(name.slice(0, end));
}

/** The text as the parameter's type; `checkValue` decides whether it may be its value. */
function parseValue(parameter: Parameter, text: string): unknown {
	if (parameter.type === "text") return text;
	if (parameter.type === "select") {
		return parameter.options.find((option) => String(option) === text);
	}
	try {
		// Stricter than `Number`, which reads "" as 0 and "0x5a" as 90.
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

/** The values a hash gives; undefined when no segment of it is ours. */
export function readSegments(
	hash: string,
	prefix: string,
	parameters: readonly Parameter[],
): ReadonlyMap<string, ParameterValue> | undefined {
	const own = segmentsOf(hash).filter((segment) => isOwn(segment, prefix));
	if (own.length === 0) return undefined;
	// The last segment of a name counts, so a link that repeats one costs a single check.
	const written = new Map(own.map((segment) => [nameOf(segment, prefix), segment]));
	const values = new Map<string, ParameterValue>();
	for (const parameter of parameters) {
		const segment = written.get(parameter.name);
		const text = segment && decode(segment.slice(segment.indexOf("=") + 1));
		if (text === undefined) continue;
		const value = parseValue(parameter, text);
		if (checkValue(parameter, value)) values.set(parameter.name, value);
	}
	return values;
}

/** The hash for these values: one segment for each that differs from its default. */
export function writeSegments(
	hash: string,
	prefix: string,
	parameters: readonly Parameter[],
	values: Values,
): string {
	const own = new Map<string, string>();
	for (const { name, default: usual } of parameters) {
		const value = values.get(name);
		if (value === undefined || value === usual) continue;
		// `encodeURIComponent` throws on half of a surrogate pair, which an option may hold.
		const text = encodeURIComponent(String(value).toWellFormed());
		own.set(name, `${prefix}.${encodeURIComponent(name)}=${text}`);
	}
	const segments: string[] = [];
	for (const segment of segmentsOf(hash)) {
		if (!isOwn(segment, prefix)) {
			segments.push(segment);
			continue;
		}
		const name = nameOf(segment, prefix) ?? "";
		const written = own.get(name);
		if (written !== undefined) segments.push(written);
		own.delete(name);
	}
	segments.push(...own.values());
	return segments.length > 0 ? `#${segments.join("&")}` : "";
}

/** The first segment that is not ours, as written: what the address points to besides values. */
export function headingOf(hash: string, prefix: string): string | undefined {
	return segmentsOf(hash).find((segment) => !isOwn(segment, prefix));
}
