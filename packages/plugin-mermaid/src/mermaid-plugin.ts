import type {
	BlockInput,
	BlockKind,
	EngineTheme,
	InvalidSource,
	ParseResult,
	Plugin,
	Poster,
} from "@playmd/core";
import { maxEdges, refuseBody } from "./diagram-types.js";

// Mermaid fences, drawn in the browser only: Mermaid needs the DOM to measure text, and throws
// `document is not defined` in Node (spike S0, question 8). On a server the block shows its
// source, and the browser draws it after hydration (spec 004 research R5, data-model.md Diagram
// plugin). Its SVG is sealed by core like every other engine's.

type Mermaid = typeof import("mermaid")["default"];

/** Measured in the browser suite (spec 004 T043, docs/reference/render-cost.md). */
const maxSourceLength = 20_000;

let loading: Promise<Mermaid> | undefined;

/** The engine, loaded with the first block drawn on the page (FR-015). A failed load is retried. */
function loadMermaid(): Promise<Mermaid> {
	loading ??= import("mermaid")
		.then((module) => module.default)
		.catch((error: unknown) => {
			loading = undefined;
			throw error;
		});
	return loading;
}

function parseMermaid(input: BlockInput): ParseResult<string> {
	if (input.malformed !== undefined) {
		return { ok: false, reason: `the attribute list is malformed: ${input.malformed}` };
	}
	const names = Object.keys(input.attributes);
	if (names.length > 0) {
		return { ok: false, reason: `mermaid takes no attributes; remove ${names.join(", ")}` };
	}
	const refused = refuseBody(input.source);
	return refused === undefined ? { ok: true, spec: input.source } : { ok: false, reason: refused };
}

/** The theme as Mermaid's `base` theme variables (FR-013). */
function themeVariables(theme: EngineTheme): Record<string, string | boolean> {
	const blue = theme.palette.blue ?? { text: theme.ink, background: theme.paper };
	const green = theme.palette.green ?? blue;
	const gray = theme.palette.gray ?? blue;
	return {
		darkMode: theme.mode === "dark",
		background: theme.paper,
		fontFamily: theme.fonts.body,
		primaryColor: blue.background,
		primaryTextColor: theme.ink,
		primaryBorderColor: blue.text,
		secondaryColor: green.background,
		tertiaryColor: gray.background,
		lineColor: theme.ink,
		textColor: theme.ink,
	};
}

/** The line of a parse error, counted in the body, when Mermaid gives one. */
function errorLine(error: unknown): number | undefined {
	const hash = (error as { hash?: { loc?: { first_line?: unknown } } } | null)?.hash;
	const line = hash?.loc?.first_line;
	if (typeof line === "number" && line >= 1) return line;
	const message = error instanceof Error ? error.message : String(error);
	const found = /\bline (\d+)\b/i.exec(message)?.[1];
	return found === undefined ? undefined : Number(found);
}

// `initialize` sets Mermaid's global config, so draws run one at a time. One at a time, every
// draw can use the same element id: the same text then gives the same SVG, whatever was drawn
// before it, and the sealer gives each picture its own scope.
let queue: Promise<unknown> = Promise.resolve();
const renderId = "playmd-mermaid";

async function drawMermaid(source: string, theme: EngineTheme): Promise<Poster | InvalidSource> {
	const mermaid = await loadMermaid();
	mermaid.initialize({
		startOnLoad: false,
		securityLevel: "strict",
		// Labels as SVG text: the sealer drops foreignObject (ADR 0009, FR-011).
		htmlLabels: false,
		theme: "base",
		themeVariables: themeVariables(theme),
		fontFamily: theme.fonts.body,
		maxEdges,
	});
	try {
		await mermaid.parse(source);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { format: "invalid", reason: message.trim(), line: errorLine(error) };
	}
	const { svg } = await mermaid.render(renderId, source);
	return { format: "svg", text: svg };
}

/** Mermaid diagrams in ```` ```mermaid ```` fences, drawn in the browser (contracts/public-api.md). */
export function mermaidPlugin(): Plugin {
	const kind: BlockKind<string> = {
		name: "mermaid",
		match: { fence: ["mermaid"] },
		where: "browser",
		limits: { maxSourceLength },
		parse: parseMermaid,
		draw: (source, context) => {
			const drawing = queue.then(() => drawMermaid(source, context.theme));
			queue = drawing.catch(() => undefined);
			return drawing;
		},
	};
	return { name: "mermaid", blockKinds: [kind] };
}
