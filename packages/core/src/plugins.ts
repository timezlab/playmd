import type { CoreOptions } from "./types.js";

/**
 * Whether any plugin in `plugins` switches on ADR 0007's syntax. Checks each entry first: a
 * function or a `[plugin, options]` tuple is a remark plugin passed where react-markdown 5 took
 * them, a caller's programming error, so it throws (ADR 0008, amendment of 2026-12-09).
 */
export function isSyntaxOn(options: Readonly<CoreOptions>): boolean {
	let syntax = false;
	for (const plugin of options.plugins ?? []) {
		const entry: unknown = plugin;
		if (typeof entry !== "object" || entry === null || Array.isArray(entry) || !hasName(entry)) {
			throw new Error("`plugins` takes playmd plugins; pass remark plugins in `remarkPlugins`");
		}
		if (plugin.syntax === true) syntax = true;
	}
	return syntax;
}

function hasName(entry: object): boolean {
	return "name" in entry && typeof entry.name === "string";
}
