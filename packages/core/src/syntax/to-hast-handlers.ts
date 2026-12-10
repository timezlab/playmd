import type { Element } from "hast";
import type { Highlight } from "mdast";
import type { ContainerDirective, TextDirective } from "mdast-util-directive";
import type { Options as RemarkRehypeOptions } from "remark-rehype";
import { elementData } from "../element-data.js";

/** What a container leaves for plugins on its `div` (data-model.md, Container node). */
export interface ContainerData {
	/** The bare word after the colons, or else the first class; empty when neither is given. */
	readonly kind: string;
	/** The attributes as written, for a plugin to read; none of them reaches `properties`. */
	readonly attributes: Readonly<Record<string, string>>;
}

declare module "hast" {
	interface ElementData {
		playmd?: ContainerData | undefined;
	}
}

type Handlers = NonNullable<RemarkRehypeOptions["handlers"]>;
type Handler = NonNullable<Handlers["paragraph"]>;
type HandlerState = Parameters<Handler>[0];

const paletteColors = new Set(["red", "orange", "yellow", "green", "blue", "purple", "gray"]);

function definedAttributes(node: ContainerDirective | TextDirective): Record<string, string> {
	const attributes: Record<string, string> = {};
	for (const [key, value] of Object.entries(node.attributes ?? {})) {
		if (typeof value === "string") attributes[key] = value;
	}
	return attributes;
}

function classesOf(attributes: Readonly<Record<string, string>>): string[] {
	return (attributes.class ?? "").split(/[ \t\n]+/).filter(Boolean);
}

/** At most one text colour and one `bg-` colour from the palette; the first of each wins (FR-017). */
function paletteClasses(classes: readonly string[]): string[] {
	let color: string | undefined;
	let background: string | undefined;
	for (const name of classes) {
		if (!color && paletteColors.has(name)) color = name;
		else if (!background && name.startsWith("bg-") && paletteColors.has(name.slice(3))) {
			background = name;
		}
	}
	return [color, background].filter((name): name is string => name !== undefined);
}

function containerDirective(state: HandlerState, node: ContainerDirective): Element {
	const attributes = definedAttributes(node);
	const result: Element = {
		type: "element",
		tagName: "div",
		properties: {},
		children: state.wrap(state.all(node), true),
		data: elementData({
			playmd: { kind: node.name || (classesOf(attributes)[0] ?? ""), attributes },
		}),
	};
	state.patch(node, result);
	return result;
}

function textDirective(state: HandlerState, node: TextDirective): Element {
	const className = paletteClasses(classesOf(definedAttributes(node)));
	const result: Element = {
		type: "element",
		tagName: "span",
		properties: className.length > 0 ? { className } : {},
		children: state.all(node),
	};
	state.patch(node, result);
	return result;
}

function highlight(state: HandlerState, node: Highlight): Element {
	const result: Element = {
		type: "element",
		tagName: "mark",
		properties: {},
		children: state.all(node),
	};
	state.patch(node, result);
	return result;
}

/** The mdast-to-hast handlers of ADR 0007's syntax. A consumer's own handlers win. */
export const syntaxHandlers: Handlers = { containerDirective, textDirective, highlight };
