import { Lexer, type Token } from "marked";
import { isContainerOpenerLine } from "../syntax/directive-container.js";
import { hasFootnote } from "./definitions.js";
import { scanLines } from "./line-scanner.js";

/** More nesting than this is not parsed (S0 question 10, rule 4). */
export const MAX_CONTAINER_DEPTH = 8;

/** One run of the normalized text, parsed on its own (data-model.md, Block). */
export interface Block {
	readonly text: string;
	readonly start: number;
	readonly closed: boolean;
	readonly tooDeep: boolean;
	readonly kind: "container" | "flow";
}

export interface SplitResult {
	readonly blocks: readonly Block[];
	/** A link reference definition or a footnote: the caller keeps the text whole (FR-003a). */
	readonly hasDefinitions: boolean;
}

export interface SplitOptions {
	/** Find `:::` containers too, as the parser does when a plugin sets `syntax`. */
	readonly syntax?: boolean | undefined;
	/** The plugins' fence markers, such as `"$$"` (data-model.md MarkdownExtension.fenceMarkers). */
	readonly fenceMarkers?: readonly string[] | undefined;
}

/**
 * Stage 1 (ADR 0008): cut normalized text into blocks that join back to it exactly. Never
 * throws (FR-007).
 */
export function splitBlocks(text: string, options: Readonly<SplitOptions> = {}): SplitResult {
	const scan = scanLines(text, {
		isContainerOpener: options.syntax ? isContainerOpenerLine : undefined,
		maxDepth: MAX_CONTAINER_DEPTH,
		fenceMarkers: options.fenceMarkers,
	});
	const blocks: Block[] = [];
	let hasLinkDefinitions = false;
	/** Whether the last block came from `marked`, and so may still grow until a blank line. */
	let lastIsLexed = false;

	for (const region of scan.regions) {
		const regionText = text.slice(region.start, region.end);
		if (region.kind === "container") {
			blocks.push({
				text: regionText,
				start: region.start,
				closed: region.closed,
				tooDeep: region.tooDeep,
				kind: "container",
			});
			lastIsLexed = false;
			continue;
		}
		if (region.kind === "fence") {
			// A fence of a plugin's marker is one block; it ends with its closer line, so blank
			// lines after it go to the next block.
			blocks.push({
				text: regionText,
				start: region.start,
				closed: region.closed,
				tooDeep: false,
				kind: "flow",
			});
			lastIsLexed = false;
			continue;
		}
		const flow = lexFlow(regionText);
		hasLinkDefinitions ||= flow.hasLinkDefinitions;
		let start = region.start;
		for (const piece of flow.pieces) {
			blocks.push({ text: piece, start, closed: true, tooDeep: false, kind: "flow" });
			start += piece.length;
		}
		lastIsLexed = flow.pieces.length > 0;
	}

	const last = blocks.at(-1);
	// A closed container is complete; a flow block may still grow until a blank line ends it.
	if (last?.closed && last.kind === "flow" && lastIsLexed) {
		const closed = last.text.endsWith("\n\n") && !scan.fenceOpen;
		blocks[blocks.length - 1] = { ...last, closed };
	}
	return { blocks, hasDefinitions: hasLinkDefinitions || hasFootnote(text) };
}

interface Flow {
	readonly pieces: readonly string[];
	readonly hasLinkDefinitions: boolean;
}

/**
 * `marked`'s block tokens for a run of text with no container in it. A token's `raw` is used
 * only where it matches the text at that offset: `marked` rewrites a few (a bare "- " lexes to
 * "-\n"), and from the first mismatch on, the rest stays one block, so the pieces always join to
 * the input.
 */
function lexFlow(text: string): Flow {
	const lexer = new Lexer({ gfm: true });
	let tokens: Token[];
	try {
		tokens = lexer.blockTokens(text);
	} catch {
		// `marked` throws on input it cannot advance through; one block is still a correct
		// split, and the parser, not `marked`, decides what the text means.
		return { pieces: [text], hasLinkDefinitions: false };
	}

	const pieces: string[] = [];
	let leading = "";
	let offset = 0;
	for (const token of tokens) {
		if (offset >= text.length || !text.startsWith(token.raw, offset) || token.raw === "") break;
		if (token.type === "space") {
			// Blank lines belong to the block before them, as in Streamdown 2.8.1.
			if (pieces.length > 0) pieces[pieces.length - 1] += token.raw;
			else leading += token.raw;
		} else {
			pieces.push(leading + token.raw);
			leading = "";
		}
		offset += token.raw.length;
	}
	// `leading` is non-empty only while no piece exists: the text so far is blank lines.
	const rest = leading + text.slice(offset);
	if (rest !== "") pieces.push(rest);
	return {
		pieces,
		hasLinkDefinitions: Object.keys(lexer.tokens.links).length > 0,
	};
}
