import type { Element, ElementContent } from "hast";
import type {
	Nodes as MdastNodes,
	Parent as MdastParent,
	Parents as MdastParents,
	Root as MdastRoot,
	PlaymdMatch,
} from "mdast";
import type { Options as RemarkRehypeOptions } from "remark-rehype";
import type { VFile } from "vfile";
import { elementData } from "../element-data.js";
import { parseInfoString } from "../info-string.js";
import { type KindEntry, kindForFence, type ResolvedPlugins } from "../plugins.js";
import type { BlockInput } from "../types.js";
import { isFenceClosed } from "./fence-closed.js";

/** What stage 4 needs from a matched node, before the tree is joined and positions are final. */
export interface MatchData {
	readonly kind: string;
	readonly layout: boolean;
	readonly closed: boolean;
	readonly input: Omit<BlockInput, "line">;
}

declare module "hast" {
	interface ElementData {
		/** Set on an element a plugin kind matched; `resolveBlocks` turns it into a block. */
		playmdMatch?: MatchData | undefined;
	}
}

declare module "mdast" {
	/** A node a plugin kind matched: made by `matchBlocks`, turned into hast by its handler. */
	interface PlaymdMatch extends MdastParent {
		type: "playmdMatch";
		match: MatchData;
		original: Nodes;
	}

	interface RootContentMap {
		playmdMatch: PlaymdMatch;
	}
}

type Handlers = NonNullable<RemarkRehypeOptions["handlers"]>;
type Handler = NonNullable<Handlers["paragraph"]>;
type HandlerState = Parameters<Handler>[0];

// Parents whose children are flow content: a node matched inside one of them is a block.
const flowParents = new Set([
	"root",
	"blockquote",
	"listItem",
	"containerDirective",
	"footnoteDefinition",
]);

/**
 * A remark transformer, run after the consumer's `remarkPlugins`: every node a plugin kind
 * matches becomes a `playmdMatch` node holding what stage 4 needs (research R4).
 */
export function matchBlocks(resolved: ResolvedPlugins) {
	return (tree: MdastRoot, file: VFile): undefined => {
		if (resolved.kinds.length === 0) return undefined;
		walk(resolved, tree, String(file.value));
		return undefined;
	};
}

/** Children first, so a match inside a match (columns inside columns) is made before its parent. */
function walk(resolved: ResolvedPlugins, parent: MdastParent, text: string): void {
	parent.children.forEach((child, index) => {
		const node = child as MdastNodes;
		if ("children" in node) walk(resolved, node, text);
		const match = matchOf(resolved, node, parent, text);
		if (!match) return;
		const replacement = {
			type: "playmdMatch",
			match,
			original: node,
			children: [],
			...(node.position ? { position: node.position } : {}),
		};
		parent.children[index] = replacement as unknown as (typeof parent.children)[number];
	});
}

function matchOf(
	resolved: ResolvedPlugins,
	node: MdastNodes,
	parent: MdastParent,
	text: string,
): MatchData | undefined {
	const display = flowParents.has(parent.type) ? "block" : "inline";
	if (node.type === "code") {
		const info = parseInfoString([node.lang, node.meta].filter(Boolean).join(" "));
		// A fence with no language stays a plain code block, as in S2.
		if (info.language === undefined) return undefined;
		const entry = kindForFence(resolved, info.language);
		if (!entry) return undefined;
		const start = node.position?.start.offset;
		const end = node.position?.end.offset;
		const written = start !== undefined && end !== undefined ? text.slice(start, end) : "";
		return makeMatch(
			entry,
			{
				source: node.value,
				language: info.language,
				attributes: info.attributes,
				malformed: info.malformed,
				display: "block",
			},
			isFenceClosed(written, resolved.fenceMarkers),
		);
	}
	if (node.type === "containerDirective") {
		const attributes = nodeAttributes(node);
		const classes = typeof attributes.class === "string" ? attributes.class : "";
		const kind = node.name || (classes.split(/[ \t\n]+/).filter(Boolean)[0] ?? "");
		const entry = resolved.byContainer.get(kind);
		if (!entry) return undefined;
		return makeMatch(entry, { source: textOf(node), attributes, display: "block" }, true);
	}
	const entry = resolved.byNode.get(node.type);
	if (!entry) return undefined;
	const attributes = nodeAttributes(node);
	const source = "value" in node && typeof node.value === "string" ? node.value : textOf(node);
	let closed = true;
	if (display === "block" && node.position) {
		const written = text.slice(node.position.start.offset ?? 0, node.position.end.offset ?? 0);
		closed = isFenceClosed(written, resolved.fenceMarkers);
	}
	return makeMatch(entry, { source, attributes, display }, closed);
}

function makeMatch(entry: KindEntry, input: Omit<BlockInput, "line">, closed: boolean): MatchData {
	return { kind: entry.kind.name, layout: typeof entry.kind.layout === "function", closed, input };
}

/**
 * A node's `attributes` object: a directive's, or one a plugin's from-markdown extension set (the
 * math plugin marks `$$` inside a paragraph with `display`). String values and `true` are kept.
 * An MDX node's `attributes` is an array, and is not read.
 */
function nodeAttributes(node: MdastNodes): Record<string, string | true> {
	const attributes: Record<string, string | true> = Object.create(null);
	const value: unknown = "attributes" in node ? node.attributes : undefined;
	if (typeof value !== "object" || value === null || Array.isArray(value)) return attributes;
	for (const [key, entry] of Object.entries(value)) {
		if (typeof entry === "string" || entry === true) attributes[key] = entry;
	}
	return attributes;
}

function textOf(node: MdastNodes): string {
	if ("value" in node && typeof node.value === "string") return node.value;
	if ("children" in node) return node.children.map((child) => textOf(child as MdastNodes)).join("");
	return "";
}

/** The handler of `playmdMatch`: a layout kind keeps the element S2 makes; a drawn kind gets one. */
function playmdMatch(
	state: HandlerState,
	node: PlaymdMatch,
	parent: MdastParents | undefined,
): Element {
	if (node.match.layout) {
		const made = state.one(node.original, parent);
		const element: Element = isElement(made)
			? made
			: {
					type: "element",
					tagName: node.match.input.display === "block" ? "div" : "span",
					properties: {},
					children: toChildren(made),
				};
		element.data = elementData({ ...element.data, playmdMatch: node.match });
		state.patch(node, element);
		return element;
	}
	const element: Element = {
		type: "element",
		tagName: node.match.input.display === "block" ? "playmd-block" : "playmd-inline",
		properties: {},
		children: [{ type: "text", value: node.match.input.source }],
		data: elementData({ playmdMatch: node.match }),
	};
	state.patch(node, element);
	return element;
}

function isElement(value: unknown): value is Element {
	return (
		typeof value === "object" && value !== null && (value as { type?: unknown }).type === "element"
	);
}

function toChildren(made: unknown): ElementContent[] {
	if (Array.isArray(made)) return made as ElementContent[];
	return made ? [made as ElementContent] : [];
}

export const matchHandlers: Handlers = { playmdMatch };
