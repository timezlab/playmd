"use client";
import { type ReactElement, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import type { DocumentJson } from "../document/bound-document.js";
import { ParamsStore } from "./params-store.js";
import { UrlContext } from "./params-url-state.js";
import { StoreContext } from "./use-store.js";

/** Holds the reader's values of one document. `document` is the JSON this plugin's binder made. */
export function DocumentIsland(props: {
	readonly document: unknown;
	readonly children?: ReactNode;
}): ReactElement {
	const json = props.document as DocumentJson;
	// The object is new on every render of the markdown; the text says whether the document is.
	const key = useMemo(() => JSON.stringify(json), [json]);
	const [kept, setKept] = useState(() => ({ key, store: new ParamsStore(json) }));
	let current = kept;
	if (kept.key !== key) {
		// While rendering, not in an effect: the blocks below are the new document's already.
		current = { key, store: new ParamsStore(json, kept.store) };
		setKept(current);
	}
	const { store } = current;
	const address = useContext(UrlContext);
	// After hydration: the server's page shows the defaults, as it never sees the hash.
	useEffect(() => address?.connect(store), [address, store]);
	return <StoreContext.Provider value={store}>{props.children}</StoreContext.Provider>;
}
