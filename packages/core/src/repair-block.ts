import remend, { isWithinCodeBlock, isWithinLinkOrImageUrl, type RemendOptions } from "remend";

// Research R5: a half-typed link shows as its text (no `streamdown:` URL). remend leaves math
// alone: its `inlineKatex` would turn "it costs $5 and" into math, so the math plugin brings its
// own repair (spec 003, research R2).
const remendOptions: Readonly<RemendOptions> = {
	inlineKatex: false,
	katex: false,
	linkMode: "text-only",
};

const highlightHandler = { name: "playmd-highlight", handle: closeHighlight };

const syntaxRemendOptions: Readonly<RemendOptions> = {
	...remendOptions,
	handlers: [highlightHandler],
};

export interface RepairOptions {
	/** Close a dangling `==` too, as a plugin with `syntax` reads it (ADR 0007). */
	readonly syntax?: boolean | undefined;
	/** The plugins' repairs, run in order after remend (data-model.md MarkdownExtension.repair). */
	readonly repairs?: readonly ((text: string) => string)[] | undefined;
}

/**
 * Stage 2 (ADR 0008): close what is left dangling at the end of the one block still open, so it
 * renders as intended. Does not close a code fence; the block's `closed` flag says it is open.
 * Returns a new string and never throws (FR-011).
 */
export function repairBlock(text: string, options: Readonly<RepairOptions> = {}): string {
	let repaired = text;
	try {
		repaired = remend(text, options.syntax ? syntaxRemendOptions : remendOptions);
	} catch {
		// Repair is best-effort: unrepaired text still parses, it only shows a dangling marker.
	}
	for (const repair of options.repairs ?? []) {
		try {
			const next = repair(repaired);
			// A repair only appends: one that rewrites what was written could show text the
			// writer never wrote, so its result is ignored.
			if (typeof next === "string" && next.startsWith(repaired)) repaired = next;
		} catch {
			// Best-effort as above: a plugin's repair that throws is skipped.
		}
	}
	return repaired;
}

function runLength(text: string, start: number, char: string): number {
	let end = start;
	while (text[end] === char) end++;
	return end - start;
}

/** The index of the next backtick run of exactly `size`, or -1. */
function closingBackticks(text: string, from: number, size: number): number {
	let index = text.indexOf("`", from);
	while (index !== -1) {
		const run = runLength(text, index, "`");
		if (run === size) return index;
		index = text.indexOf("`", index + run);
	}
	return -1;
}

/**
 * `==mar` becomes `==mar==`. Only a marker on the last line is closed: a highlight cannot cross
 * a blank line, and closing one opened lines above could print a stray `==` where the parser
 * finds no pair. Markers in code, in a link URL or escaped are not counted. remend runs its own
 * handlers first, so an unclosed code span is already closed here.
 */
function closeHighlight(text: string): string {
	const newline = text.endsWith("\n") ? "\n" : "";
	const body = text.slice(0, text.length - newline.length);
	if (body === "" || /\s$/.test(body)) return text;
	const lastLineStart = body.lastIndexOf("\n") + 1;

	let markers = 0;
	let lastMarkerEnd = -1;
	let index = 0;
	while (index < body.length) {
		const char = body[index];
		if (char === "\\") {
			index += 2;
		} else if (char === "`") {
			const run = runLength(body, index, "`");
			const close = closingBackticks(body, index + run, run);
			index = close === -1 ? index + run : close + run;
		} else if (char === "=") {
			const run = runLength(body, index, "=");
			if (
				run === 2 &&
				index >= lastLineStart &&
				!isWithinCodeBlock(body, index) &&
				!isWithinLinkOrImageUrl(body, index)
			) {
				markers++;
				lastMarkerEnd = index + run;
			}
			index += run;
		} else {
			index++;
		}
	}
	// The open marker needs text after it: `a ==` is no opener.
	const opens = markers % 2 === 1 && /\S/.test(body.slice(lastMarkerEnd));
	return opens ? `${body}==${newline}` : text;
}
