import "server-only";
import {
	createServerHost,
	defaultLightTheme,
	type EngineTheme,
	type RenderHost,
	themeId,
} from "@playmd/core";
import { MarkdownAsync, type Options } from "@playmd/react";
import type { ReactElement } from "react";

// `@playmd/next` (spec 004 research R7, contracts/public-api.md): MarkdownAsync with a server
// host kept per theme for the process. Sharing a host across requests is safe: a poster depends
// only on its kind, source, attributes and theme, and the host's cache key holds all of them.

const hosts = new Map<string, RenderHost>();

function hostFor(theme: EngineTheme): RenderHost {
	const id = themeId(theme);
	let host = hosts.get(id);
	if (!host) {
		host = createServerHost({ theme });
		hosts.set(id, host);
	}
	return host;
}

/**
 * An async Server Component: renders markdown on the server and draws every block a server may
 * draw, through a host kept for `theme`. Blocks drawn only in a browser show their source until
 * a `PlaymdHostProvider` in the app's client code draws them.
 */
export async function Markdown(
	props: Readonly<Options & { theme?: EngineTheme | undefined }>,
): Promise<ReactElement> {
	const theme = props.theme ?? defaultLightTheme;
	return MarkdownAsync({ ...props, theme, host: hostFor(theme) });
}
