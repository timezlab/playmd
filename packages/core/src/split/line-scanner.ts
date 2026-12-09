/**
 * The line pass of stage 1 (ADR 0008). It finds what `marked`'s lexer must not cut: code fences
 * that start at column 0 to 3, and, when the syntax is on, top-level containers. Its output is
 * a list of regions that cover the text with no gap.
 */

export interface Region {
	readonly kind: "flow" | "container";
	readonly start: number;
	readonly end: number;
	/** A container whose closer has arrived and whose line has ended. */
	readonly closed: boolean;
	readonly tooDeep: boolean;
}

export interface ScanResult {
	readonly regions: readonly Region[];
	/** A code fence is still open at the end of the text. */
	readonly fenceOpen: boolean;
}

export interface ScanOptions {
	/** Whether a line opens a container: the parser's own answer (S0 question 10, rule 1). */
	readonly isContainerOpener?: ((line: string) => boolean) | undefined;
	readonly maxDepth: number;
}

export interface Fence {
	readonly marker: "`" | "~";
	readonly size: number;
}

const fenceOpenerPattern = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const fenceCloserPattern = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;
export const containerCloserPattern = /^:{3,}[ \t]*$/;

/** A line that opens a code fence, per CommonMark: a backtick fence's info has no backtick. */
export function fenceOpener(line: string): Fence | undefined {
	const match = fenceOpenerPattern.exec(line);
	if (!match) return undefined;
	const run = match[1] ?? "";
	const marker = run[0] === "`" ? "`" : "~";
	if (marker === "`" && (match[2] ?? "").includes("`")) return undefined;
	return { marker, size: run.length };
}

export function closesFence(line: string, fence: Fence): boolean {
	const match = fenceCloserPattern.exec(line);
	const run = match?.[1];
	return run !== undefined && run[0] === fence.marker && run.length >= fence.size;
}

export function scanLines(text: string, options: ScanOptions): ScanResult {
	const regions: Region[] = [];
	let fence: Fence | undefined;
	let flowStart = 0;
	let containerStart = -1;
	let depth = 0;
	let deepest = 0;
	let offset = 0;

	const pushFlow = (end: number) => {
		if (end > flowStart) {
			regions.push({ kind: "flow", start: flowStart, end, closed: true, tooDeep: false });
		}
	};

	while (offset < text.length) {
		const newline = text.indexOf("\n", offset);
		// A last line with no line ending is not classified: "```" may still become "```js",
		// and ":::" may still become "::: {.x}" (S0 question 10, rule 3).
		if (newline === -1) break;
		const line = text.slice(offset, newline);
		const lineEnd = newline + 1;

		if (fence) {
			if (closesFence(line, fence)) fence = undefined;
		} else if (options.isContainerOpener && line.startsWith(":::")) {
			// Only with the syntax on, and only at column 0 (ADR 0007, amendment). A closer
			// needs an open container; otherwise the line is text, as the parser reads it.
			if (containerCloserPattern.test(line)) {
				if (depth > 0) {
					depth--;
					if (depth === 0) {
						const tooDeep = deepest > options.maxDepth;
						regions.push({
							kind: "container",
							start: containerStart,
							end: lineEnd,
							closed: true,
							tooDeep,
						});
						flowStart = lineEnd;
					}
				}
			} else if (options.isContainerOpener(line)) {
				if (depth === 0) {
					pushFlow(offset);
					containerStart = offset;
					deepest = 0;
				}
				depth++;
				deepest = Math.max(deepest, depth);
			}
		} else {
			fence = fenceOpener(line);
		}
		offset = lineEnd;
	}

	if (depth > 0) {
		// A container still open at the end of the text runs to the end (spec, edge cases).
		regions.push({
			kind: "container",
			start: containerStart,
			end: text.length,
			closed: false,
			tooDeep: deepest > options.maxDepth,
		});
	} else {
		pushFlow(text.length);
	}
	return { regions, fenceOpen: fence !== undefined };
}
