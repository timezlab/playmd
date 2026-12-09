// Ported from react-markdown 10.1.0, lib/index.js at commit f9ca66e
// (https://github.com/remarkjs/react-markdown): `createProcessor`.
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

import type { Root as HastRoot } from "hast";
import type { Root as MdastRoot } from "mdast";
import remarkParse from "remark-parse";
import remarkRehype, { type Options as RemarkRehypeOptions } from "remark-rehype";
import { type PluggableList, type Processor, unified } from "unified";
import { isSyntaxOn } from "./plugins.js";
import { remarkSyntax } from "./syntax/remark-syntax.js";
import { syntaxHandlers } from "./syntax/to-hast-handlers.js";
import type { CoreOptions } from "./types.js";

const emptyPlugins: PluggableList = [];
const syntaxPlugins: PluggableList = [remarkSyntax];
// Raw HTML becomes `raw` nodes, which filterTree turns into text or drops (`skipHtml`); a
// consumer cannot switch this off, as in react-markdown.
const emptyRemarkRehypeOptions: Readonly<RemarkRehypeOptions> = { allowDangerousHtml: true };

/**
 * Stage 3 and the step to hast. GFM is not on: a consumer adds it as a remark plugin. ADR 0007's
 * syntax is on only when a playmd plugin sets `syntax`.
 */
export function createProcessor(
	options: Readonly<CoreOptions>,
): Processor<MdastRoot, MdastRoot, HastRoot, undefined, undefined> {
	const syntax = isSyntaxOn(options);
	const rehypePlugins = options.rehypePlugins ?? emptyPlugins;
	const remarkPlugins = options.remarkPlugins ?? emptyPlugins;
	let remarkRehypeOptions = options.remarkRehypeOptions
		? { ...options.remarkRehypeOptions, ...emptyRemarkRehypeOptions }
		: emptyRemarkRehypeOptions;
	if (syntax) {
		// The consumer's handlers win over the syntax's own.
		const handlers = { ...syntaxHandlers, ...options.remarkRehypeOptions?.handlers };
		remarkRehypeOptions = { ...remarkRehypeOptions, handlers };
	}

	return unified()
		.use(remarkParse)
		.use(syntax ? syntaxPlugins : emptyPlugins)
		.use(remarkPlugins)
		.use(remarkRehype, remarkRehypeOptions)
		.use(rehypePlugins);
}
