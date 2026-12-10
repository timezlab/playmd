/**
 * The line pass of stage 1 (ADR 0008). It finds what `marked`'s lexer must not cut: code fences
 * that start at column 0 to 3, top-level fences of a plugin's marker (`$$`), which `marked`
 * does not know, and, when the syntax is on, top-level containers. Its output is a list of
 * regions that cover the text with no gap.
 */

export interface Region {
	/** `fence`: a top-level fence of a plugin's marker, one block that `marked` does not lex. */
	readonly kind: "flow" | "container" | "fence";
	readonly start: number;
	readonly end: number;
	/** A container or plugin fence whose closer has arrived and whose line has ended. */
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
	/** Fence markers plugins add, such as `"$$"` (data-model.md MarkdownExtension.fenceMarkers). */
	readonly fenceMarkers?: readonly string[] | undefined;
}

export interface Fence {
	/** The fence character: `\``, `~`, or a plugin marker's character such as `$`. */
	readonly marker: string;
	readonly size: number;
}

const fenceOpenerPattern = /^ {0,3}(`{3,}|~{3,})(.*)$/;
export const containerCloserPattern = /^:{3,}[ \t]*$/;

/**
 * A line that opens a code fence, per CommonMark: a backtick fence's info has no backtick. A
 * plugin marker (a run of one character, at least 2 long, such as `$$`) opens a fence of that
 * character with the same rule (research R2).
 */
export function fenceOpener(line: string, markers: readonly string[] = []): Fence | undefined {
	const match = fenceOpenerPattern.exec(line);
	if (match) {
		const run = match[1] ?? "";
		const marker = run[0] === "`" ? "`" : "~";
		if (marker === "`" && (match[2] ?? "").includes("`")) return undefined;
		return { marker, size: run.length };
	}
	for (const fenceMarker of markers) {
		const character = fenceMarker.charAt(0);
		const indent = /^ {0,3}/.exec(line)?.[0].length ?? 0;
		let size = 0;
		while (line.charAt(indent + size) === character) size++;
		if (size >= fenceMarker.length && !line.slice(indent + size).includes(character)) {
			return { marker: character, size };
		}
	}
	return undefined;
}

export function closesFence(line: string, fence: Fence): boolean {
	const indent = /^ {0,3}/.exec(line)?.[0].length ?? 0;
	let size = 0;
	while (line.charAt(indent + size) === fence.marker) size++;
	return size >= fence.size && /^[ \t]*$/.test(line.slice(indent + size));
}

export function scanLines(text: string, options: ScanOptions): ScanResult {
	const regions: Region[] = [];
	let fence: Fence | undefined;
	/** Where a top-level fence of a plugin marker started, or -1. */
	let markerFenceStart = -1;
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
			if (closesFence(line, fence)) {
				fence = undefined;
				if (markerFenceStart !== -1) {
					regions.push({
						kind: "fence",
						start: markerFenceStart,
						end: lineEnd,
						closed: true,
						tooDeep: false,
					});
					markerFenceStart = -1;
					flowStart = lineEnd;
				}
			}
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
			fence = fenceOpener(line, options.fenceMarkers);
			if (fence && depth === 0 && fence.marker !== "`" && fence.marker !== "~") {
				pushFlow(offset);
				markerFenceStart = offset;
			}
		}
		offset = lineEnd;
	}

	if (markerFenceStart !== -1) {
		// A plugin fence still open at the end of the text runs to the end, like a container.
		regions.push({
			kind: "fence",
			start: markerFenceStart,
			end: text.length,
			closed: false,
			tooDeep: false,
		});
	} else if (depth > 0) {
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
