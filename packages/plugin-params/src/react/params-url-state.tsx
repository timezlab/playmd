"use client";
// The reader's values in the address, where a consumer turns it on (FR-025 to FR-027, research R8).
import { createContext, type ReactElement, type ReactNode, useMemo } from "react";
import type { ParamsStore } from "./params-store.js";
import { headingOf, readSegments, writeSegments } from "./url-segments.js";

const prefixPattern = /^[A-Za-z][A-Za-z0-9_-]*$/;
/** An arrow key held down commits 30 times a second; Safari throws after 100 writes in 30 s. */
const minWriteGapMs = 400;

/** Around a document: keeps its values in the hash, as `#heading&<prefix>.<name>=<value>`. */
export function ParamsUrlState(props: {
	/** Its own for each document of a page; "p" by default. */
	readonly prefix?: string;
	readonly children?: ReactNode;
}): ReactElement {
	const { prefix = "p", children } = props;
	const address = useMemo(() => new UrlAddress(prefix), [prefix]);
	return <UrlContext.Provider value={address}>{children}</UrlContext.Provider>;
}

/** The segments of one prefix, which the first document that connects keeps for itself. */
export class UrlAddress {
	readonly #prefix: string;
	#owner: ParamsStore | undefined;
	#hasWarned = false;

	constructor(prefix: string) {
		if (!prefixPattern.test(prefix)) {
			throw new Error(
				`ParamsUrlState: the prefix ${JSON.stringify(prefix)} must be a letter followed by letters, digits, "_" or "-"`,
			);
		}
		this.#prefix = prefix;
	}

	/** Starts to read and write for a document; gives what ends it. Call it in the browser only. */
	connect(store: ParamsStore): () => void {
		if (this.#owner) {
			if (!this.#hasWarned) {
				console.error(
					`ParamsUrlState "${this.#prefix}" holds more than one document. Only the first keeps its values in the address; give each document a ParamsUrlState with its own prefix.`,
				);
			}
			this.#hasWarned = true;
			return () => {};
		}
		this.#owner = store;
		const { parameters } = store.document;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let isBehind = false;

		const writeNow = () => {
			const { hash, href } = window.location;
			const next = writeSegments(hash, this.#prefix, parameters, store.committed);
			// The whole address: a path such as "//docs" alone would name another site.
			const [page] = href.split("#");
			if (next !== hash) replaceAddress(`${page}${next}`);
		};
		const write = () => {
			isBehind = timer !== undefined;
			if (isBehind) return;
			writeNow();
			timer = setTimeout(() => {
				timer = undefined;
				if (isBehind) write();
			}, minWriteGapMs);
		};
		const read = () => {
			const values = readSegments(window.location.hash, this.#prefix, parameters);
			// A click on a link to a heading replaced the whole hash: the values stay.
			if (!values) return writeNow();
			store.restore(values);
			scrollToHeading(headingOf(window.location.hash, this.#prefix));
		};

		// After an edit of the text, the store holds the reader's values already.
		if (store.isAtDefaults) read();
		else write();
		window.addEventListener("hashchange", read);
		const stopListening = store.onCommit(write);
		return () => {
			// A write that still waits is dropped: the address may be another page's by now.
			clearTimeout(timer);
			window.removeEventListener("hashchange", read);
			stopListening();
			this.#owner = undefined;
		};
	}
}

/** The address a document keeps its values in; undefined without a `ParamsUrlState`. */
export const UrlContext = createContext<UrlAddress | undefined>(undefined);

/** Changes the address without a new history entry. */
function replaceAddress(url: string): void {
	const { state } = window.history;
	if (typeof state !== "object" || state === null) {
		window.history.replaceState(state, "", url);
		return;
	}
	// Next.js takes a state with its own mark for one of its own calls, and does not learn the new
	// address: its next refresh would write the old one back. It adds the mark again itself.
	const { __NA: _mark, ...rest } = state;
	window.history.replaceState(rest, "", url);
}

/**
 * A browser scrolls to the element whose id is the whole hash, so it finds none beside our
 * segments. Like the browser, this looks for the text as written first, then decoded.
 */
function scrollToHeading(segment: string | undefined): void {
	if (!segment) return;
	let id = segment;
	try {
		id = decodeURIComponent(segment);
	} catch {
		// Not an encoded text: only the text as written can be an id.
	}
	const heading = document.getElementById(segment) ?? document.getElementById(id);
	heading?.scrollIntoView();
}
