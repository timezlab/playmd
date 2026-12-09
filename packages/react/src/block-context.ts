"use client";
// The incomplete signal (FR-019, FR-020). A client module: React's server build has no
// createContext (research R7), and only the client-side streaming renderer provides a value.

import { createContext, useContext } from "react";

export const BlockIncompleteContext = createContext(false);

/**
 * Whether the block this component renders in is still incomplete: its fence or container is
 * open, or the stream that carries it is still running. A component that draws (a diagram) or
 * runs (a code cell) does neither while this is true (AGENTS.md rule 3). Outside a streaming
 * render it is `false`.
 */
export function useIsIncomplete(): boolean {
	return useContext(BlockIncompleteContext);
}
