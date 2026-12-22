import {
	type BlockInput,
	type BlockKind,
	type CodeTokenRole,
	type EngineTheme,
	type Plugin,
	themeId,
} from "@playmd/core";
import {
	createHighlighterCore,
	type HighlighterCore,
	type LanguageRegistration,
	type ThemeRegistration,
} from "@shikijs/core";
import { createJavaScriptRegexEngine } from "@shikijs/engine-javascript";
import type { Element } from "hast";
import { builtInLanguages, type LanguageLoader } from "./languages.js";

export interface CodePluginOptions {
	/** Fence language to grammar loader; replaces the built-in map (research R8). */
	readonly languages?: Readonly<Record<string, LanguageLoader>> | undefined;
	/** Longer blocks are not coloured (research R11). Default 100,000 characters. */
	readonly maxSourceLength?: number | undefined;
}

interface CodeSpec {
	readonly source: string;
	readonly language: string;
}

const defaultMaxSourceLength = 100_000;

// TextMate scopes per role. The first matching rule wins in Shiki, so the order matters only
// where scopes overlap, as `storage.type` (a keyword) and `entity.name.type`.
const roleScopes: Readonly<Record<CodeTokenRole, readonly string[]>> = {
	comment: ["comment", "punctuation.definition.comment"],
	string: ["string", "punctuation.definition.string"],
	number: ["constant.numeric", "constant.language", "constant.character"],
	keyword: ["keyword", "storage", "keyword.control", "storage.type", "storage.modifier"],
	function: ["entity.name.function", "support.function", "meta.function-call"],
	type: ["entity.name.type", "entity.name.class", "support.type", "support.class"],
	variable: ["variable", "variable.parameter", "entity.name.tag"],
	punctuation: ["punctuation", "keyword.operator", "meta.brace"],
};

/** The palette entry a role falls back to when the theme has no colour for it (EngineTheme.code). */
const roleFallback: Readonly<Record<CodeTokenRole, keyof EngineTheme["palette"] | "ink">> = {
	comment: "gray",
	string: "blue",
	number: "blue",
	keyword: "red",
	function: "purple",
	type: "orange",
	variable: "ink",
	punctuation: "ink",
};

/**
 * A Shiki theme built from the consumer's theme: no colour comes from the plugin or from a
 * bundled Shiki theme (FR-022).
 */
function shikiTheme(theme: EngineTheme, name: string): ThemeRegistration {
	const colourOf = (role: CodeTokenRole): string => {
		const fallback = roleFallback[role];
		return (
			theme.code?.[role] ??
			(fallback === "ink" ? theme.ink : (theme.palette[fallback]?.text ?? theme.ink))
		);
	};
	const roles = Object.keys(roleScopes) as CodeTokenRole[];
	return {
		name,
		type: theme.mode,
		colors: { "editor.background": theme.paper, "editor.foreground": theme.ink },
		settings: [
			{ settings: { foreground: theme.ink, background: theme.paper } },
			...roles.map((role) => ({
				scope: [...roleScopes[role]],
				settings: { foreground: colourOf(role) },
			})),
		],
	};
}

/** The grammars a loader resolved to: a module's default export, or the array itself. */
function registrations(loaded: unknown): LanguageRegistration[] {
	const value =
		typeof loaded === "object" && loaded !== null && "default" in loaded ? loaded.default : loaded;
	const list = Array.isArray(value) ? value : [value];
	const valid = list.filter(
		(entry): entry is LanguageRegistration =>
			typeof entry === "object" && entry !== null && typeof entry.name === "string",
	);
	if (valid.length === 0) throw new Error("the language loader returned no grammar");
	return valid;
}

/**
 * One highlighter per plugin instance, made on first use. Grammars and themes load once each;
 * a failed load is forgotten, so the next draw tries again.
 */
function createDrawer(languages: Readonly<Record<string, LanguageLoader>>) {
	let highlighter: Promise<HighlighterCore> | undefined;
	const loadedLanguages = new Map<string, Promise<string>>();
	const loadedThemes = new Map<string, Promise<string>>();

	const getHighlighter = () => {
		highlighter ??= createHighlighterCore({
			themes: [],
			langs: [],
			engine: createJavaScriptRegexEngine(),
		});
		return highlighter;
	};

	const once = (map: Map<string, Promise<string>>, key: string, load: () => Promise<string>) => {
		let loading = map.get(key);
		if (!loading) {
			loading = load();
			map.set(key, loading);
			loading.catch(() => map.delete(key));
		}
		return loading;
	};

	const language = (name: string, loader: LanguageLoader) =>
		once(loadedLanguages, name, async () => {
			const grammars = registrations(await loader());
			await (await getHighlighter()).loadLanguage(...grammars);
			// A grammar's own dependencies come first; the language itself is last.
			return grammars[grammars.length - 1]?.name ?? name;
		});

	const theme = (engineTheme: EngineTheme) => {
		const name = `playmd-${themeId(engineTheme)}`;
		return once(loadedThemes, name, async () => {
			await (await getHighlighter()).loadTheme(shikiTheme(engineTheme, name));
			return name;
		});
	};

	return async (spec: CodeSpec, engineTheme: EngineTheme) => {
		const loader = languages[spec.language];
		// A language with no grammar is a plain code block (FR-019): the host shows the fallback.
		if (!loader) throw new Error(`no grammar for "${spec.language}"`);
		const [lang, themeName, shiki] = await Promise.all([
			language(spec.language, loader),
			theme(engineTheme),
			getHighlighter(),
		]);
		// No per-line time limit: Shiki's default (500 ms) cuts a line short on a busy machine, so
		// the same block would draw differently on the server and in the browser, and the cache
		// would keep the cut picture. The size cap (maxSourceLength) bounds the work instead.
		return shiki.codeToHast(spec.source, { lang, theme: themeName, tokenizeTimeLimit: 0 });
	};
}

/** A plain `pre > code`, as S2 renders a fence: what an unknown language shows (FR-019). */
function plainCode(input: BlockInput): Element {
	return {
		type: "element",
		tagName: "pre",
		properties: {},
		children: [
			{
				type: "element",
				tagName: "code",
				properties: input.language ? { className: [`language-${input.language}`] } : {},
				children: [{ type: "text", value: `${input.source}\n` }],
			},
		],
	};
}

/** Code fences coloured by Shiki with the JavaScript regex engine (contracts/public-api.md). */
export function codePlugin(options: CodePluginOptions = {}): Plugin {
	const languages = options.languages ?? builtInLanguages;
	const draw = createDrawer(languages);
	const code: BlockKind<CodeSpec> = {
		name: "code",
		match: { fence: "*" },
		where: "both",
		limits: { maxSourceLength: options.maxSourceLength ?? defaultMaxSourceLength },
		// Attributes are for other kinds (`run=auto`); a malformed list still renders the code.
		parse: (input) => ({
			ok: true,
			spec: { source: input.source, language: (input.language ?? "").toLowerCase() },
		}),
		draw: async (spec, context) => ({
			format: "trusted-hast",
			engine: "shiki",
			tree: await draw(spec, context.theme),
		}),
		fallback: plainCode,
	};
	return { name: "code", blockKinds: [code] };
}
