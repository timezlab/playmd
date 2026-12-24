"use client";
import type { BoundBlockProps } from "@playmd/react";
import { type ReactNode, useContext } from "react";
import { errorElement } from "../views/elements.js";
import { Content } from "./content.js";
import { Controls } from "./controls.js";
import { DrawnIsland } from "./drawn-island.js";
import { StoreContext, useResult } from "./use-store.js";

/** One bound block: its content at the defaults, until the reader's values change it. */
export function BlockIsland(props: BoundBlockProps): ReactNode {
	const store = useContext(StoreContext);
	const result = useResult(store, props.id);
	if (props.drawn) {
		return <DrawnIsland {...props} drawn={props.drawn} result={result} store={store} />;
	}
	const parameters = props.kind === "params" ? store?.controlsOf(props.id) : undefined;
	if (store && parameters) return <Controls parameters={parameters} store={store} />;
	if (result?.state === "content") return <Content>{result.children}</Content>;
	// Only its place and its reason: the source and the line stayed on the server.
	if (result?.state === "error") return <Content>{[errorElement(result.reason)]}</Content>;
	return props.children;
}
