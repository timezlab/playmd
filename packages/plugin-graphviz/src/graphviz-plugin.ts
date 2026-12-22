import type {
	BlockInput,
	BlockKind,
	EngineTheme,
	InvalidSource,
	ParseResult,
	Plugin,
	Poster,
} from "@playmd/core";
import type { RenderOptions, Viz } from "@viz-js/viz";
import { refuseDot } from "./dot-limits.js";

// Graphviz `dot` fences, drawn by @viz-js/viz as SVG and sealed by core's sanitizer (spec 004
// research R5; data-model.md Diagram plugin). No DOM: the wasm build runs the same in Node and
// in a browser.

/** Measured in spec 004 T036 (docs/reference/render-cost.md). */
const maxSourceLength = 20_000;

let vizLoading: Promise<Viz> | undefined;

/** The engine, loaded with the first block drawn on the page (FR-015). A failed load is retried. */
function loadViz(): Promise<Viz> {
	vizLoading ??= import("@viz-js/viz")
		.then((module) => module.instance())
		.catch((error: unknown) => {
			vizLoading = undefined;
			throw error;
		});
	return vizLoading;
}

/**
 * No attribute is defined for `dot` (research R11): any one is an error, as is a malformed list.
 * A body that asks more of Graphviz than `dot-limits.ts` allows is an error too (SC-008).
 */
function parseDot(input: BlockInput): ParseResult<string> {
	if (input.malformed !== undefined) {
		return { ok: false, reason: `the attribute list is malformed: ${input.malformed}` };
	}
	const names = Object.keys(input.attributes);
	if (names.length > 0) {
		return { ok: false, reason: `dot takes no attributes; remove ${names.join(", ")}` };
	}
	const refused = refuseDot(input.source);
	if (refused !== undefined) return { ok: false, reason: refused };
	return { ok: true, spec: input.source };
}

/** The theme as Graphviz's default attributes (FR-013); the document may still set its own. */
function themeAttributes(theme: EngineTheme): RenderOptions {
	const text = { color: theme.ink, fontcolor: theme.ink, fontname: theme.fonts.body };
	return {
		graphAttributes: { bgcolor: "transparent", ...text },
		nodeAttributes: text,
		edgeAttributes: text,
	};
}

/** Graphviz writes "syntax error in line N" with N counted from the body's first line. */
const errorLine = /\bin line (\d+)\b/;

async function drawDot(source: string, theme: EngineTheme): Promise<Poster | InvalidSource> {
	const viz = await loadViz();
	const result = viz.render(source, { format: "svg", engine: "dot", ...themeAttributes(theme) });
	if (result.status === "success") return { format: "svg", text: result.output };
	const error = result.errors.find((entry) => entry.level !== "warning") ?? result.errors[0];
	const reason = error?.message.trim() || "Graphviz could not read this graph";
	const line = errorLine.exec(reason)?.[1];
	return { format: "invalid", reason, line: line === undefined ? undefined : Number(line) };
}

/** Graphviz diagrams in ```` ```dot ```` fences (contracts/public-api.md). */
export function graphvizPlugin(): Plugin {
	const dot: BlockKind<string> = {
		name: "dot",
		match: { fence: ["dot"] },
		where: "both",
		limits: { maxSourceLength },
		parse: parseDot,
		draw: (source, context) => drawDot(source, context.theme),
	};
	return { name: "graphviz", blockKinds: [dot] };
}
