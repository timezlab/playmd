import type { Root } from "hast";

declare const sealedBrand: unique symbol;

/**
 * A picture that passed stage 6: made by `sanitizeSvg`, or by the guard over a trusted engine's
 * output. The brand's symbol is not exported, so no other package can name it, and stage 7
 * accepts nothing else (FR-014, ADR 0009).
 */
export type SealedTree = Root & { readonly [sealedBrand]: true };

const sealedTrees = new WeakSet<object>();

/** Core's own maker of sealed trees. Not exported from the package. */
export function markSealed(tree: Root): SealedTree {
	sealedTrees.add(tree);
	return tree as SealedTree;
}

/**
 * Whether core sealed this very tree. A tree that went through an `as` cast, or a copy, is not
 * sealed: the emitter checks this at run time too.
 */
export function isSealed(tree: unknown): tree is SealedTree {
	return typeof tree === "object" && tree !== null && sealedTrees.has(tree);
}
