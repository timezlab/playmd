import type { ElementData } from "hast";

/**
 * Build a hast element's `data`. `hast-util-from-parse5` 8.0.4, which `hast-util-from-html`
 * loads, declares `ElementData.position` as required in its `index.d.ts`, although only its own
 * verbose mode sets it. Every `data` object core builds goes through this one cast instead of
 * carrying a fake `position`.
 */
export function elementData(fields: Partial<ElementData>): ElementData {
	return fields as ElementData;
}
