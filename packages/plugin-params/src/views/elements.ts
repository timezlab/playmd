// hast for the plugin's views. Every value of a document is a text node here, never markup
// (FR-016).
import type { Element, ElementContent } from "hast";

export function element(
	tagName: string,
	properties: Element["properties"],
	...children: readonly (ElementContent | string)[]
): Element {
	return {
		type: "element",
		tagName,
		properties,
		children: children.map((child) =>
			typeof child === "string" ? { type: "text", value: child } : child,
		),
	};
}

export function classed(
	tagName: string,
	className: string,
	...children: readonly (ElementContent | string)[]
): Element {
	return element(tagName, { className: [className] }, ...children);
}

/** The place of a formula that failed (contracts/public-api.md, "Markup"). */
export function errorElement(reason: string): Element {
	return element("span", { className: ["playmd-value-error"], role: "note" }, `error: ${reason}`);
}
