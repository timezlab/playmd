// Ported from react-markdown 10.1.0, lib/index.js at commit f9ca66e
// (https://github.com/remarkjs/react-markdown): the `Options`, `AllowElement` and `UrlTransform`
// typedefs, as TypeScript, without the React-only fields (`components`, `fallback`), which live
// in @playmd/react. `BlockKind` and `Plugin` are playmd's own.
//
// The MIT License (MIT)
//
// Copyright (c) Espen Hovlandsdal
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.

import type { Element, ElementContent, Parents, Root } from "hast";
import type { Options as RemarkRehypeOptions } from "remark-rehype";
import type { Data, PluggableList } from "unified";
import type { RenderHost } from "./host/create-host.js";
import type { ReadyBlock, ResolvedBlock } from "./resolve/resolve-blocks.js";
import type { EngineTheme } from "./theme.js";

/** Decide whether to keep an element; runs after `allowedElements` / `disallowedElements`. */
export type AllowElement = (
	element: Readonly<Element>,
	index: number,
	parent: Readonly<Parents> | undefined,
) => boolean | null | undefined;

/** Rewrite a URL attribute; `null` or `undefined` removes it. */
export type UrlTransform = (
	url: string,
	key: string,
	node: Readonly<Element>,
) => string | null | undefined;

/** The options of the markdown-to-hast step, named and typed as react-markdown's. */
export interface CoreOptions {
	readonly allowElement?: AllowElement | null | undefined;
	readonly allowedElements?: ReadonlyArray<string> | null | undefined;
	readonly children?: string | null | undefined;
	readonly disallowedElements?: ReadonlyArray<string> | null | undefined;
	/** playmd plugins (ADR 0002). A plugin with `syntax` switches on ADR 0007's syntax. */
	readonly plugins?: ReadonlyArray<Plugin> | null | undefined;
	readonly rehypePlugins?: PluggableList | null | undefined;
	readonly remarkPlugins?: PluggableList | null | undefined;
	readonly remarkRehypeOptions?: Readonly<RemarkRehypeOptions> | null | undefined;
	readonly skipHtml?: boolean | null | undefined;
	readonly unwrapDisallowed?: boolean | null | undefined;
	readonly urlTransform?: UrlTransform | null | undefined;
	/** Colours and fonts the plugins read (FR-022). Default: `defaultLightTheme`. */
	readonly theme?: EngineTheme | null | undefined;
	/** With a host, `toHast` draws and seals every ready block (stages 5 and 6). */
	readonly host?: RenderHost | null | undefined;
	/** The text is still arriving: every matched block is pending (rule 3, FR-005). */
	readonly incomplete?: boolean | null | undefined;
	/**
	 * Where this text starts in the whole document, when it is one block of a longer text (the
	 * streaming renderer). Positions, lines and scopes are counted from it.
	 */
	readonly origin?: { readonly offset: number; readonly line: number } | null | undefined;
}

/** Where a kind can be drawn (ADR 0008 rule 2). */
export type Where = "server" | "browser" | "both";

/**
 * What a kind matches: code fence languages (`"*"` for any language the kind accepts), container
 * kinds, and mdast node types (data-model.md BlockMatch). At least one is set: the math kind
 * takes both the `math` fence and the `math` node of a `$` block.
 */
export interface BlockMatch {
	readonly fence?: readonly string[] | "*" | undefined;
	readonly container?: readonly string[] | undefined;
	readonly node?: readonly string[] | undefined;
}

/** What `parse` and `fallback` receive (data-model.md BlockInput). */
export interface BlockInput {
	/** The body: fence content, container text, or node value. */
	readonly source: string;
	/** A fence's language, the first word of its info string. */
	readonly language?: string | undefined;
	/** Parsed attributes; `true` is a bare flag (ADR 0010). None of them reaches the page. */
	readonly attributes: Readonly<Record<string, string | true>>;
	/** Why the info string's attribute list was ignored, if it was malformed. */
	readonly malformed?: string | undefined;
	readonly display: "block" | "inline";
	/** 1-based line of the block's first line in the whole document. */
	readonly line: number;
}

/**
 * `parse`'s answer (data-model.md ParseResult). `line` is a line of the body, 1-based: for a fenced
 * block, line 1 is the line after the opening fence.
 */
export type ParseResult<Spec> =
	| { readonly ok: true; readonly spec: Spec }
	| { readonly ok: false; readonly reason: string; readonly line?: number | undefined };

/** A drawing before stage 6 (data-model.md Poster). */
export type Poster =
	| { readonly format: "svg"; readonly text: string }
	| { readonly format: "trusted-html"; readonly text: string; readonly engine: string }
	| { readonly format: "trusted-hast"; readonly tree: Root; readonly engine: string };

/**
 * What `draw` returns when the document's text is wrong, not the engine (spec 004 research R2,
 * data-model.md InvalidSource): shown as the same error box as a `parse` failure.
 */
export interface InvalidSource {
	readonly format: "invalid";
	/** The engine's message; shown as text, never as markup. */
	readonly reason: string;
	/** 1-based line of the body, as in `ParseResult`. */
	readonly line?: number | undefined;
}

/** What `draw` receives besides the spec. */
export interface DrawContext {
	readonly theme: EngineTheme;
	readonly side: "server" | "browser";
	readonly input: BlockInput;
}

/** What `layout` receives besides the spec and the children. */
export interface LayoutContext {
	readonly theme: EngineTheme;
	readonly input: BlockInput;
	/** The element core made for the node before layout (a `div`, `span` or `mark`). */
	readonly element: Readonly<Element>;
}

interface BlockKindBase<Spec> {
	/** Unique across all plugins (FR-003); shown in the error box. */
	readonly name: string;
	readonly match: BlockMatch;
	/** Ignored for a `layout` kind, which runs in stage 4 everywhere. */
	readonly where?: Where | undefined;
	/** Pure: no draw, fetch or run (FR-002). A throw becomes an error block (FR-007). */
	parse(input: BlockInput): ParseResult<Spec>;
	/** What shows where the kind cannot be drawn. Default: the source in `pre.playmd-fallback`. */
	fallback?(input: BlockInput): Element;
	readonly limits?: { readonly maxSourceLength?: number | undefined } | undefined;
}

/** A kind drawn in stage 5 through a host, then sealed (data-model.md BlockKind). */
export interface DrawnBlockKind<Spec = unknown> extends BlockKindBase<Spec> {
	/**
	 * A poster, or `InvalidSource` when the engine finds the text wrong. A throw or a rejection
	 * means the engine failed: the block shows its fallback.
	 */
	draw(spec: Spec, context: DrawContext): Promise<Poster | InvalidSource>;
	/**
	 * Set on a kind whose body may hold formulas (spec 005 research R5). `parse` then gives plain
	 * JSON, the binder replaces its formulas, and `bind` checks the values and makes the spec
	 * `draw` receives.
	 */
	bind?(body: BoundBody): ParseResult<unknown>;
	readonly layout?: undefined;
	readonly bound?: undefined;
}

/** A kind laid out in stage 4, synchronously, from hast core already made. */
export interface LayoutBlockKind<Spec = unknown> extends BlockKindBase<Spec> {
	layout(spec: Spec, children: ElementContent[], context: LayoutContext): Element;
	readonly draw?: undefined;
	readonly bind?: undefined;
	readonly bound?: undefined;
}

/** A kind whose content comes from the binder in stage 4b. Its plugin must have a `binder`. */
export interface BoundBlockKind<Spec = unknown> extends BlockKindBase<Spec> {
	readonly bound: true;
	/** Never set beside `bound`: `resolvePlugins` throws. Typed so that a copy of a kind still fits. */
	readonly draw?: DrawnBlockKind["draw"] | undefined;
	readonly layout?: LayoutBlockKind["layout"] | undefined;
	readonly bind?: undefined;
}

/** The body of a drawn block after its formulas were evaluated. */
export interface BoundBody {
	/** The spec of `parse` with every formula replaced by its value. */
	readonly value: unknown;
	/** The block has `compare=baseline`. */
	readonly compare: boolean;
	/** `value` with every parameter at its default; absent when nothing differs. */
	readonly baseline?: unknown;
}

/** What one bound block shows (data-model.md "Stage 4b: bind"). */
export type BoundContent =
	| { readonly state: "content"; readonly children: ElementContent[] }
	| { readonly state: "body"; readonly body: BoundBody }
	| { readonly state: "error"; readonly reason: string; readonly line?: number | undefined }
	/** The block's own text, as if the plugin were not there. */
	| { readonly state: "literal" };

export interface DocumentBinding {
	/** What each bound block shows with every parameter at its default. */
	readonly blocks: ReadonlyMap<ReadyBlock, BoundContent>;
	/** Plain JSON for the browser; absent when the document declares no parameter. */
	readonly document?: unknown;
}

/** Evaluates a document's bound blocks. Pure and synchronous; a throw makes each an error box. */
export interface DocumentBinder {
	/**
	 * `blocks` holds every matched block in document order, failed ones too. A block's index in it
	 * is its id for the rest of the pipeline (`BoundData.id`).
	 */
	bind(blocks: readonly ResolvedBlock[]): DocumentBinding;
}

/**
 * One kind of block a plugin adds (ADR 0002, ADR 0008 rule 2, data-model.md BlockKind). It has
 * exactly one of `draw`, `layout` and `bound`; `resolvePlugins` checks this at setup. The methods
 * are declared as methods, so a kind with its own `Spec` is still a `BlockKind<unknown>`.
 */
export type BlockKind<Spec = unknown> =
	| DrawnBlockKind<Spec>
	| LayoutBlockKind<Spec>
	| BoundBlockKind<Spec>;

type MarkdownExtensionList = NonNullable<Data["micromarkExtensions"]>;
type FromMarkdownExtensionList = NonNullable<Data["fromMarkdownExtensions"]>;

/** The syntax a plugin brings (data-model.md MarkdownExtension). */
export interface MarkdownExtension {
	readonly micromarkExtensions?: Readonly<MarkdownExtensionList> | undefined;
	readonly fromMarkdownExtensions?: Readonly<FromMarkdownExtensionList> | undefined;
	/** Fence markers such as `"$$"`: a run of one character, at least 2 long. */
	readonly fenceMarkers?: readonly string[] | undefined;
	/** Runs after `remend` on the last open block. It may only append to its input. */
	readonly repair?: ((text: string) => string) | undefined;
}

/** A playmd plugin: a named set of block kinds, and the syntax it needs. */
export interface Plugin {
	readonly name: string;
	readonly blockKinds: readonly BlockKind[];
	/** Switch on fenced divs (`:::`), bracketed spans (`[x]{.y}`) and `==x==` (ADR 0007). */
	readonly syntax?: boolean | undefined;
	readonly markdown?: MarkdownExtension | undefined;
	/** Evaluates the document's bound blocks. At most one plugin in `plugins` has it. */
	readonly binder?: DocumentBinder | undefined;
}
