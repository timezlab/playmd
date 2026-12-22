// What a DOT body may ask of Graphviz (spec 004 SC-008; docs/reference/render-cost.md).
// Graphviz lays out on the thread that called it, so the host's timer cannot stop it: these
// bounds are checked in `parse`, before the engine sees the body. Measured on the dev machine:
// a dense graph of 150 edges lays out in about 0.3 s with `dot`, but 4 KB of the same graph
// (260 edges) takes 4 s; `circo` and `fdp` take 2 to 4 s at 150 edges; and on 30 nodes,
// `maxiter=10000000` keeps `neato` busy for 104 s, as `nslimit` and its kin do for `dot`.

export const maxEdges = 150;

const allowedLayouts: ReadonlySet<string> = new Set([
	"dot",
	"neato",
	"twopi",
	"osage",
	"patchwork",
]);

/** Attributes that set how many passes a layout may make. */
const refusedAttributes: ReadonlySet<string> = new Set([
	"nslimit",
	"nslimit1",
	"mclimit",
	"searchsize",
	"remincross",
	"maxiter",
	"epsilon",
]);

const keywords: ReadonlySet<string> = new Set([
	"node",
	"edge",
	"graph",
	"digraph",
	"subgraph",
	"strict",
]);

// DOT's IDs: a name, or a numeral such as -1.5 or .5 (the DOT language reference).
// Sticky: each matches at `lastIndex` only, so the body is never copied per token.
const identifier = /[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*/y;
const numeral = /-?(?:\.\d+|\d+(?:\.\d*)?)/y;

type Token =
	| { readonly kind: "id"; readonly text: string; readonly keyword: boolean }
	| { readonly kind: "edge" }
	| { readonly kind: "punct"; readonly text: string };

function matchesAt(pattern: RegExp, source: string, index: number): boolean {
	pattern.lastIndex = index;
	return pattern.test(source);
}

/** The end of a comment or string that starts at `start`, or the end of the text if unclosed. */
function endOf(source: string, start: number, close: string): number {
	const end = source.indexOf(close, start);
	return end === -1 ? source.length : end + close.length;
}

/** A double-quoted string from `start` (its opening quote): its value and where it ends. */
function quoted(source: string, start: number): { value: string; end: number } {
	let value = "";
	let index = start + 1;
	while (index < source.length && source[index] !== '"') {
		if (source[index] === "\\" && source[index + 1] === "\n") index += 2;
		else if (source[index] === "\\" && source[index + 1] === '"') {
			value += '"';
			index += 2;
		} else value += source[index++];
	}
	return { value, end: index + 1 };
}

/** An HTML string from `start` (its first `<`), matched by depth as Graphviz reads it. */
function html(source: string, start: number): { value: string; end: number } {
	let depth = 0;
	let index = start;
	while (index < source.length) {
		const char = source[index++];
		if (char === "<") depth++;
		else if (char === ">" && --depth === 0) break;
	}
	return { value: source.slice(start + 1, index - 1), end: index };
}

/** Skips spaces and comments from `index`. */
function skipBlank(source: string, from: number): number {
	let index = from;
	for (;;) {
		const char = source[index];
		if (char === undefined) return index;
		if (/\s/.test(char)) index++;
		else if (source.startsWith("//", index)) index = endOf(source, index, "\n");
		else if (source.startsWith("/*", index)) index = endOf(source, index, "*/");
		else if (char === "#" && (index === 0 || source[index - 1] === "\n")) {
			index = endOf(source, index, "\n");
		} else return index;
	}
}

/** DOT's tokens, as far as these bounds need them: IDs, edge operators and punctuation. */
function tokenize(source: string): Token[] {
	const tokens: Token[] = [];
	let index = skipBlank(source, 0);
	while (index < source.length) {
		const char = source[index] ?? "";
		const next = source[index + 1];
		if (char === '"') {
			// `"a" + "b"` is one ID, "ab".
			let { value, end } = quoted(source, index);
			for (;;) {
				const plus = skipBlank(source, end);
				if (source[plus] !== "+") break;
				const after = skipBlank(source, plus + 1);
				if (source[after] !== '"') break;
				const part = quoted(source, after);
				value += part.value;
				end = part.end;
			}
			tokens.push({ kind: "id", text: value, keyword: false });
			index = end;
		} else if (char === "<") {
			const { value, end } = html(source, index);
			tokens.push({ kind: "id", text: value, keyword: false });
			index = end;
		} else if (char === "-" && (next === ">" || next === "-")) {
			tokens.push({ kind: "edge" });
			index += 2;
		} else if (/[A-Za-z_\u0080-\uffff]/.test(char)) {
			identifier.lastIndex = index;
			const word = identifier.exec(source)?.[0] ?? char;
			tokens.push({ kind: "id", text: word, keyword: keywords.has(word.toLowerCase()) });
			index += word.length;
		} else if (matchesAt(numeral, source, index)) {
			numeral.lastIndex = index;
			const number = numeral.exec(source)?.[0] ?? char;
			tokens.push({ kind: "id", text: number, keyword: false });
			index += number.length;
		} else {
			tokens.push({ kind: "punct", text: char });
			index++;
		}
		index = skipBlank(source, index);
	}
	return tokens;
}

interface Group {
	nodes: number;
	last: number;
	pendingLeft: number | undefined;
}

/**
 * Why Graphviz may not draw this body, or `undefined`. The edge count is an upper bound: an
 * edge between two sets counts every pair, and a set's size counts every ID inside it.
 */
export function refuseDot(source: string): string | undefined {
	const tokens = tokenize(source);
	const groups: Group[] = [{ nodes: 0, last: 0, pendingLeft: undefined }];
	let inAttributes = 0;
	let edges = 0;
	let assigning: string | undefined;

	const operand = (group: Group, size: number) => {
		if (group.pendingLeft !== undefined) edges += group.pendingLeft * size;
		group.pendingLeft = undefined;
		group.last = size;
	};

	for (const [index, token] of tokens.entries()) {
		if (token.kind === "punct" && token.text === "=") {
			const name = tokens[index - 1];
			assigning = name?.kind === "id" ? name.text : undefined;
			if (assigning !== undefined && refusedAttributes.has(assigning)) {
				return `the ${assigning} attribute is refused: it sets how long Graphviz may work`;
			}
			continue;
		}
		if (assigning === "layout") {
			const value = token.kind === "id" ? token.text : undefined;
			if (value === undefined || !allowedLayouts.has(value)) {
				const allowed = [...allowedLayouts].join(", ");
				return `layout=${value ?? "?"} is refused: use one of ${allowed}`;
			}
		}
		assigning = undefined;

		const group = groups.at(-1);
		if (group === undefined) break;
		if (token.kind === "punct" && token.text === "[") inAttributes++;
		else if (token.kind === "punct" && token.text === "]")
			inAttributes = Math.max(0, inAttributes - 1);
		// An attribute list holds no node and no edge.
		else if (inAttributes > 0) continue;
		else if (token.kind === "punct" && token.text === "{") {
			groups.push({ nodes: 0, last: 0, pendingLeft: undefined });
		} else if (token.kind === "punct" && token.text === "}" && groups.length > 1) {
			groups.pop();
			const parent = groups.at(-1);
			if (parent) {
				parent.nodes += group.nodes;
				operand(parent, group.nodes);
			}
		} else if (token.kind === "edge") group.pendingLeft = group.last;
		else if (token.kind === "id" && !token.keyword) {
			group.nodes++;
			operand(group, 1);
		}
		if (edges > maxEdges) {
			return `the graph has more than ${maxEdges} edges (${edges} counted so far); the cap is ${maxEdges}`;
		}
	}
	return undefined;
}
