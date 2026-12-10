import { canonicalJson, hashText } from "./hash.js";

/** ADR 0007's palette names. */
export const paletteColors = [
	"red",
	"orange",
	"yellow",
	"green",
	"blue",
	"purple",
	"gray",
] as const;
export type PaletteColor = (typeof paletteColors)[number];

/** Roles of highlighted code tokens; a missing role falls back to a palette entry. */
export type CodeTokenRole =
	| "keyword"
	| "string"
	| "comment"
	| "number"
	| "function"
	| "type"
	| "variable"
	| "punctuation";

/**
 * The consumer's colours, fonts and mode, read by every plugin (FR-022, data-model.md
 * EngineTheme). Values come from the consumer, never from a document.
 */
export interface EngineTheme {
	readonly mode: "light" | "dark";
	readonly paper: string;
	readonly ink: string;
	readonly palette: Readonly<
		Partial<Record<PaletteColor, { readonly text: string; readonly background: string }>>
	>;
	readonly fonts: { readonly body: string; readonly code: string };
	readonly code?: Readonly<Partial<Record<CodeTokenRole, string>>> | undefined;
}

const fonts = {
	body: "system-ui, sans-serif",
	code: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
} as const;

export const defaultLightTheme: EngineTheme = deepFreeze({
	mode: "light",
	paper: "#ffffff",
	ink: "#1f2328",
	palette: {
		red: { text: "#cf222e", background: "#ffebe9" },
		orange: { text: "#bc4c00", background: "#fff1e5" },
		yellow: { text: "#9a6700", background: "#fff8c5" },
		green: { text: "#1a7f37", background: "#dafbe1" },
		blue: { text: "#0969da", background: "#ddf4ff" },
		purple: { text: "#8250df", background: "#fbefff" },
		gray: { text: "#59636e", background: "#eff2f5" },
	},
	fonts,
});

export const defaultDarkTheme: EngineTheme = deepFreeze({
	mode: "dark",
	paper: "#0d1117",
	ink: "#e6edf3",
	palette: {
		red: { text: "#ff7b72", background: "#490202" },
		orange: { text: "#ffa657", background: "#3d1d00" },
		yellow: { text: "#e3b341", background: "#3b2300" },
		green: { text: "#7ee787", background: "#04260f" },
		blue: { text: "#79c0ff", background: "#051d4d" },
		purple: { text: "#d2a8ff", background: "#271052" },
		gray: { text: "#9198a1", background: "#262c36" },
	},
	fonts,
});

/** A short id of a theme's values: equal themes share it, whatever their key order. */
export function themeId(theme: EngineTheme): string {
	return hashText(canonicalJson(theme));
}

function deepFreeze<Value extends object>(value: Value): Value {
	for (const entry of Object.values(value)) {
		if (entry !== null && typeof entry === "object") deepFreeze(entry);
	}
	return Object.freeze(value);
}
