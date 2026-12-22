"use client";
// The plugins whose blocks draw in the browser. Plugin objects hold functions, so they cannot
// cross from the server page as props; the app names them in its own client file (spec 004 R7).
import { mermaidPlugin } from "@playmd/plugin-mermaid";
import { PlaymdHostProvider } from "@playmd/react";
import type { ReactNode } from "react";

const browserPlugins = [mermaidPlugin()];

export function ClientHost({ children }: { readonly children: ReactNode }) {
	return <PlaymdHostProvider plugins={browserPlugins}>{children}</PlaymdHostProvider>;
}
