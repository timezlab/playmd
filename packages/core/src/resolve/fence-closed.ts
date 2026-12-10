import { closesFence, fenceOpener } from "../split/line-scanner.js";

/**
 * Whether a fenced node's text, as written in the document, ends with its closing fence. mdast
 * does not record this: an unclosed fence simply runs to the end of the text. A node that does
 * not start with a fence (indented code) counts as closed.
 */
export function isFenceClosed(written: string, markers: readonly string[]): boolean {
	const lines = written.replace(/\n+$/, "").split("\n");
	const opener = fenceOpener(lines[0] ?? "", markers);
	if (!opener) return true;
	if (lines.length < 2) return false;
	return closesFence(lines.at(-1) ?? "", opener);
}
