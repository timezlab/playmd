import { type CoreOptions, toHastSync } from "@playmd/core";
import { createElement, memo, type ReactElement } from "react";
import { sameOptions } from "./same-options.js";
import { StreamingMarkdown } from "./streaming-markdown.js";
import { type Components, toReact } from "./to-react.js";

/** The props of `Markdown` and `MarkdownAsync`, named as react-markdown's `Options`. */
export interface Options extends CoreOptions {
	readonly components?: Components | null | undefined;
	/**
	 * The text is still arriving (ADR 0002). While true, the text renders block by block, the
	 * last block is repaired, and `useIsIncomplete()` is true in every block. Client-side only.
	 */
	readonly isStreaming?: boolean | null | undefined;
}

/**
 * Render markdown with synchronous plugins: a drop-in for react-markdown's default export. A
 * plain function, as react-markdown's is; the work happens in a memoized view, so a parent that
 * re-renders with equal props does not parse again (FR-027).
 */
export function Markdown(options: Readonly<Options>): ReactElement {
	return createElement(MarkdownMemo, options);
}

function MarkdownView(options: Readonly<Options>): ReactElement {
	// With `isStreaming`, a client component renders block by block; without it, the S1 path.
	if (options.isStreaming) return createElement(StreamingMarkdown, options);
	return toReact(toHastSync(options), options.components);
}

const MarkdownMemo = memo(MarkdownView, sameOptions);
