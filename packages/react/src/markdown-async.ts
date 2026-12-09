import { toHast } from "@playmd/core";
import type { ReactElement } from "react";
import type { Options } from "./markdown.js";
import { toReact } from "./to-react.js";

/**
 * Render markdown with async plugins, as an async Server Component. Rendered synchronously it
 * suspends, as react-markdown's does.
 */
export async function MarkdownAsync(options: Readonly<Options>): Promise<ReactElement> {
	return toReact(await toHast(options), options.components);
}
