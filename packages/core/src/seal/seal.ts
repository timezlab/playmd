import type { Poster } from "../types.js";
import { sanitizeSvg } from "./sanitize-svg.js";
import { guardTrusted, parseTrustedHtml } from "./seal-trusted.js";
import { markSealed, type SealedTree } from "./sealed.js";

/**
 * Stage 6's answer for one poster. `invalid` is passed on from the host when the kind found the
 * text wrong (data-model.md SealResult.invalid).
 */
export type SealResult =
	| { readonly ok: true; readonly tree: SealedTree }
	| {
			readonly ok: false;
			readonly reason: string;
			readonly invalid?: { readonly line?: number | undefined } | undefined;
	  };

/**
 * Stage 6 (ADR 0008 rule 4): every poster format becomes a sealed tree, or a rejection that the
 * caller shows as the kind's fallback (FR-013). Never throws.
 */
export function seal(poster: Poster, options: { readonly scope: string }): SealResult {
	try {
		switch (poster.format) {
			case "svg": {
				const result = sanitizeSvg(poster.text, options);
				return result.ok ? { ok: true, tree: result.tree } : result;
			}
			case "trusted-html":
				return { ok: true, tree: markSealed(guardTrusted(parseTrustedHtml(poster.text))) };
			case "trusted-hast":
				return { ok: true, tree: markSealed(guardTrusted(poster.tree)) };
			default:
				return { ok: false, reason: "unknown poster format" };
		}
	} catch (error) {
		return { ok: false, reason: `the picture could not be sealed: ${String(error)}` };
	}
}
