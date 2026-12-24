// CSV by RFC 4180 with a header row (research R11), and one addition: spaces and tabs around a
// cell are dropped, because "year, revenue" is how people write it. Quotes keep them.

export interface CsvCell {
	readonly text: string;
	/** Quoted: text, whatever it looks like. */
	readonly isQuoted: boolean;
}

export interface CsvRow {
	/** The 1-based line of the body the row starts on. */
	readonly line: number;
	readonly cells: readonly CsvCell[];
}

export type ParsedCsv =
	| { readonly ok: true; readonly rows: readonly CsvRow[] }
	| { readonly ok: false; readonly reason: string; readonly line: number };

const spaces = /[ \t]*/y;
const plainCell = /[^,\n]*/y;
const quotedCell = /"((?:[^"]|"")*)"/y;

/** Every row of `body`, the header first. Lines with nothing on them at the end are dropped. */
export function parseCsv(body: string): ParsedCsv {
	const text = body.replace(/\r\n?/g, "\n").trimEnd();
	const rows: CsvRow[] = [];
	if (text === "") return { ok: true, rows };
	let at = 0;
	let line = 1;
	const read = (pattern: RegExp): RegExpExecArray | null => {
		pattern.lastIndex = at;
		const match = pattern.exec(text);
		if (match) at = pattern.lastIndex;
		return match;
	};
	for (;;) {
		const cells: CsvCell[] = [];
		const rowLine = line;
		do {
			read(spaces);
			if (text.charAt(at) !== '"') {
				cells.push({ text: (read(plainCell)?.[0] ?? "").trimEnd(), isQuoted: false });
				continue;
			}
			const quoted = read(quotedCell)?.[1];
			if (quoted === undefined) return { ok: false, reason: "a quoted cell is never closed", line };
			read(spaces);
			if (at < text.length && !/[,\n]/.test(text.charAt(at))) {
				return { ok: false, reason: "unexpected text after a quoted cell", line };
			}
			cells.push({ text: quoted.replaceAll('""', '"'), isQuoted: true });
			line += quoted.split("\n").length - 1;
		} while (text.charAt(at) === "," && ++at);
		rows.push({ line: rowLine, cells });
		if (at >= text.length) return { ok: true, rows };
		at++;
		line++;
	}
}
