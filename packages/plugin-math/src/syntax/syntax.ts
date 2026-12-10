import type { CompileContext, Extension as FromMarkdownExtension } from "mdast-util-from-markdown";
import type { InlineMath } from "mdast-util-math";
import { mathFromMarkdown } from "mdast-util-math";
import { codes } from "micromark-util-symbol";
import type { Extension, Token } from "micromark-util-types";
import { mathFlow } from "./math-flow.js";
import { mathText } from "./math-text.js";

// The token types of the ported constructs, as micromark-extension-math declares them.
declare module "micromark-util-types" {
	interface TokenTypeMap {
		mathFlow: "mathFlow";
		mathFlowFence: "mathFlowFence";
		mathFlowFenceMeta: "mathFlowFenceMeta";
		mathFlowFenceSequence: "mathFlowFenceSequence";
		mathFlowValue: "mathFlowValue";
		mathText: "mathText";
		mathTextData: "mathTextData";
		mathTextPadding: "mathTextPadding";
		mathTextSequence: "mathTextSequence";
	}
}

declare module "mdast-util-math" {
	interface InlineMath {
		/** `{ display: true }` for `$$...$$` inside a paragraph; core reads it as attributes. */
		attributes?: { readonly display?: true | undefined } | undefined;
	}
}

/** The micromark side: `$$` fences, and `$`/`$$` math in a paragraph with the dollar rule. */
export const mathSyntax: Extension = {
	flow: { [codes.dollarSign]: mathFlow },
	text: { [codes.dollarSign]: mathText },
};

/**
 * `mdast-util-math` builds the `math` and `inlineMath` nodes. This extension adds one thing:
 * an inline formula opened by `$$` is display math, which `mdast-util-math` does not record.
 */
const displayFromMarkdown: FromMarkdownExtension = {
	exit: {
		mathTextSequence(this: CompileContext, token: Token) {
			// `mdast-util-math` buffers the value, so the node sits under the buffer's fragment.
			const node = this.stack[this.stack.length - 2];
			if (node?.type !== "inlineMath" || this.sliceSerialize(token).length !== 2) return;
			(node as InlineMath).attributes = { display: true };
		},
	},
};

export const mathFromMarkdownExtensions: readonly FromMarkdownExtension[] = [
	mathFromMarkdown(),
	displayFromMarkdown,
];
