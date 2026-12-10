/** A code fence's info string, read (ADR 0010, data-model.md InfoString). */
export interface InfoString {
	readonly language?: string | undefined;
	readonly attributes: Readonly<Record<string, string | true>>;
	/** Why the attribute list was ignored; the language is kept either way. */
	readonly malformed?: string | undefined;
}

const tokenPattern = /^[\w.-]+/;

/**
 * Read ```` ```lang {key=value key="quoted value" flag} ````: the language first, then an
 * optional attribute list where a bare key is a flag. Takes the whole info string (remark's
 * `lang` and `meta` joined by a space). A malformed list keeps the language, gives no
 * attributes and says why. Never throws.
 */
export function parseInfoString(info: string | null | undefined): InfoString {
	const text = (info ?? "").trim();
	const languageMatch = /^[^\s{]+/.exec(text);
	const language = languageMatch?.[0];
	const rest = text.slice(language?.length ?? 0).trim();
	if (rest === "") return { language, attributes: {} };

	const list = readList(rest);
	return "reason" in list
		? { language, attributes: {}, malformed: list.reason }
		: { language, attributes: list.attributes };
}

function readList(
	text: string,
): { attributes: Record<string, string | true> } | { reason: string } {
	if (!text.startsWith("{")) return { reason: "text after the language is not an attribute list" };
	const attributes: Record<string, string | true> = Object.create(null);
	let index = 1;
	for (;;) {
		while (index < text.length && /\s/.test(text.charAt(index))) index++;
		if (index >= text.length) return { reason: "the attribute list is not closed with `}`" };
		if (text.charAt(index) === "}") {
			if (text.slice(index + 1).trim() !== "") return { reason: "text after the attribute list" };
			return { attributes: { ...attributes } };
		}
		const key = tokenPattern.exec(text.slice(index))?.[0];
		if (!key) return { reason: `unexpected \`${text.charAt(index)}\` in the attribute list` };
		index += key.length;
		if (text.charAt(index) !== "=") {
			attributes[key] = true;
			continue;
		}
		index++;
		if (text.charAt(index) === '"') {
			const quoted = readQuoted(text, index);
			if (quoted === undefined) return { reason: `the value of \`${key}\` has no closing quote` };
			attributes[key] = quoted.value;
			index = quoted.end;
			continue;
		}
		const value = tokenPattern.exec(text.slice(index))?.[0];
		if (!value) return { reason: `\`${key}=\` has no value` };
		attributes[key] = value;
		index += value.length;
	}
}

function readQuoted(text: string, open: number): { value: string; end: number } | undefined {
	let value = "";
	for (let index = open + 1; index < text.length; index++) {
		const character = text.charAt(index);
		if (character === "\\" && text.charAt(index + 1) === '"') {
			value += '"';
			index++;
		} else if (character === '"') {
			return { value, end: index + 1 };
		} else {
			value += character;
		}
	}
	return undefined;
}
