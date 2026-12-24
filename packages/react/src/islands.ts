// A plugin's own client components for bound blocks (spec 005 research R6). @playmd/react finds
// them on the plugin and never imports a plugin, so a page without one pays for this lookup only.

import type { BoundData, EngineTheme, Plugin } from "@playmd/core";
import type { ComponentType, ReactNode } from "react";

/** The two client components that make a document react to its reader. */
export interface DocumentIslands {
	/** Wraps a document that has parameters. `document` is the binder's JSON. */
	readonly Document: ComponentType<{ document: unknown; children?: ReactNode }>;
	/**
	 * Wraps one bound block; `children` is its content at the defaults. A picture no server drew
	 * draws itself there, so an island draws only what differs from the defaults.
	 */
	readonly Block: ComponentType<BoundBlockProps>;
}

/** Plain JSON or React nodes only, except `plugins`: the props cross from a Server Component. */
export interface BoundBlockProps {
	/** The block's index among the document's blocks, as the binder got them. */
	readonly id: number;
	readonly kind: string;
	readonly inline: boolean;
	/** Set for a drawn kind: what a redraw needs besides the evaluated body. */
	readonly drawn?: BoundData["drawn"];
	/** `children` is the picture for the defaults: a server drew it. */
	readonly isDrawn: boolean;
	readonly theme?: EngineTheme | undefined;
	/** Absent under Server Components; `usePlaymdHost` then gives the provider's. */
	readonly plugins?: readonly Plugin[] | undefined;
	readonly children?: ReactNode;
}

/** A plugin whose bound blocks react to the reader. */
export interface InteractivePlugin extends Plugin {
	readonly islands: DocumentIslands;
}

/** The islands of the plugin that has a binder, if it brings any. */
export function islandsOf(
	plugins: readonly Plugin[] | null | undefined,
): DocumentIslands | undefined {
	const plugin: (Plugin & Partial<InteractivePlugin>) | undefined = plugins?.find(
		(candidate) => candidate.binder,
	);
	return plugin?.islands;
}
