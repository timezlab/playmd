"use client";
import type { ElementContent } from "hast";
import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import type { ReactNode } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";

/** hast from the views and from core: text nodes and known elements, never markup from a value. */
export function Content(props: { readonly children: ElementContent[] }): ReactNode {
	return toJsxRuntime({ type: "root", children: props.children }, { Fragment, jsx, jsxs });
}
