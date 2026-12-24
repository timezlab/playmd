"use client";
// The browser host and the plugins a client block uses to draw (research R7). A client module:
// React's server build has no createContext.

import { createBrowserHost, type EngineTheme, type Plugin, type RenderHost } from "@playmd/core";
import { createContext, type ReactElement, type ReactNode, useContext } from "react";

/** What `PlaymdHostProvider` gives the blocks below it. */
export interface PlaymdHostValue {
	readonly host?: RenderHost | undefined;
	/** The plugins whose kinds draw in the browser. Needed under Server Components, where a
	 * server-rendered block cannot pass functions to the client. */
	readonly plugins?: readonly Plugin[] | undefined;
	readonly theme?: EngineTheme | undefined;
}

export const PlaymdHostContext = createContext<PlaymdHostValue>({});

/** Give the blocks below one host, the plugins they draw with, and a theme. */
export function PlaymdHostProvider(
	props: PlaymdHostValue & { readonly children?: ReactNode },
): ReactElement {
	const { children, ...value } = props;
	return <PlaymdHostContext.Provider value={value}>{children}</PlaymdHostContext.Provider>;
}

let defaultHost: RenderHost | undefined;

/** One browser host per module, for blocks with no provider: its cache serves the whole page. */
function defaultBrowserHost(): RenderHost {
	defaultHost ??= createBrowserHost();
	return defaultHost;
}

/** The host, plugins and theme for the calling block, with the page's default host. */
export function usePlaymdHost(): PlaymdHostValue & { readonly host: RenderHost } {
	const context = useContext(PlaymdHostContext);
	return { ...context, host: context.host ?? defaultBrowserHost() };
}
