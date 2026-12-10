// The component stage 7 uses for `playmd-block` and `playmd-inline`. Not a client module: a
// poster drawn on the server is emitted right here, so under Server Components it never crosses
// to the client, where the sealed tree's identity would be lost (research R7).

import type { BlockData, EngineTheme, Plugin } from "@playmd/core";
import type { Element } from "hast";
import * as React from "react";
import { createElement, type ReactElement, type ReactNode } from "react";
import { BlockSlot } from "./block-slot.js";
import { emitSealed } from "./emit-sealed.js";

interface BlockProps {
	readonly node?: Element | undefined;
	readonly children?: ReactNode;
}

// React's server build (Server Components) has no `useState`. There, a block cannot hand the
// plugins' functions to the client component; `PlaymdHostProvider` gives them instead.
const isServerComponentBuild = typeof Reflect.get(React, "useState") !== "function";

const noTheme = {};
const components = new WeakMap<
	readonly Plugin[],
	WeakMap<object, (props: BlockProps) => ReactElement>
>();
const noPlugins: readonly Plugin[] = [];

/**
 * The block component for one `plugins` array and theme, the same function each time, so a
 * re-render does not remount the blocks below it.
 */
export function blockComponent(
	plugins: readonly Plugin[] | null | undefined,
	theme: EngineTheme | null | undefined,
): (props: BlockProps) => ReactElement {
	const pluginKey = plugins ?? noPlugins;
	let byTheme = components.get(pluginKey);
	if (!byTheme) {
		byTheme = new WeakMap();
		components.set(pluginKey, byTheme);
	}
	const themeKey = theme ?? noTheme;
	let component = byTheme.get(themeKey);
	if (!component) {
		component = function PlaymdBlock(props: BlockProps): ReactElement {
			return renderBlock(props, pluginKey, theme ?? undefined);
		};
		byTheme.set(themeKey, component);
	}
	return component;
}

function renderBlock(
	props: BlockProps,
	plugins: readonly Plugin[],
	theme: EngineTheme | undefined,
): ReactElement {
	const inline = props.node?.tagName === "playmd-inline";
	const data: BlockData | undefined = props.node?.data?.playmdBlock;
	const wrap = (content: ReactNode) =>
		createElement(
			inline ? "span" : "div",
			{ className: "playmd-block", "data-kind": data?.block.kind },
			content,
		);
	if (!data) return wrap(props.children);
	if (data.poster) {
		const emitted = emitSealed(data.poster);
		if (emitted) return wrap(emitted);
		// Not a tree core sealed: show the source, never the picture.
		return wrap(
			createElement(inline ? "code" : "pre", { className: "playmd-fallback" }, data.block.source),
		);
	}
	if (data.block.state === "ready") {
		return createElement(
			BlockSlot,
			{
				block: data.block,
				inline,
				plugins: isServerComponentBuild ? undefined : plugins,
				theme,
			},
			props.children,
		);
	}
	return wrap(props.children);
}
