"use client";
// A picture that follows the reader's values (FR-020, FR-023): each one is drawn by the page's host
// and sealed by core, the same path as a picture of a static document (ADR 0009).
import {
	type BlockKind,
	type BoundBody,
	type BoundContent,
	canonicalJson,
	drawAndSeal,
	type EngineTheme,
	fallbackElement,
	invalidContent,
	type Plugin,
	type ReadyBlock,
	type RenderHost,
	type SealedTree,
} from "@playmd/core";
import { type BoundBlockProps, emitSealed, usePlaymdHost } from "@playmd/react";
import type { ElementContent } from "hast";
import { createElement, type ReactNode, useEffect, useMemo, useState } from "react";
import { Content } from "./content.js";
import { LatestDraw } from "./latest-draw.js";
import type { ParamsStore } from "./params-store.js";

type BlockShell = NonNullable<BoundBlockProps["drawn"]>;

/** What stands in the block: a picture, or a box that says why there is none. */
type Shown = { readonly tree: SealedTree } | { readonly content: ElementContent[] };

interface DrawRequest {
	readonly kind: BlockKind;
	readonly shell: BlockShell;
	readonly body: BoundBody;
	readonly host: RenderHost;
	readonly theme: EngineTheme;
}

export function DrawnIsland(
	props: BoundBlockProps & {
		readonly drawn: BlockShell;
		/** What the reader's values make of the block; undefined at the defaults. */
		readonly result: BoundContent | undefined;
		readonly store: ParamsStore | undefined;
	},
): ReactNode {
	const { drawn: shell, id, inline, isDrawn, store } = props;
	const context = usePlaymdHost();
	const { host } = context;
	const plugins = props.plugins ?? context.plugins;
	const theme = props.theme ?? context.theme ?? host.theme;
	const kind = useMemo(() => findKind(plugins, shell.kind), [plugins, shell.kind]);
	const [shown, setShown] = useState<Shown>();
	const [latest] = useState(
		() => new LatestDraw<DrawRequest, Shown>(draw, (next) => setShown(next)),
	);
	// Back at the defaults, `children` is the server's picture. Where the browser drew that picture
	// too, `children` would start over from the source: the last picture stays until the host gives
	// the first one again, from its cache.
	const isStartingOver = !isDrawn && kind !== undefined && shown !== undefined;
	const opening = useMemo(
		() => (isStartingOver ? store?.openingOf(id) : undefined),
		[isStartingOver, store, id],
	);
	const result = props.result ?? (opening?.state === "body" ? opening : undefined);
	// The shell is a new object on every render of the markdown; this says whether the block is.
	const key = `${shell.position}\0${shell.attributesKey}\0${shell.input.source}`;

	// biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `shell`, see above.
	const failure = useMemo<Shown | undefined>(
		() =>
			kind && result?.state === "error"
				? { content: invalidContent(kind, blockOf(shell, undefined), result) }
				: undefined,
		[kind, key, result],
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `shell`, see above.
	useEffect(() => {
		if (!kind || result?.state !== "body") {
			// Back at the defaults the page's own picture is the last one; an error stays until the
			// next picture is there.
			setShown(failure);
			return undefined;
		}
		latest.request({ kind, shell, body: result.body, host, theme });
		return () => latest.cancel();
	}, [kind, key, result, failure, host, theme, latest]);

	if (!result) return props.children;
	if (!kind) {
		return (
			<>
				{props.children}
				{createElement(
					inline ? "span" : "p",
					{ className: "playmd-note" },
					`This ${shell.kind} shows the default values.`,
				)}
			</>
		);
	}
	const now = failure ?? shown;
	if (!now) return props.children;
	return "tree" in now ? emitSealed(now.tree) : <Content>{now.content}</Content>;
}

/** The kind that can draw the block in this browser. */
function findKind(plugins: readonly Plugin[] | undefined, name: string): BlockKind | undefined {
	const kind = plugins?.flatMap((plugin) => plugin.blockKinds).find((entry) => entry.name === name);
	return kind?.where === "server" ? undefined : kind;
}

/**
 * The block for an evaluated body, as core's stage 4b makes it: the host's cache and the scope read
 * its `source`, so the picture of a value drawn before is found again.
 */
function blockOf(shell: BlockShell, spec: unknown): ReadyBlock {
	return { ...shell, spec, source: canonicalJson(spec) };
}

/** Never rejects: a failure of the kind or its engine shows the source, as in a static page. */
async function draw({ kind, shell, body, host, theme }: DrawRequest): Promise<Shown> {
	const failed = () => ({
		content: [fallbackElement(kind, shell.input, shell.display === "inline")],
	});
	try {
		const bound = kind.bind?.(body);
		if (!bound) return failed();
		if (!bound.ok) return { content: invalidContent(kind, blockOf(shell, undefined), bound) };
		const block = blockOf(shell, bound.spec);
		const sealed = await drawAndSeal(host, kind, block, theme);
		if (sealed.ok) return { tree: sealed.tree };
		if (!sealed.invalid) return failed();
		const { line } = sealed.invalid;
		return { content: invalidContent(kind, block, { reason: sealed.reason, line }) };
	} catch {
		// `bind` is a plugin's code: its throw is a failure of the kind, not of the page.
		return failed();
	}
}
