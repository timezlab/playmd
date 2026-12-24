// The public surface of @playmd/core (specs/001-core-react-parity/contracts/public-api.md, as
// extended by specs 002 to 005).
export { createFile, normalizeLineEndings } from "./create-file.js";
export { createProcessor } from "./create-processor.js";
export { filterTree } from "./filter-tree.js";
export { canonicalJson } from "./hash.js";
export {
	createBrowserHost,
	createServerHost,
	type HostOptions,
	type PosterResult,
	type RenderHost,
} from "./host/create-host.js";
export { type InfoString, parseInfoString } from "./info-string.js";
export { isSyntaxOn } from "./plugins.js";
export { repairBlock } from "./repair-block.js";
export {
	type BlockData,
	type BoundData,
	drawAndSeal,
	fallbackElement,
	invalidContent,
	type ReadyBlock,
	type ResolvedBlock,
} from "./resolve/resolve-blocks.js";
export {
	type SanitizeOptions,
	type SanitizeResult,
	sanitizeSvg,
} from "./seal/sanitize-svg.js";
export { type ScopeInput, scopeOf } from "./seal/scope.js";
export { type SealResult, seal } from "./seal/seal.js";
export { isSealed, type SealedTree } from "./seal/sealed.js";
export {
	type Block,
	MAX_CONTAINER_DEPTH,
	type SplitResult,
	splitBlocks,
} from "./split/split-blocks.js";
export type { ContainerData } from "./syntax/to-hast-handlers.js";
export {
	type CodeTokenRole,
	defaultDarkTheme,
	defaultLightTheme,
	type EngineTheme,
	type PaletteColor,
	paletteColors,
	themeId,
} from "./theme.js";
export { resolveTree, toHast, toHastSync } from "./to-hast.js";
export type {
	AllowElement,
	BlockInput,
	BlockKind,
	BlockMatch,
	BoundBlockKind,
	BoundBody,
	BoundContent,
	CoreOptions,
	DocumentBinder,
	DocumentBinding,
	DrawContext,
	DrawnBlockKind,
	InvalidSource,
	LayoutBlockKind,
	LayoutContext,
	MarkdownExtension,
	ParseResult,
	Plugin,
	Poster,
	UrlTransform,
	Where,
} from "./types.js";
export { defaultUrlTransform, remoteImagesUrlTransform } from "./url-transform.js";
