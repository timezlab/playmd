import type { Element, ElementContent, Parents, Root } from "hast";
import { elementData } from "../element-data.js";
import { canonicalJson } from "../hash.js";
import { drawsOn, type RenderHost } from "../host/create-host.js";
import type { KindEntry, ResolvedPlugins } from "../plugins.js";
import { scopeOf } from "../seal/scope.js";
import type { SealResult } from "../seal/seal.js";
import { sealLazily } from "../seal/seal-lazily.js";
import type { SealedTree } from "../seal/sealed.js";
import { defaultLightTheme, type EngineTheme, themeId } from "../theme.js";
import type { BlockInput, BlockKind, CoreOptions, ParseResult } from "../types.js";
import type { MatchData } from "./block-handlers.js";

/** What stage 4 makes of a matched block (data-model.md ResolvedBlock). */
export type ResolvedBlock =
	| {
			readonly state: "pending";
			readonly kind: string;
			readonly source: string;
			readonly display: "block" | "inline";
	  }
	| {
			readonly state: "error";
			readonly kind: string;
			readonly line: number;
			readonly reason: string;
			readonly source: string;
			readonly display: "block" | "inline";
	  }
	| {
			readonly state: "fallback";
			readonly kind: string;
			readonly source: string;
			readonly note?: string | undefined;
			readonly display: "block" | "inline";
	  }
	| ReadyBlock;

/** A block whose body passed its kind's `parse`: what a host draws. */
export interface ReadyBlock {
	readonly state: "ready";
	readonly kind: string;
	readonly spec: unknown;
	/**
	 * What the picture depends on: the cache key and the scope are made from it. The body as
	 * written, or for a bound block its evaluated spec as JSON; `input.source` is always the text.
	 */
	readonly source: string;
	/** The attributes with sorted keys, part of the cache key. */
	readonly attributesKey: string;
	/** The absolute start offset of the block in the normalized document. */
	readonly position: number;
	readonly display: "block" | "inline";
	readonly input: BlockInput;
	/** Its kind has `bind`: `spec` is plain JSON that may hold formulas, for the binder. */
	readonly bindable?: true | undefined;
}

/** What stage 4b adds to a block whose content the binder gave (spec 005 data-model.md). */
export interface BoundData {
	/** The block's index among the document's blocks, as `DocumentBinder.bind` got them. */
	readonly id: number;
	/** For a drawn kind: the block without its evaluated body, which a redraw fills in. */
	readonly drawn?: Omit<ReadyBlock, "spec" | "source"> | undefined;
}

/** What a `playmd-block` or `playmd-inline` element carries for stage 7. */
export interface BlockData {
	readonly block: ResolvedBlock;
	/** The sealed picture, when a host drew the block. */
	readonly poster?: SealedTree | undefined;
	readonly bound?: BoundData | undefined;
}

// Both declarations stay in this file: the package's types export it, so a consumer of dist/ sees them.
declare module "hast" {
	interface ElementData {
		playmdBlock?: BlockData | undefined;
	}

	interface RootData {
		/** The binder's JSON for the browser: the document has parameters (spec 005). */
		playmdDocument?: unknown;
	}
}

const tooLarge = "too large to draw";

/**
 * Stage 4 over the joined tree (research R4): each matched element becomes a block with its
 * state, and layout kinds lay out, children first. Positions and lines are counted from
 * `options.origin`. Never throws for document content (FR-007).
 */
export function resolveBlocks(
	tree: Root,
	resolved: ResolvedPlugins,
	options: Readonly<CoreOptions>,
): Root {
	if (resolved.kinds.length === 0) return tree;
	const theme = options.theme ?? options.host?.theme ?? defaultLightTheme;
	walk(tree, (element) => resolveElement(element, resolved.byName, theme, options));
	return tree;
}

/** Children first; `visit` returns the element to put in place of the one it was given. */
function walk(parent: Parents, visit: (element: Element) => Element): void {
	parent.children.forEach((child, index) => {
		if (child.type !== "element") return;
		walk(child, visit);
		parent.children[index] = visit(child);
	});
}

function resolveElement(
	element: Element,
	byName: ReadonlyMap<string, KindEntry>,
	theme: EngineTheme,
	options: Readonly<CoreOptions>,
): Element {
	const match = element.data?.playmdMatch;
	if (!match) return element;
	const { playmdMatch: _match, ...data } = element.data ?? {};
	element.data = elementData(data);
	const entry = byName.get(match.kind);
	if (!entry) return element;
	const origin = options.origin ?? { offset: 0, line: 1 };
	const input: BlockInput = {
		...match.input,
		line: (element.position?.start.line ?? 1) + origin.line - 1,
	};
	const kind = entry.kind;
	if (match.layout) return layoutElement(element, kind, input, theme, options);

	const position = (element.position?.start.offset ?? 0) + origin.offset;
	const block = resolveDrawn(kind, match, input, position, options);
	return blockElement(element, kind, block, input);
}

function resolveDrawn(
	kind: BlockKind,
	match: MatchData,
	input: BlockInput,
	position: number,
	options: Readonly<CoreOptions>,
): ResolvedBlock {
	const base = { kind: kind.name, source: input.source, display: input.display } as const;
	// Rule 3: a block of a text still arriving is never read or drawn (FR-005).
	if (options.incomplete === true) return { state: "pending", ...base };
	// A fence left open at the end of a static text: nothing more will arrive (spec, edge cases).
	if (!match.closed) return { state: "fallback", ...base };
	const max = kind.limits?.maxSourceLength;
	if (max !== undefined && input.source.length > max) {
		return { state: "fallback", ...base, note: tooLarge };
	}
	const parsed = readSafely(() => kind.parse(input));
	if (!parsed.ok) {
		return {
			state: "error",
			...base,
			line: documentLine(input, parsed.line),
			reason: parsed.reason,
		};
	}
	return {
		state: "ready",
		...base,
		spec: parsed.spec,
		attributesKey: canonicalJson(input.attributes),
		position,
		input,
		...(kind.bind ? { bindable: true } : {}),
	};
}

/** The answer of a kind's `parse` or `bind`; a throw becomes an error block (FR-007). */
export function readSafely(read: () => ParseResult<unknown>): ParseResult<unknown> {
	try {
		return read();
	} catch (error) {
		return { ok: false, reason: `the plugin failed to read this block: ${messageOf(error)}` };
	}
}

function layoutElement(
	element: Element,
	kind: BlockKind,
	input: BlockInput,
	theme: EngineTheme,
	options: Readonly<CoreOptions>,
): Element {
	if (typeof kind.layout !== "function") return element;
	const parsed = readSafely(() => kind.parse(input));
	if (!parsed.ok) {
		// While text arrives, a half-written attribute is not an error yet (FR-005).
		if (options.incomplete === true) return element;
		return blockElement(
			element,
			kind,
			{
				state: "error",
				kind: kind.name,
				source: input.source,
				display: input.display,
				line: documentLine(input, parsed.line),
				reason: parsed.reason,
			},
			input,
		);
	}
	try {
		const laid = kind.layout(parsed.spec, element.children, { theme, input, element });
		if (element.position) laid.position = element.position;
		return laid;
	} catch (error) {
		return blockElement(
			element,
			kind,
			{
				state: "error",
				kind: kind.name,
				source: input.source,
				display: input.display,
				line: input.line,
				reason: `the plugin failed to lay out this block: ${messageOf(error)}`,
			},
			input,
		);
	}
}

/** The `playmd-block` element for a state, with what to show before any script runs. */
function blockElement(
	element: Element,
	kind: BlockKind,
	block: ResolvedBlock,
	input: BlockInput,
): Element {
	const inline = block.display === "inline";
	return {
		type: "element",
		tagName: inline ? "playmd-inline" : "playmd-block",
		properties: {},
		children: presentation(kind, block, input),
		data: elementData({ ...element.data, playmdBlock: { block } }),
		...(element.position ? { position: element.position } : {}),
	};
}

/** What a block shows without a poster (contracts/public-api.md, React section). */
export function presentation(
	kind: BlockKind,
	block: ResolvedBlock,
	input: BlockInput,
): ElementContent[] {
	const inline = block.display === "inline";
	const source = sourceElement(input.source, inline);
	switch (block.state) {
		case "pending":
			return [
				el(inline ? "span" : "div", { className: ["playmd-pending"], ariaBusy: "true" }, [source]),
			];
		case "error": {
			const title = `${block.kind}, line ${block.line}: ${block.reason}`;
			if (inline) {
				return [el("span", { className: ["playmd-error"], role: "note", title }, [source])];
			}
			return [
				el("div", { className: ["playmd-error"], role: "note" }, [
					el("p", { className: ["playmd-error-title"] }, [
						el("strong", {}, [text(block.kind)]),
						text(` line ${block.line}: ${block.reason}`),
					]),
					source,
				]),
			];
		}
		case "fallback": {
			const fallback = fallbackElement(kind, input, inline);
			if (!block.note || inline) return [fallback];
			return [fallback, el("p", { className: ["playmd-note"] }, [text(block.note)])];
		}
		case "ready":
			return [
				inline
					? el("code", { className: ["playmd-drawing"] }, [text(input.source)])
					: el("pre", { className: ["playmd-drawing"] }, [el("code", {}, [text(input.source)])]),
			];
		default:
			return [source];
	}
}

/** The kind's fallback, or the source in `pre.playmd-fallback` (ADR 0008 rule 2). */
export function fallbackElement(kind: BlockKind, input: BlockInput, inline: boolean): Element {
	if (typeof kind.fallback === "function") {
		try {
			return kind.fallback(input);
		} catch {
			// A throwing fallback is a document-triggered failure of plugin code; the default
			// below still shows the source (FR-007).
		}
	}
	return inline
		? el("code", { className: ["playmd-fallback"] }, [text(input.source)])
		: el("pre", { className: ["playmd-fallback"] }, [el("code", {}, [text(input.source)])]);
}

function sourceElement(source: string, inline: boolean): Element {
	return inline ? el("code", {}, [text(source)]) : el("pre", {}, [el("code", {}, [text(source)])]);
}

/**
 * Stages 5 and 6 with a host (research R5): every ready block is drawn, sealed with its scope,
 * and carried as `poster`; a failure shows the kind's fallback. Never rejects.
 */
export async function drawBlocks(
	tree: Root,
	resolved: ResolvedPlugins,
	host: RenderHost,
	options: Readonly<CoreOptions>,
): Promise<Root> {
	const theme = options.theme ?? host.theme;
	const jobs: Promise<void>[] = [];
	walk(tree, (element) => {
		const data = element.data?.playmdBlock;
		const block = data?.block;
		const entry = block ? resolved.byName.get(block.kind) : undefined;
		if (block?.state !== "ready" || !entry) return element;
		// Stage 4b gave a bound kind its content: there is nothing to draw.
		if (data?.bound && !data.bound.drawn) return element;
		if (!drawsOn(entry.kind, host.side)) {
			// The other side draws it (Mermaid draws only in a browser): the block stays ready, so
			// stage 7 hands it to the browser's block component, and until then the page shows
			// the kind's fallback (ADR 0008).
			element.children = [fallbackElement(entry.kind, block.input, block.display === "inline")];
			return element;
		}
		jobs.push(
			drawOne(element, entry.kind, block, host, theme).catch(() => {
				// drawOne never rejects; this is a last guard so one block cannot fail the page.
				setFallback(element, entry.kind, block, "the picture could not be drawn");
			}),
		);
		return element;
	});
	await Promise.all(jobs);
	return tree;
}

async function drawOne(
	element: Element,
	kind: BlockKind,
	block: ReadyBlock,
	host: RenderHost,
	theme: EngineTheme,
): Promise<void> {
	const sealed = await drawAndSeal(host, kind, block, theme);
	if (!sealed.ok && sealed.invalid) {
		setBlock(element, kind, errorBlock(block, sealed.reason, sealed.invalid.line), block.input);
		return;
	}
	if (!sealed.ok) {
		setFallback(element, kind, block, undefined);
		return;
	}
	element.data = elementData({
		...element.data,
		playmdBlock: { ...element.data?.playmdBlock, block, poster: sealed.tree },
	});
	element.children = [...sealed.tree.children] as ElementContent[];
}

/** Gives an element another state, and what that state shows; stage 4b's part is kept. */
export function setBlock(
	element: Element,
	kind: BlockKind,
	block: ResolvedBlock,
	input: BlockInput,
	bound: BoundData | undefined = element.data?.playmdBlock?.bound,
): void {
	element.data = elementData({
		...element.data,
		playmdBlock: { block, ...(bound ? { bound } : {}) },
	});
	element.children = presentation(kind, block, input);
}

/**
 * Stages 5 and 6 for one ready block: draw through the host, then seal with the block's scope,
 * loading the format's sealer on first use (spec 004 research R1).
 * The one path both `toHast` and the browser's block component use, so both derive the same
 * scope (FR-015). Never rejects.
 */
export async function drawAndSeal(
	host: RenderHost,
	kind: BlockKind,
	block: ReadyBlock,
	theme: EngineTheme = host.theme,
): Promise<SealResult> {
	const drawn = await host.draw(kind, block, theme);
	if (!drawn.ok) return drawn;
	return sealLazily(drawn.poster, {
		scope: scopeOf({ source: block.source, themeId: themeId(theme), position: block.position }),
	});
}

/**
 * The error block for a ready block whose binder or draw found its text wrong (spec 004 research
 * R2, spec 005 data-model.md).
 */
export function errorBlock(
	block: ReadyBlock,
	reason: string,
	line: number | undefined,
): ResolvedBlock {
	return {
		state: "error",
		kind: block.kind,
		source: block.input.source,
		display: block.display,
		line: documentLine(block.input, line),
		reason,
	};
}

/**
 * What a ready block shows when its draw in the browser found its text wrong: the same error
 * box as a `parse` failure (spec 004, contracts/public-api.md).
 */
export function invalidContent(
	kind: BlockKind,
	block: ReadyBlock,
	invalid: { readonly reason: string; readonly line?: number | undefined },
): ElementContent[] {
	return presentation(kind, errorBlock(block, invalid.reason, invalid.line), block.input);
}

export function setFallback(
	element: Element,
	kind: BlockKind,
	block: ReadyBlock,
	note: string | undefined,
): void {
	const fallback: ResolvedBlock = {
		state: "fallback",
		kind: block.kind,
		source: block.input.source,
		display: block.display,
		note,
	};
	setBlock(element, kind, fallback, block.input);
}

function el(
	tagName: string,
	properties: Element["properties"],
	children: ElementContent[],
): Element {
	return { type: "element", tagName, properties, children };
}

function text(value: string): ElementContent {
	return { type: "text", value };
}

/**
 * A body line a kind reported, as a document line. A block's body starts on the line after its
 * opener (a fence or `:::`); an inline node's body is on its own line. No body line: the
 * block's first line.
 */
function documentLine(input: BlockInput, bodyLine: number | undefined): number {
	if (bodyLine === undefined || bodyLine < 1) return input.line;
	return input.line + bodyLine - (input.display === "block" ? 0 : 1);
}

export function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
