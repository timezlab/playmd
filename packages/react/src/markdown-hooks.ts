"use client";

// Ported from react-markdown 10.1.0, lib/index.js at commit f9ca66e
// (https://github.com/remarkjs/react-markdown): `MarkdownHooks` and the `HooksOptions` typedef.
// Changes: the "use client" directive above, so a Server Component can import the package
// entry (research R5), and the tree is filtered by @playmd/core.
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

import { createFile, createProcessor, filterTree, resolveTree } from "@playmd/core";
import type { Root } from "hast";
import { type ReactElement, type ReactNode, useEffect, useMemo, useState } from "react";
import type { Options } from "./markdown.js";
import { sameOptions } from "./same-options.js";
import { toReact } from "./to-react.js";

/** The props of `MarkdownHooks`: `Options` and what to show while plugins run. */
export interface HooksOptions extends Options {
	readonly fallback?: ReactNode | null | undefined;
}

/**
 * Render markdown with async plugins in a browser: shows `fallback` until the plugins finish,
 * and runs again when `children` or the plugins change. An error from a plugin is thrown on the
 * next render, for an error boundary to catch.
 */
export function MarkdownHooks(options: Readonly<HooksOptions>): ReactElement | ReactNode {
	const parsing = useEqualValue({
		children: options.children,
		plugins: options.plugins,
		rehypePlugins: options.rehypePlugins,
		remarkPlugins: options.remarkPlugins,
		remarkRehypeOptions: options.remarkRehypeOptions,
	});
	const { children, plugins, rehypePlugins, remarkPlugins, remarkRehypeOptions } = parsing;
	const processor = useMemo(
		() => createProcessor({ plugins, rehypePlugins, remarkPlugins, remarkRehypeOptions }),
		[plugins, rehypePlugins, remarkPlugins, remarkRehypeOptions],
	);
	const [error, setError] = useState<Error | undefined>(undefined);
	const [tree, setTree] = useState<Root | undefined>(undefined);

	useEffect(() => {
		let cancelled = false;
		const file = createFile({ children });

		processor.run(processor.parse(file), file, (runError, runTree) => {
			if (!cancelled) {
				setError(runError);
				setTree(runTree);
			}
		});

		return () => {
			cancelled = true;
		};
	}, [children, processor]);

	if (error) {
		throw error;
	}

	return tree
		? toReact(filterTree(resolveTree(tree, options), options), options)
		: options.fallback;
}

/**
 * The previous value while `sameOptions` holds, so inline plugin arrays keep their identity
 * and the processor and the parse are reused (FR-027). Stores the new value in state during
 * render when it differs, the pattern react.dev gives for "information from previous renders".
 */
function useEqualValue<Value extends object>(next: Value): Value {
	const [kept, setKept] = useState(next);
	if (kept === next || sameOptions(kept, next)) return kept;
	setKept(next);
	return next;
}
