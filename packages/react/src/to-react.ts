// Ported from react-markdown 10.1.0, lib/index.js at commit f9ca66e
// (https://github.com/remarkjs/react-markdown): the `Components` and `ExtraProps` typedefs, and
// the last line of `post` (stage 7: hast to React elements).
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

import type { EngineTheme, Plugin } from "@playmd/core";
import type { Element, Root } from "hast";
import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import { type ComponentType, createElement, type JSX, type ReactElement } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import { blockComponent } from "./block-component.js";
import { islandsOf } from "./islands.js";

/** Extra props a component receives: the hast element it draws. */
export interface ExtraProps {
	node?: Element | undefined;
}

/** Map tag names to components, or to other tag names. */
export type Components = {
	[Key in keyof JSX.IntrinsicElements]?:
		| ComponentType<JSX.IntrinsicElements[Key] & ExtraProps>
		| keyof JSX.IntrinsicElements;
};

/** What stage 7 needs from the props besides the tree. */
export interface EmitOptions {
	readonly components?: Readonly<Components> | null | undefined;
	readonly plugins?: readonly Plugin[] | null | undefined;
	readonly theme?: EngineTheme | null | undefined;
}

// Tag names core gives plugin blocks; their component is playmd's own (contracts/public-api.md).
const reservedTagNames = ["playmd-block", "playmd-inline"] as const;

/**
 * Stage 7: a filtered tree from @playmd/core to React elements. Plugin blocks render through
 * playmd's block component; a consumer component for their tag names is a setup error.
 */
export function toReact(tree: Root, options: Readonly<EmitOptions>): ReactElement {
	const components = options.components;
	for (const name of reservedTagNames) {
		if (components && Object.hasOwn(components, name)) {
			throw new Error(
				`\`components\` cannot set "${name}": it is a reserved tag name of playmd's plugin blocks`,
			);
		}
	}
	const block = blockComponent(options.plugins, options.theme);
	const page = toJsxRuntime(tree, {
		Fragment,
		components: { ...components, "playmd-block": block, "playmd-inline": block } as Components,
		ignoreInvalidStyle: true,
		jsx,
		jsxs,
		passKeys: true,
		passNode: true,
	});
	const document = tree.data?.playmdDocument;
	const islands = document !== undefined && islandsOf(options.plugins);
	return islands ? createElement(islands.Document, { document }, page) : page;
}
