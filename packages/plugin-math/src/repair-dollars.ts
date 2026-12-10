/**
 * The math plugin's stage 2 repair (research R2): close a half-typed `$` or `$$` at the end of
 * the last open block, with the opener and closer rules of the dollar syntax, so that the rest
 * of the line does not flip between text and math while it streams. It only appends.
 *
 * Not repaired:
 * - a `$$` fence or a code fence: whether it is open is the block's `closed` flag;
 * - an opener followed by a digit ("it costs $5 and"): most likely a price, and a wrong guess
 *   would show a price as math until the line ends;
 * - text that ends in a space: a closer needs a non-space character before it.
 */
export function repairDollars(text: string): string {
	const newline = text.endsWith("\n") ? "\n" : "";
	const body = text.slice(0, text.length - newline.length);
	const firstLine = body.split("\n", 1)[0] ?? "";
	if (body === "" || /^ {0,3}(\${2}|`{3}|~{3})/.test(firstLine)) return text;

	let open: { readonly size: number; readonly start: number } | undefined;
	let index = 0;
	while (index < body.length) {
		const char = body.charAt(index);
		if (char === "\\") {
			index += 2;
		} else if (char === "`" && !open) {
			index = afterCodeSpan(body, index);
		} else if (char === "$") {
			const run = runLength(body, index, "$");
			const before = body.charAt(index - 1);
			const after = body.charAt(index + run);
			if (!open) {
				if (run <= 2 && after !== "" && !/\s/.test(after) && before !== "$") {
					open = { size: run, start: index };
				}
			} else if (run === open.size && !/\s/.test(before) && !/[0-9]/.test(after)) {
				open = undefined;
			}
			index += run;
		} else if (char === "\n" && /^\n[ \t]*(\n|$)/.test(body.slice(index))) {
			// A blank line ends the paragraph: math does not cross it.
			open = undefined;
			index++;
		} else {
			index++;
		}
	}

	if (!open) return text;
	if (/^[0-9]/.test(body.slice(open.start + open.size)) || /\s$/.test(body)) return text;
	return `${body}${"$".repeat(open.size)}${newline}`;
}

function runLength(text: string, start: number, char: string): number {
	let end = start;
	while (text.charAt(end) === char) end++;
	return end - start;
}

/** The index after a code span that starts at `start`, or after its backticks if it is open. */
function afterCodeSpan(text: string, start: number): number {
	const size = runLength(text, start, "`");
	let index = text.indexOf("`", start + size);
	while (index !== -1) {
		const run = runLength(text, index, "`");
		if (run === size) return index + run;
		index = text.indexOf("`", index + run);
	}
	return start + size;
}
