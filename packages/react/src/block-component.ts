// The component stage 7 uses for `playmd-block` and `playmd-inline`. Not a client module: a
// poster drawn on the server is emitted right here, so under Server Components it never crosses
// to the client, where the sealed tree's identity would be lost (research R7).

import type { BlockData, EngineTheme, Plugin, ResolvedBlock, SealedTree } from "@playmd/core";
import type { Element } from "hast";
import * as React from "react";
import { createElement, type ReactElement, type ReactNode } from "react";
import { BlockSlot } from "./block-slot.js";
import { emitSealed } from "./emit-sealed.js";
import { islandsOf } from "./islands.js";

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
	const { block, bound, poster } = data;
	const forClient = { inline, plugins: isServerComponentBuild ? undefined : plugins, theme };
	let content = poster ? emitPoster(poster, block, inline) : props.children;
	// A bound block with nothing to draw is done: the binder gave its content.
	if (block.state === "ready" && !poster && (!bound || bound.drawn)) {
		content = createElement(BlockSlot, { ...forClient, block }, content);
	}
	const islands = bound && islandsOf(plugins);
	if (islands) {
		const own = { ...forClient, ...bound, kind: block.kind, isDrawn: !!poster };
		content = createElement(islands.Block, own, content);
	}
	return wrap(content);
}

function emitPoster(poster: SealedTree, block: ResolvedBlock, inline: boolean): ReactNode {
	const emitted = emitSealed(poster);
	if (emitted) return emitted;
	// Not a tree core sealed: show the source, never the picture.
	const source = block.state === "ready" ? block.input.source : block.source;
	return createElement(inline ? "code" : "pre", { className: "playmd-fallback" }, source);
}
