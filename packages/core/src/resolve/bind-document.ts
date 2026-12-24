import type { Element, ElementContent, Parents, Root } from "hast";
import { canonicalJson } from "../hash.js";
import type { ResolvedPlugins } from "../plugins.js";
import type { BlockKind, BoundContent, CoreOptions, DocumentBinding } from "../types.js";
import {
	type BlockData,
	errorBlock,
	messageOf,
	type ReadyBlock,
	type ResolvedBlock,
	readSafely,
	setBlock,
	setFallback,
} from "./resolve-blocks.js";

interface Place {
	readonly parent: Parents;
	readonly element: Element;
	readonly data: BlockData;
}

/**
 * Stage 4b (spec 005 research R5): the binder sees every block of the document at once and gives
 * each bound one its content with every parameter at its default, so a server, `toHast` and a
 * browser start from the same page. Never on a text still arriving (rule 3); a tree that is
 * already bound is left alone.
 */
export function bindDocument(
	tree: Root,
	resolved: ResolvedPlugins,
	options: Readonly<CoreOptions>,
): Root {
	// Without a kind that takes its content or its body from a binder there is nothing to do.
	if (!resolved.kinds.some(({ kind }) => kind.bound || kind.bind)) return tree;
	const places = findBlocks(tree, []);
	if (places.length === 0 || places.some((place) => place.data.bound)) return tree;
	const kindOf = (block: ResolvedBlock) => resolved.byName.get(block.kind)?.kind;

	const literal: Place[] = [];
	if (options.incomplete === true) {
		// A formula in a sentence is not a block a reader waits for: until the end it is text.
		showAsText(
			places.filter(({ data: { block } }) => block.display === "inline" && kindOf(block)?.bound),
		);
		return tree;
	}

	let binding: DocumentBinding | undefined;
	let reason = "the plugin gave this block no content";
	try {
		binding = resolved.binder?.bind(places.map((place) => place.data.block));
	} catch (error) {
		binding = { blocks: new Map() };
		reason = `the plugin failed to evaluate this document: ${messageOf(error)}`;
	}
	places.forEach((place, id) => {
		const block = place.data.block;
		const kind = kindOf(block);
		if (block.state !== "ready" || !kind || !(kind.bound || kind.bind)) return;
		if (!binding) {
			setFallback(place.element, kind, block, "needs a plugin that evaluates formulas");
			return;
		}
		const content: BoundContent = binding.blocks.get(block) ?? { state: "error", reason };
		if (content.state === "literal") literal.push(place);
		else setContent(place.element, kind, block, content, id);
	});
	showAsText(literal);
	if (binding?.document !== undefined) {
		tree.data = { ...tree.data, playmdDocument: binding.document };
	}
	return tree;
}

/** Every block, in document order. A block holds no other block. */
function findBlocks(parent: Parents, places: Place[]): Place[] {
	for (const element of parent.children) {
		if (element.type !== "element") continue;
		const data = element.data?.playmdBlock;
		if (data) places.push({ parent, element, data });
		else findBlocks(element, places);
	}
	return places;
}

function setContent(
	element: Element,
	kind: BlockKind,
	block: ReadyBlock,
	content: Exclude<BoundContent, { state: "literal" }>,
	id: number,
): void {
	const { spec: _spec, source: _source, ...drawn } = block;
	let next: ResolvedBlock = block;
	if (content.state === "error") next = errorBlock(block, content.reason, content.line);
	else if (content.state === "body") {
		const made = readSafely(
			() => kind.bind?.(content.body) ?? { ok: false, reason: "its kind has no `bind`" },
		);
		next = made.ok
			? { ...block, spec: made.spec, source: canonicalJson(made.spec) }
			: errorBlock(block, made.reason, made.line);
	}
	setBlock(element, kind, next, block.input, kind.bind ? { id, drawn } : { id });
	if (content.state === "content") element.children = content.children;
}

/** Puts each block's own text in its place, joined with the text beside it. */
function showAsText(places: readonly Place[]): void {
	const texts = new Map<unknown, string>(
		places.map(({ element, data }) => [element, data.block.source]),
	);
	for (const parent of new Set(places.map((place) => place.parent))) {
		const children: ElementContent[] = [];
		for (const child of parent.children as ElementContent[]) {
			const text = texts.get(child) ?? (child.type === "text" ? child.value : undefined);
			const last = children.at(-1);
			if (text === undefined) children.push(child);
			else if (last?.type === "text") last.value += text;
			// A new node: the one in the tree may be a caller's.
			else children.push({ type: "text", value: text });
		}
		parent.children = children;
	}
}
