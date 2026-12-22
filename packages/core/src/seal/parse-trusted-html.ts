// KaTeX's HTML to hast. Split out of seal-trusted.ts in spec 004 (research R1): it carries the
// HTML5 parser (parse5), so drawAndSeal loads it only when the first trusted-html poster is sealed.
import type { Root } from "hast";
import { fromHtml } from "hast-util-from-html";

/** KaTeX's HTML, parsed by the same HTML5 parser on the server and in the browser. */
export function parseTrustedHtml(text: string): Root {
	return fromHtml(text, { fragment: true });
}
