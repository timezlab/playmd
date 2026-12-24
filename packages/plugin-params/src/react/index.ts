// Not a client module: a Server Component calls `paramsPlugin()`, and only the islands it holds
// are client references (contracts/public-api.md, "@playmd/plugin-params").
import type { InteractivePlugin } from "@playmd/react";
import { staticParamsPlugin } from "../params-plugin.js";
import { BlockIsland } from "./block-island.js";
import { DocumentIsland } from "./document-island.js";

export { ParamsUrlState } from "./params-url-state.js";

/** Parameters, formulas and the blocks that read them, with controls a reader can move. */
export function paramsPlugin(): InteractivePlugin {
	return {
		...staticParamsPlugin(),
		islands: { Document: DocumentIsland, Block: BlockIsland },
	};
}
