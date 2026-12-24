import type { BlockView } from "./block-view.js";
import { type ShownValue, showField, valueElement } from "./shown-value.js";

/** `{{ formula }}` in a sentence; its spec is the text of the formula. */
export const bindingView: BlockView<ShownValue> = {
	evaluate: (spec, run) => showField({ $: String(spec) }, run),
	show: (state) => ({ state: "content", children: [valueElement("span", state)] }),
};
