import type { Poster } from "../types.js";
import { guardTrusted } from "./guard-trusted.js";
import type { SealResult } from "./seal.js";
import { markSealed } from "./sealed.js";

/**
 * Stage 6 as `drawAndSeal` runs it (spec 004 research R1): the same rules as `seal`, with each
 * format's parser loaded by `import()` the first time a poster of that format is sealed, so a
 * page that draws no SVG never fetches css-tree, and one that draws no KaTeX never fetches
 * parse5. A sealer that fails to load gives a failure, so the block shows its fallback and the
 * raw picture never reaches the page (FR-002). Never rejects.
 */
export async function sealLazily(
	poster: Poster,
	options: { readonly scope: string },
): Promise<SealResult> {
	try {
		switch (poster.format) {
			case "svg": {
				const { sanitizeSvg } = await import("./sanitize-svg.js");
				const result = sanitizeSvg(poster.text, options);
				return result.ok ? { ok: true, tree: result.tree } : result;
			}
			case "trusted-html": {
				const { parseTrustedHtml } = await import("./parse-trusted-html.js");
				return { ok: true, tree: markSealed(guardTrusted(parseTrustedHtml(poster.text))) };
			}
			case "trusted-hast":
				return { ok: true, tree: markSealed(guardTrusted(poster.tree)) };
			default:
				return { ok: false, reason: "unknown poster format" };
		}
	} catch (error) {
		return { ok: false, reason: `the picture could not be sealed: ${String(error)}` };
	}
}
