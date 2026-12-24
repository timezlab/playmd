// Reading a JSON body, and the places in its text that `JSON.parse` does not report.

export type JsonBody =
	| { readonly ok: true; readonly value: unknown }
	| { readonly ok: false; readonly reason: string; readonly line?: number | undefined };

/** V8 writes "(line N column M)" or "at position N"; N is counted in the body. */
function errorLine(message: string, body: string): number | undefined {
	const line = /\bline (\d+)\b/.exec(message)?.[1];
	if (line !== undefined) return Number(line);
	const position = /\bposition (\d+)\b/.exec(message)?.[1];
	if (position === undefined) return undefined;
	return body.slice(0, Number(position)).split("\n").length;
}

export function readJson(body: string): JsonBody {
	try {
		return { ok: true, value: JSON.parse(body) };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return {
			ok: false,
			reason: `the body is not JSON: ${message}`,
			line: errorLine(message, body),
		};
	}
}

export function isJsonObject(value: unknown): value is Readonly<Record<string, unknown>> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The keys of the outermost object in document order, repeated ones too, each with its 1-based
 * line. `JSON.parse` keeps the last of two equal keys and says nothing. `body` has passed
 * `JSON.parse`, so this only tracks strings and nesting.
 */
export function topLevelKeys(body: string): { readonly key: string; readonly line: number }[] {
	const keys: { key: string; line: number }[] = [];
	let depth = 0;
	let line = 1;
	let expectsKey = false;
	for (let at = 0; at < body.length; at++) {
		switch (body.charAt(at)) {
			case "\n":
				line++;
				break;
			case "{":
			case "[":
				depth++;
				expectsKey = depth === 1;
				break;
			case "}":
			case "]":
				depth--;
				break;
			case ",":
				if (depth === 1) expectsKey = true;
				break;
			case '"': {
				const start = at;
				at++;
				while (body.charAt(at) !== '"') at += body.charAt(at) === "\\" ? 2 : 1;
				if (depth === 1 && expectsKey) {
					keys.push({ key: String(JSON.parse(body.slice(start, at + 1))), line });
					expectsKey = false;
				}
				break;
			}
			default:
				break;
		}
	}
	return keys;
}
