// Ported from react-markdown 10.1.0, lib/index.js at commit f9ca66e
// (https://github.com/remarkjs/react-markdown): the `Options`, `AllowElement` and `UrlTransform`
// typedefs, as TypeScript, without the React-only fields (`components`, `fallback`), which live
// in @playmd/react. `BlockKind` and `Plugin` are playmd's own.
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

import type { Element, Parents } from "hast";
import type { Options as RemarkRehypeOptions } from "remark-rehype";
import type { PluggableList } from "unified";

/** Decide whether to keep an element; runs after `allowedElements` / `disallowedElements`. */
export type AllowElement = (
	element: Readonly<Element>,
	index: number,
	parent: Readonly<Parents> | undefined,
) => boolean | null | undefined;

/** Rewrite a URL attribute; `null` or `undefined` removes it. */
export type UrlTransform = (
	url: string,
	key: string,
	node: Readonly<Element>,
) => string | null | undefined;

/** The options of the markdown-to-hast step, named and typed as react-markdown's. */
export interface CoreOptions {
	readonly allowElement?: AllowElement | null | undefined;
	readonly allowedElements?: ReadonlyArray<string> | null | undefined;
	readonly children?: string | null | undefined;
	readonly disallowedElements?: ReadonlyArray<string> | null | undefined;
	/** playmd plugins (ADR 0002). A plugin with `syntax` switches on ADR 0007's syntax. */
	readonly plugins?: ReadonlyArray<Plugin> | null | undefined;
	readonly rehypePlugins?: PluggableList | null | undefined;
	readonly remarkPlugins?: PluggableList | null | undefined;
	readonly remarkRehypeOptions?: Readonly<RemarkRehypeOptions> | null | undefined;
	readonly skipHtml?: boolean | null | undefined;
	readonly unwrapDisallowed?: boolean | null | undefined;
	readonly urlTransform?: UrlTransform | null | undefined;
}

/**
 * One kind of block a plugin adds. Declared in S1 and used from S3 on; `where` is ADR 0008
 * rule 2. Fields a later slice needs (parse, draw, fallback) arrive with the code that uses them.
 */
export interface BlockKind {
	readonly name: string;
	readonly where: "server" | "browser" | "both";
}

/** A playmd plugin: a named set of block kinds, and whether it needs ADR 0007's syntax. */
export interface Plugin {
	readonly name: string;
	readonly blockKinds: readonly BlockKind[];
	/** Switch on fenced divs (`:::`), bracketed spans (`[x]{.y}`) and `==x==` (ADR 0007). */
	readonly syntax?: boolean | undefined;
}
