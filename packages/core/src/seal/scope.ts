import { hashText } from "../hash.js";

/** What a picture's scope is made from (data-model.md Scope, ADR 0009). */
export interface ScopeInput {
	readonly source: string;
	readonly themeId: string;
	/** The absolute start offset of the block in the normalized document. */
	readonly position: number;
}

/**
 * The prefix of every id, selector, keyframe and font name in one picture. The server and the
 * browser derive the same scope for the same block (FR-015).
 */
export function scopeOf(input: ScopeInput): string {
	return `pm-${hashText(`${input.source}\0${input.themeId}\0${input.position}`)}`;
}
