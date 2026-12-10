import type { BlockInput, BlockKind, ParseResult, Plugin } from "@playmd/core";
import katex from "katex";
import { repairDollars } from "./repair-dollars.js";
import { mathFromMarkdownExtensions, mathSyntax } from "./syntax/syntax.js";

export interface MathPluginOptions {
	/** Longer formulas are not typeset (research R11). Default 20,000 characters. */
	readonly maxSourceLength?: number | undefined;
}

/** KaTeX's typeset HTML, made in `parse` so that a formula that does not parse is an error. */
interface MathSpec {
	readonly html: string;
}

const defaultMaxSourceLength = 20_000;
/** Formulas whose parse result each plugin instance keeps (US3 scenario 4). */
const parseCacheSize = 500;

// Research R8. `trust: false` refuses \href, \url, \htmlClass and \includegraphics: KaTeX draws
// the command's name in its error colour instead of throwing (recorded in T003).
const katexOptions = {
	throwOnError: true,
	trust: false,
	strict: "ignore",
	output: "htmlAndMathml",
	maxSize: 50,
	maxExpand: 1000,
} as const;

/**
 * KaTeX runs in `parse`, not in `draw`: only `parse` can report a formula that does not parse as
 * an `error` block with KaTeX's reason and line (FR-007). It is a pure function of the source;
 * `draw` hands its HTML to the host, which seals it. `parse` is not called while a block is
 * incomplete (FR-005), so rule 3 holds.
 */
function parseMath(input: BlockInput): ParseResult<MathSpec> {
	if (input.source.trim() === "") return { ok: true, spec: { html: "" } };
	const displayMode = input.display === "block" || input.attributes.display === true;
	try {
		return {
			ok: true,
			spec: { html: katex.renderToString(input.source, { ...katexOptions, displayMode }) },
		};
	} catch (error) {
		if (!(error instanceof katex.ParseError)) throw error;
		return { ok: false, reason: error.rawMessage, line: lineAt(input.source, error.position) };
	}
}

/** The 1-based line of `position` in `source`; the last line when KaTeX gives no position. */
function lineAt(source: string, position: number | undefined): number {
	const end = typeof position === "number" ? position : source.length;
	return source.slice(0, end).split("\n").length;
}

async function drawMath(spec: MathSpec) {
	return { format: "trusted-html", text: spec.html, engine: "katex" } as const;
}

/**
 * `parseMath` with a bounded memo: the same formula rendered again does not run KaTeX again
 * (US3 scenario 4). The result depends only on the source and the display mode.
 */
function memoizedParse(): (input: BlockInput) => ParseResult<MathSpec> {
	const cache = new Map<string, ParseResult<MathSpec>>();
	return (input) => {
		const display = input.display === "block" || input.attributes.display === true;
		const key = `${display ? "D" : "I"}${input.source}`;
		const cached = cache.get(key);
		if (cached) {
			// Refresh its place, so the cache drops the least recently used formula first.
			cache.delete(key);
			cache.set(key, cached);
			// An error's line counts within the formula, so it holds wherever the formula sits.
			return cached;
		}
		const result = parseMath(input);
		cache.set(key, result);
		if (cache.size > parseCacheSize) {
			const oldest = cache.keys().next().value;
			if (oldest !== undefined) cache.delete(oldest);
		}
		return result;
	};
}

/** Math blocks and inline math, typeset by KaTeX (contracts/public-api.md). */
export function mathPlugin(options: MathPluginOptions = {}): Plugin {
	const limits = { maxSourceLength: options.maxSourceLength ?? defaultMaxSourceLength };
	const parse = memoizedParse();
	const math: BlockKind<MathSpec> = {
		name: "math",
		match: { fence: ["math"], node: ["math"] },
		where: "both",
		limits,
		parse,
		draw: drawMath,
	};
	const mathInline: BlockKind<MathSpec> = {
		name: "math-inline",
		match: { node: ["inlineMath"] },
		where: "both",
		limits,
		parse,
		draw: drawMath,
	};
	return {
		name: "math",
		blockKinds: [math, mathInline],
		markdown: {
			micromarkExtensions: [mathSyntax],
			fromMarkdownExtensions: mathFromMarkdownExtensions,
			fenceMarkers: ["$$"],
			repair: repairDollars,
		},
	};
}
