import type { Element, Root, RootContent } from "hast";
import type { BlockData } from "../src/index.js";

// Shared by the diagram plugins' tests (spec 004): read a fixture by section, and find the
// blocks of a tree.

/** The text under one "## " heading of a fixture. */
export function section(text: string, name: string): string {
	const found = text.split(/^## /m).find((part) => part.startsWith(`${name}\n`));
	if (found === undefined) throw new Error(`no section "${name}"`);
	return found.slice(name.length + 1);
}

/** Every `playmd-block` element, in document order. */
export function blocks(tree: Root): Element[] {
	const found: Element[] = [];
	const walk = (nodes: readonly RootContent[]) => {
		for (const node of nodes) {
			if (node.type !== "element") continue;
			if (node.tagName === "playmd-block") found.push(node);
			walk(node.children);
		}
	};
	walk(tree.children);
	return found;
}

/** The block data core put on an element; throws if there is none. */
export function dataOf(element: Element | undefined): BlockData {
	const data = element?.data?.playmdBlock;
	if (data === undefined) throw new Error("no block data");
	return data;
}

/** The document line of the first line of the first fence in `text`. */
export function fenceLine(text: string, language: string): number {
	return text.split("\n").findIndex((line) => line.startsWith(`\`\`\`${language}`)) + 1;
}
