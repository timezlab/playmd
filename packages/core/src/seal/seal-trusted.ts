import type { Element, ElementContent, Properties, Root, RootContent } from "hast";
import { fromHtml } from "hast-util-from-html";
import { urlAttributes } from "html-url-attributes";

// Elements a trusted engine (KaTeX, Shiki) never needs; dropped with their subtree.
const droppedElements = new Set([
	"base",
	"embed",
	"foreignObject",
	"form",
	"iframe",
	"link",
	"meta",
	"object",
	"script",
	"style",
	"template",
]);

// Every URL-bearing property (hast names), plus `id`, which a trusted engine never emits and
// which could clobber a global.
const droppedProperties = new Set([...Object.keys(urlAttributes), "xLinkHref", "srcSet", "id"]);

const unsafeStyle = /url\(|expression\(|@import|\\|</i;

/**
 * The guard over a trusted engine's structured output (research R6). Copies the tree, dropping
 * any element, event handler, URL or style that the engine should never emit, so a future
 * engine change becomes a dropped attribute, not a hole.
 */
export function guardTrusted(tree: Root): Root {
	return { type: "root", children: guardChildren(tree.children) };
}

/** KaTeX's HTML, parsed by the same HTML5 parser on the server and in the browser. */
export function parseTrustedHtml(text: string): Root {
	return fromHtml(text, { fragment: true });
}

function guardChildren<Child extends RootContent | ElementContent>(
	children: readonly Child[],
): Child[] {
	const kept: Child[] = [];
	for (const child of children) {
		if (child.type === "text") kept.push({ type: "text", value: child.value } as Child);
		else if (child.type === "element") {
			const element = guardElement(child);
			if (element) kept.push(element as Child);
		}
		// Comments, doctypes and raw nodes are dropped.
	}
	return kept;
}

function guardElement(element: Element): Element | undefined {
	if (droppedElements.has(element.tagName)) return undefined;
	const properties: Properties = {};
	for (const [name, value] of Object.entries(element.properties)) {
		if (/^on/i.test(name) || droppedProperties.has(name)) continue;
		if (name === "style" && typeof value === "string" && unsafeStyle.test(value)) continue;
		properties[name] = Array.isArray(value) ? [...value] : value;
	}
	return {
		type: "element",
		tagName: element.tagName,
		properties,
		children: guardChildren(element.children),
	};
}
