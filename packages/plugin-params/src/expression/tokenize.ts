// Text of a formula to tokens (contracts/expression-language.md, "Grammar").

export type Token =
	| { readonly type: "number"; readonly value: number; readonly at: number }
	| { readonly type: "text"; readonly value: string; readonly at: number }
	| { readonly type: "name"; readonly value: string; readonly at: number }
	| { readonly type: "symbol"; readonly value: string; readonly at: number };

export type Tokens =
	| { readonly ok: true; readonly tokens: readonly Token[] }
	| { readonly ok: false; readonly reason: string };

const maxNameLength = 64;

const spacePattern = /[ \t\r\n]+/y;
const numberPattern = /\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const namePattern = /[A-Za-z_][A-Za-z0-9_]*/y;
// Longer symbols first, so that "<=" is not read as "<" and "=".
const symbolPattern = /&&|\|\||==|!=|<=|>=|[<>+\-*/%!?:(),]/y;

/** What an author who knows another language most likely meant. */
const hints: ReadonlyMap<string, string> = new Map([
	["^", "use pow(x, y)"],
	["=", "use == to compare"],
	["&", "use &&"],
	["|", "use ||"],
]);

/** `at` is the 0-based offset of the character; a reader counts from 1. */
export function unexpected(what: string, at: number, hint?: string): string {
	return `unexpected "${what}" at character ${at + 1}${hint ? `; ${hint}` : ""}`;
}

export function tokenize(source: string): Tokens {
	const tokens: Token[] = [];
	let at = 0;
	const read = (pattern: RegExp): string | undefined => {
		pattern.lastIndex = at;
		return pattern.exec(source)?.[0];
	};
	while (at < source.length) {
		const space = read(spacePattern);
		if (space !== undefined) {
			at += space.length;
			continue;
		}
		const number = read(numberPattern);
		if (number !== undefined) {
			tokens.push({ type: "number", value: Number(number), at });
			at += number.length;
			continue;
		}
		const name = read(namePattern);
		if (name !== undefined) {
			if (name.length > maxNameLength) {
				return { ok: false, reason: `a name can have at most ${maxNameLength} characters` };
			}
			tokens.push({ type: "name", value: name, at });
			at += name.length;
			continue;
		}
		const symbol = read(symbolPattern);
		if (symbol !== undefined) {
			tokens.push({ type: "symbol", value: symbol, at });
			at += symbol.length;
			continue;
		}
		const character = String.fromCodePoint(source.codePointAt(at) ?? 0);
		if (character !== '"' && character !== "'") {
			return { ok: false, reason: unexpected(character, at, hints.get(character)) };
		}
		const text = readText(source, at, character);
		if ("reason" in text) return { ok: false, reason: text.reason };
		tokens.push({ type: "text", value: text.value, at });
		at = text.end;
	}
	return { ok: true, tokens };
}

function readText(
	source: string,
	start: number,
	quote: string,
): { readonly value: string; readonly end: number } | { readonly reason: string } {
	let value = "";
	for (let at = start + 1; at < source.length; at++) {
		const character = source.charAt(at);
		if (character === quote) return { value, end: at + 1 };
		if (character !== "\\") {
			value += character;
			continue;
		}
		const escaped = source.charAt(at + 1);
		if (escaped !== '"' && escaped !== "'" && escaped !== "\\") {
			return { reason: unexpected("\\", at, "only \\\\, \\\" and \\' are escapes") };
		}
		value += escaped;
		at++;
	}
	return { reason: `the text that starts at character ${start + 1} is never closed` };
}
