// The public surface of @playmd/core (specs/001-core-react-parity/contracts/public-api.md).
export { createFile, normalizeLineEndings } from "./create-file.js";
export { createProcessor } from "./create-processor.js";
export { filterTree } from "./filter-tree.js";
export { isSyntaxOn } from "./plugins.js";
export { repairBlock } from "./repair-block.js";
export {
	type Block,
	MAX_CONTAINER_DEPTH,
	type SplitResult,
	splitBlocks,
} from "./split/split-blocks.js";
export { toHast, toHastSync } from "./to-hast.js";
export type { AllowElement, BlockKind, CoreOptions, Plugin, UrlTransform } from "./types.js";
export { defaultUrlTransform, remoteImagesUrlTransform } from "./url-transform.js";
