import { type CoreOptions, toHastSync } from "@playmd/core";
import type { ReactElement } from "react";
import { type Components, toReact } from "./to-react.js";

/** The props of `Markdown` and `MarkdownAsync`, named as react-markdown's `Options`. */
export interface Options extends CoreOptions {
	readonly components?: Components | null | undefined;
}

/** Render markdown with synchronous plugins: a drop-in for react-markdown's default export. */
export function Markdown(options: Readonly<Options>): ReactElement {
	return toReact(toHastSync(options), options.components);
}
