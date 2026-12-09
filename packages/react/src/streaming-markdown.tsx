"use client";
// The streaming renderer (spec 002). A client module: it holds per-instance state, and the
// incomplete signal's context (block-context.ts) cannot be created in a server build
// (research R7).

import { createFile, isSyntaxOn, repairBlock, splitBlocks, toHastSync } from "@playmd/core";
import { memo, type ReactElement } from "react";
import { BlockIncompleteContext } from "./block-context.js";
import type { Options } from "./markdown.js";
import { sameOptions } from "./same-options.js";
import { toReact } from "./to-react.js";

interface StreamBlock {
	readonly text: string;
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
	const split = splitBlocks(text, { syntax });
	const blocks: readonly StreamBlock[] = split.hasDefinitions
		? wholeText(text, split.blocks.at(-1)?.closed ?? true)
		: split.blocks;
	const lastIndex = blocks.length - 1;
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
					text={index === lastIndex ? repairBlock(block.text, { syntax }) : block.text}
				/>
			))}
		</>
	);
}

function wholeText(text: string, closed: boolean): readonly StreamBlock[] {
	return text === "" ? [] : [{ text, closed }];
}

interface BlockViewProps {
	readonly incomplete: boolean;
	readonly options: Readonly<Options>;
	readonly text: string;
}

/** One block. Renders again only when its text or the shared props change (FR-022, FR-023). */
const BlockView = memo(
	function BlockView({ incomplete, options, text }: BlockViewProps): ReactElement {
		return (
			<BlockIncompleteContext.Provider value={incomplete}>
				{toReact(toHastSync({ ...options, children: text }), options.components)}
			</BlockIncompleteContext.Provider>
		);
	},
	(previous, next) =>
		previous.text === next.text &&
		previous.incomplete === next.incomplete &&
		sameOptions(previous.options, next.options),
);
