"use client";
// The streaming renderer (spec 002). A client module: it holds per-instance state, and the
// incomplete signal's context (block-context.ts) cannot be created in a server build
// (research R7).

import {
	createFile,
	isSyntaxOn,
	type Plugin,
	repairBlock,
	splitBlocks,
	toHastSync,
} from "@playmd/core";
import { memo, type ReactElement } from "react";
import { BlockIncompleteContext } from "./block-context.js";
import type { Options } from "./markdown.js";
import { sameOptions } from "./same-options.js";
import { toReact } from "./to-react.js";

interface StreamBlock {
	readonly text: string;
	readonly start: number;
	readonly closed: boolean;
}

/**
 * Stages 0 to 2 for text that is still arriving: normalize, split, repair the last block. A
 * text with a link definition or a footnote stays one block, so its references resolve
 * (option D, FR-003a).
 */
export function StreamingMarkdown(options: Readonly<Options>): ReactElement {
	const text = String(createFile(options).value);
	const syntax = isSyntaxOn(options);
	const { fenceMarkers, repairs } = pluginMarkdown(options.plugins ?? []);
	const split = splitBlocks(text, { syntax, fenceMarkers });
	const blocks: readonly StreamBlock[] = split.hasDefinitions
		? wholeText(text, split.blocks.at(-1)?.closed ?? true)
		: split.blocks;
	const lastIndex = blocks.length - 1;
	// Each block's first line, so positions, lines and scopes count from the whole text.
	const lines = startLines(text, blocks);
	// What every block shares: the props less the text, so a block's memo sees only its own.
	const { children: _text, isStreaming: _streaming, ...shared } = options;

	return (
		<>
			{blocks.map((block, index) => (
				<BlockView
					// Blocks only grow at the end while streaming, so the index is a stable key.
					// biome-ignore lint/suspicious/noArrayIndexKey: see the line above.
					key={index}
					// Rule 3: every block is incomplete while the stream runs, closed or not.
					incomplete={options.isStreaming === true || !block.closed}
					options={shared}
					origin={block.start}
					originLine={lines[index] ?? 1}
					text={index === lastIndex ? repairBlock(block.text, { syntax, repairs }) : block.text}
				/>
			))}
		</>
	);
}

/** What the plugins add to stages 1 and 2: their fence markers and their repairs. */
function pluginMarkdown(plugins: readonly Plugin[]): {
	readonly fenceMarkers: readonly string[];
	readonly repairs: readonly ((text: string) => string)[];
} {
	return {
		fenceMarkers: plugins.flatMap((plugin) => plugin.markdown?.fenceMarkers ?? []),
		repairs: plugins.flatMap((plugin) => (plugin.markdown?.repair ? [plugin.markdown.repair] : [])),
	};
}

function wholeText(text: string, closed: boolean): readonly StreamBlock[] {
	return text === "" ? [] : [{ text, start: 0, closed }];
}

function startLines(text: string, blocks: readonly StreamBlock[]): number[] {
	const lines: number[] = [];
	let line = 1;
	let counted = 0;
	for (const block of blocks) {
		for (let index = counted; index < block.start; index++)
			if (text.charCodeAt(index) === 10) line++;
		counted = block.start;
		lines.push(line);
	}
	return lines;
}

interface BlockViewProps {
	readonly incomplete: boolean;
	readonly options: Readonly<Options>;
	/** Where the block starts in the whole normalized text. */
	readonly origin: number;
	readonly originLine: number;
	readonly text: string;
}

/** One block. Renders again only when its text or the shared props change (FR-022, FR-023). */
const BlockView = memo(
	function BlockView({
		incomplete,
		options,
		origin,
		originLine,
		text,
	}: BlockViewProps): ReactElement {
		const tree = toHastSync({
			...options,
			children: text,
			incomplete,
			origin: { offset: origin, line: originLine },
		});
		return (
			<BlockIncompleteContext.Provider value={incomplete}>
				{toReact(tree, options)}
			</BlockIncompleteContext.Provider>
		);
	},
	(previous, next) =>
		previous.text === next.text &&
		previous.incomplete === next.incomplete &&
		previous.origin === next.origin &&
		previous.originLine === next.originLine &&
		sameOptions(previous.options, next.options),
);
