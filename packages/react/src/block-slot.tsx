"use client";
// A block drawn in the reader's browser (research R7): shows core's markup until the host has
// drawn and sealed the picture, then the picture. A client module: it holds state and effects.

import {
	type BlockKind,
	drawAndSeal,
	type EngineTheme,
	fallbackElement,
	invalidContent,
	type Plugin,
	type ReadyBlock,
	type SealedTree,
} from "@playmd/core";
import type { ElementContent } from "hast";
import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import {
	createElement,
	type ReactElement,
	type ReactNode,
	useContext,
	useEffect,
	useState,
} from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import { useIsIncomplete } from "./block-context.js";
import { emitSealed } from "./emit-sealed.js";
import { defaultBrowserHost, PlaymdHostContext } from "./host-context.js";

export interface BlockSlotProps {
	readonly block: ReadyBlock;
	readonly inline: boolean;
	readonly plugins?: readonly Plugin[] | undefined;
	readonly theme?: EngineTheme | undefined;
	/** Core's markup for the ready block: its source, shown until the picture arrives. */
	readonly children?: ReactNode;
}

type Drawn = { readonly tree: SealedTree } | { readonly content: ElementContent[] };

export function BlockSlot(props: BlockSlotProps): ReactElement {
	const { block, inline } = props;
	const context = useContext(PlaymdHostContext);
	const plugins = props.plugins ?? context.plugins;
	const theme = props.theme ?? context.theme;
	const host = context.host ?? defaultBrowserHost();
	const incomplete = useIsIncomplete();
	const [drawn, setDrawn] = useState<{ readonly key: string; readonly result: Drawn }>();
	const key = `${block.kind}\0${block.position}\0${block.attributesKey}\0${block.source}`;

	// `key` stands for `block`: the block object is new on every parse, so listing it would
	// draw again on every render.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `key` covers `block`, see above.
	useEffect(() => {
		// Rule 3: nothing draws while the text that holds the block is still arriving.
		if (incomplete) return undefined;
		const kind = findKind(plugins, block.kind);
		if (!kind) return undefined;
		let cancelled = false;
		void drawAndSeal(host, kind, block, theme ?? host.theme).then((sealed) => {
			if (cancelled) return;
			let result: Drawn;
			if (sealed.ok) result = { tree: sealed.tree };
			else if (sealed.invalid) {
				// Spec 004 research R2: the engine found the text wrong, so the error box.
				result = {
					content: invalidContent(kind, block, { ...sealed.invalid, reason: sealed.reason }),
				};
			} else result = { content: [fallbackElement(kind, block.input, inline)] };
			setDrawn({ key, result });
		});
		return () => {
			cancelled = true;
		};
	}, [key, incomplete, plugins, theme, host, inline]);

	const result = drawn?.key === key ? drawn.result : undefined;
	let content: ReactNode = props.children;
	if (result && "tree" in result) content = emitSealed(result.tree) ?? props.children;
	else if (result) {
		content = toJsxRuntime({ type: "root", children: result.content }, { Fragment, jsx, jsxs });
	}
	return createElement(
		inline ? "span" : "div",
		{ className: "playmd-block", "data-kind": block.kind },
		content,
	);
}

function findKind(plugins: readonly Plugin[] | undefined, name: string): BlockKind | undefined {
	for (const plugin of plugins ?? []) {
		for (const kind of plugin.blockKinds) if (kind.name === name) return kind;
	}
	return undefined;
}
