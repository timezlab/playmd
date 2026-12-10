import { hashText } from "../hash.js";
import type { ReadyBlock } from "../resolve/resolve-blocks.js";
import { defaultLightTheme, type EngineTheme, themeId } from "../theme.js";
import type { BlockKind, Poster } from "../types.js";
import { Lru } from "./lru.js";

/** A host's answer for one block: a poster to seal, or why there is none. */
export type PosterResult =
	| { readonly ok: true; readonly poster: Poster }
	| { readonly ok: false; readonly reason: string };

/** The place that draws (stage 5, data-model.md Host). */
export interface RenderHost {
	readonly side: "server" | "browser";
	readonly theme: EngineTheme;
	/**
	 * Draw a ready block. Never rejects: a side the kind does not allow, a throw or a rejection
	 * gives `ok: false`, and the caller shows the kind's fallback (FR-007, FR-009).
	 */
	draw(kind: BlockKind, block: ReadyBlock, theme?: EngineTheme): Promise<PosterResult>;
}

export interface HostOptions {
	readonly theme?: EngineTheme | undefined;
	/** Posters kept, least recently used dropped first. Default 500. */
	readonly cacheSize?: number | undefined;
}

const defaultCacheSize = 500;

/** A host for a server render: draws kinds with `where` `"server"` or `"both"`. */
export function createServerHost(options: HostOptions = {}): RenderHost {
	return createHost("server", options);
}

/** A host for the reader's browser: draws kinds with `where` `"browser"` or `"both"`. */
export function createBrowserHost(options: HostOptions = {}): RenderHost {
	return createHost("browser", options);
}

function createHost(side: "server" | "browser", options: HostOptions): RenderHost {
	const hostTheme = options.theme ?? defaultLightTheme;
	// The value is the drawing in flight or done, so two blocks with one key share one draw
	// (US3 scenario 4). Failures are not kept.
	const cache = new Lru<string, Promise<PosterResult>>(options.cacheSize ?? defaultCacheSize);

	return {
		side,
		theme: hostTheme,
		draw(kind, block, theme = hostTheme) {
			const where = kind.where ?? "both";
			if (typeof kind.draw !== "function" || (where !== "both" && where !== side)) {
				return Promise.resolve({ ok: false, reason: `"${kind.name}" is not drawn on the ${side}` });
			}
			const key = cacheKey(kind, block, theme);
			const cached = cache.get(key);
			if (cached) return cached;
			const drawing = drawSafely(kind, block, theme, side);
			cache.set(key, drawing);
			void drawing.then((result) => {
				if (!result.ok) cache.delete(key);
			});
			return drawing;
		},
	};
}

async function drawSafely(
	kind: BlockKind,
	block: ReadyBlock,
	theme: EngineTheme,
	side: "server" | "browser",
): Promise<PosterResult> {
	try {
		if (typeof kind.draw !== "function") return { ok: false, reason: "not a drawn kind" };
		const poster = await kind.draw(block.spec, { theme, side, input: block.input });
		return { ok: true, poster };
	} catch (error) {
		return { ok: false, reason: error instanceof Error ? error.message : String(error) };
	}
}

const kindIds = new WeakMap<BlockKind, number>();
let nextKindId = 0;

/**
 * The kind object, not only its name: two plugin setups on one host may name a kind alike and
 * draw it differently, so they never share a poster.
 */
function kindId(kind: BlockKind): number {
	let id = kindIds.get(kind);
	if (id === undefined) {
		id = nextKindId++;
		kindIds.set(kind, id);
	}
	return id;
}

/**
 * Kind, then a hash of what the drawing depends on (source, language, display, attributes),
 * then the theme (FR-010, ADR 0008 rule 6).
 */
function cacheKey(kind: BlockKind, block: ReadyBlock, theme: EngineTheme): string {
	const what = [block.source, block.input.language ?? "", block.display, block.attributesKey];
	return `${kind.name}#${kindId(kind)}\0${hashText(what.join("\0"))}\0${themeId(theme)}`;
}
