import type { Parent, PhrasingContent } from "mdast";
import { directiveFromMarkdown } from "mdast-util-directive";
import { codes } from "micromark-util-symbol";
import type { Extension } from "micromark-util-types";
import type { Processor } from "unified";
import { directiveContainer } from "./directive-container.js";
import { directiveSpan } from "./directive-span.js";
import { highlightMark } from "./highlight.js";

declare module "mdast" {
	/** `==x==` (ADR 0007, amendment): our own node, made by `highlightFromMarkdown`. */
	interface Highlight extends Parent {
		type: "highlight";
		children: PhrasingContent[];
	}

	interface PhrasingContentMap {
		highlight: Highlight;
	}

	interface RootContentMap {
		highlight: Highlight;
	}
}

type FromMarkdownExtension = ReturnType<typeof directiveFromMarkdown>;

const directiveSyntax: Extension = {
	flow: { [codes.colon]: directiveContainer },
	text: { [codes.leftSquareBracket]: directiveSpan },
};

const highlightFromMarkdown: FromMarkdownExtension = {
	enter: {
		highlight(token) {
			this.enter({ type: "highlight", children: [] }, token);
		},
	},
	exit: {
		highlight(token) {
			this.exit(token);
		},
	},
};

/**
 * ADR 0007's syntax as a remark plugin: fenced divs, bracketed spans and `==x==`. The core adds
 * it when a playmd plugin sets `syntax`; nothing else turns it on.
 */
export function remarkSyntax(this: Processor): undefined {
	const data = this.data();
	data.micromarkExtensions ??= [];
	data.micromarkExtensions.push(directiveSyntax, highlightMark);
	data.fromMarkdownExtensions ??= [];
	data.fromMarkdownExtensions.push(directiveFromMarkdown(), highlightFromMarkdown);
	return undefined;
}
