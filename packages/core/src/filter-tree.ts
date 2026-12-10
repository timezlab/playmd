// Ported from react-markdown 10.1.0, lib/index.js at commit f9ca66e
// (https://github.com/remarkjs/react-markdown): `post` without its last line, and the
// `deprecations` list. Changes: it returns the tree instead of React elements (stage 7 lives in
// @playmd/react), and throws a plain `Error` in place of `devlop`'s `unreachable`.
//
// The MIT License (MIT)
//
// Copyright (c) Espen Hovlandsdal
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.

import type { Parents, Root, RootContent } from "hast";
import { urlAttributes } from "html-url-attributes";
import { SKIP, visit } from "unist-util-visit";
import type { CoreOptions } from "./types.js";
import { defaultUrlTransform } from "./url-transform.js";

const changelog = "https://github.com/remarkjs/react-markdown/blob/main/changelog.md";

interface RemovedProp {
	readonly from: string;
	readonly id: string;
	readonly to?: keyof CoreOptions | "components";
}

// Props react-markdown removed. A caller that still passes one gets react-markdown's message,
// so a call site moved from react-markdown fails loudly instead of being ignored. `plugins`
// is not here: playmd gives that name to its own plugins, and `isSyntaxOn` rejects a remark
// plugin passed there (S2 research R3).
const removedProps: readonly RemovedProp[] = [
	{ from: "astPlugins", id: "remove-buggy-html-in-markdown-parser" },
	{ from: "allowDangerousHtml", id: "remove-buggy-html-in-markdown-parser" },
	{
		from: "allowNode",
		id: "replace-allownode-allowedtypes-and-disallowedtypes",
		to: "allowElement",
	},
	{
		from: "allowedTypes",
		id: "replace-allownode-allowedtypes-and-disallowedtypes",
		to: "allowedElements",
	},
	{ from: "className", id: "remove-classname" },
	{
		from: "disallowedTypes",
		id: "replace-allownode-allowedtypes-and-disallowedtypes",
		to: "disallowedElements",
	},
	{ from: "escapeHtml", id: "remove-buggy-html-in-markdown-parser" },
	{ from: "includeElementIndex", id: "#remove-includeelementindex" },
	{ from: "includeNodeIndex", id: "change-includenodeindex-to-includeelementindex" },
	{ from: "linkTarget", id: "remove-linktarget" },
	{ from: "rawSourcePos", id: "#remove-rawsourcepos" },
	{ from: "renderers", id: "change-renderers-to-components", to: "components" },
	{ from: "source", id: "change-source-to-children", to: "children" },
	{ from: "sourcePos", id: "#remove-sourcepos" },
	{ from: "transformImageUri", id: "#add-urltransform", to: "urlTransform" },
	{ from: "transformLinkUri", id: "#add-urltransform", to: "urlTransform" },
];

/**
 * The last step before React. Checks the options, then walks the tree once: raw HTML becomes
 * text (or is dropped with `skipHtml`), every URL attribute goes through `urlTransform`, and
 * elements are kept, dropped or unwrapped by `allowedElements`, `disallowedElements` and
 * `allowElement`. Mutates and returns `tree`, which is made fresh for each render.
 *
 * Throws on a removed prop and on both element lists: those are the caller's programming
 * errors (ADR 0008, amendment of 2026-12-09).
 */
export function filterTree(tree: Root, options: Readonly<CoreOptions>): Root {
	const { allowedElements, allowElement, disallowedElements, skipHtml, unwrapDisallowed } = options;
	const urlTransform = options.urlTransform ?? defaultUrlTransform;

	for (const removed of removedProps) {
		if (Object.hasOwn(options, removed.from)) {
			const advice = removed.to ? `use \`${removed.to}\` instead` : "remove it";
			throw new Error(
				`Unexpected \`${removed.from}\` prop, ${advice} (see <${changelog}#${removed.id}> for more info)`,
			);
		}
	}

	if (allowedElements && disallowedElements) {
		throw new Error(
			"Unexpected combined `allowedElements` and `disallowedElements`, expected one or the other",
		);
	}

	visit(tree, (node, index, parent: Parents | undefined) => {
		if (node.type === "raw" && parent && typeof index === "number") {
			if (skipHtml) {
				parent.children.splice(index, 1);
			} else {
				const text: RootContent = { type: "text", value: node.value };
				parent.children[index] = text;
			}
			return index;
		}

		if (node.type !== "element") {
			return undefined;
		}

		// A plugin block's content is drawn and sealed, or is core's own markup: the filter props
		// neither remove it nor walk into it (research R4, recorded in react-markdown-parity.md).
		if (node.tagName === "playmd-block" || node.tagName === "playmd-inline") {
			return SKIP;
		}

		for (const [key, tagNames] of Object.entries(urlAttributes)) {
			if (
				Object.hasOwn(node.properties, key) &&
				(tagNames === null || tagNames.includes(node.tagName))
			) {
				const value = node.properties[key];
				node.properties[key] = urlTransform(String(value || ""), key, node);
			}
		}

		let remove = allowedElements
			? !allowedElements.includes(node.tagName)
			: disallowedElements
				? disallowedElements.includes(node.tagName)
				: false;

		if (!remove && allowElement && typeof index === "number") {
			remove = !allowElement(node, index, parent);
		}

		if (remove && parent && typeof index === "number") {
			if (unwrapDisallowed && node.children) {
				parent.children.splice(index, 1, ...node.children);
			} else {
				parent.children.splice(index, 1);
			}
			return index;
		}

		return undefined;
	});

	return tree;
}
