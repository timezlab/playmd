import { isSealed, type SealedTree } from "@playmd/core";
import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import type { ReactElement } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";

/**
 * Stage 7 for a poster: the only function that turns a picture into React elements. It takes a
 * `SealedTree` (FR-014), and it checks at run time that core sealed this very tree, so a tree
 * cast with `as` is refused too (research R6). A refused tree gives `null`; the caller shows the
 * block's fallback. Exported for the type test and for plugins of later slices.
 */
export function emitSealed(tree: SealedTree): ReactElement | null {
	if (!isSealed(tree)) return null;
	return toJsxRuntime(tree, { Fragment, ignoreInvalidStyle: true, jsx, jsxs, passKeys: true });
}
