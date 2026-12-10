import { toHast } from "@playmd/core";
import type { ReactElement } from "react";
import type { Options } from "./markdown.js";
import { toReact } from "./to-react.js";

/**
 * Render markdown with async plugins, as an async Server Component. Rendered synchronously it
 * suspends, as react-markdown's does. With `host` (a server host), every ready block is drawn
 * and sealed before the HTML leaves, so the posters are in it (SC-001).
 */
export async function MarkdownAsync(options: Readonly<Options>): Promise<ReactElement> {
	return toReact(await toHast(options), options);
}
