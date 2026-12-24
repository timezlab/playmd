import type { BlockKind, CoreOptions, DocumentBinder, MarkdownExtension, Plugin } from "./types.js";

/** One kind and the plugin that brought it. */
export interface KindEntry {
	readonly kind: BlockKind;
	readonly plugin: string;
}

/** The plugins of one options object, checked and indexed (data-model.md Plugin). */
export interface ResolvedPlugins {
	readonly syntax: boolean;
	readonly kinds: readonly KindEntry[];
	readonly byName: ReadonlyMap<string, KindEntry>;
	readonly byFence: ReadonlyMap<string, KindEntry>;
	/** The one kind with `fence: "*"`, if any. A named language wins over it. */
	readonly anyFence?: KindEntry | undefined;
	readonly byContainer: ReadonlyMap<string, KindEntry>;
	readonly byNode: ReadonlyMap<string, KindEntry>;
	readonly binder?: DocumentBinder | undefined;
	readonly fenceMarkers: readonly string[];
	readonly repairs: readonly ((text: string) => string)[];
	readonly micromarkExtensions: NonNullable<MarkdownExtension["micromarkExtensions"]>[number][];
	readonly fromMarkdownExtensions: NonNullable<
		MarkdownExtension["fromMarkdownExtensions"]
	>[number][];
}

const noPlugins: readonly Plugin[] = [];
const cache = new WeakMap<readonly Plugin[], ResolvedPlugins>();

/**
 * Check and index `options.plugins`. A remark plugin passed here, a plugin listed twice, a kind
 * name or match claimed twice, a kind without exactly one of `draw`, `layout` and `bound`, two
 * binders, or a bound kind whose plugin has none is the consumer's programming error, thrown at
 * setup (FR-003, ADR 0008 amendment of 2026-12-09).
 * Memoized per `plugins` array, which a consumer creates once.
 */
export function resolvePlugins(options: Readonly<CoreOptions>): ResolvedPlugins {
	const plugins = options.plugins ?? noPlugins;
	const cached = cache.get(plugins);
	if (cached) return cached;
	const resolved = buildResolved(plugins);
	cache.set(plugins, resolved);
	return resolved;
}

/**
 * Whether any plugin in `plugins` switches on ADR 0007's syntax. Runs the setup checks of
 * `resolvePlugins` first.
 */
export function isSyntaxOn(options: Readonly<CoreOptions>): boolean {
	return resolvePlugins(options).syntax;
}

function buildResolved(plugins: readonly Plugin[]): ResolvedPlugins {
	const pluginNames = new Set<string>();
	const byName = new Map<string, KindEntry>();
	const kinds: KindEntry[] = [];
	const byFence = new Map<string, KindEntry>();
	const byContainer = new Map<string, KindEntry>();
	const byNode = new Map<string, KindEntry>();
	let anyFence: KindEntry | undefined;
	let syntax = false;
	let binder: Plugin | undefined;
	const fenceMarkers: string[] = [];
	const repairs: ((text: string) => string)[] = [];
	const micromarkExtensions: ResolvedPlugins["micromarkExtensions"] = [];
	const fromMarkdownExtensions: ResolvedPlugins["fromMarkdownExtensions"] = [];

	for (const plugin of plugins) {
		const entry: unknown = plugin;
		if (typeof entry !== "object" || entry === null || Array.isArray(entry) || !hasName(entry)) {
			throw new Error("`plugins` takes playmd plugins; pass remark plugins in `remarkPlugins`");
		}
		if (pluginNames.has(plugin.name)) {
			throw new Error(`playmd plugin "${plugin.name}" is listed twice`);
		}
		pluginNames.add(plugin.name);
		if (plugin.syntax === true) syntax = true;
		if (plugin.binder) {
			if (binder) throw claimError("the binder", binder.name, plugin.name);
			binder = plugin;
		}

		for (const kind of plugin.blockKinds ?? []) {
			const kindEntry: KindEntry = { kind, plugin: plugin.name };
			const subject = `block kind "${kind.name}"`;
			const owned = `${subject} of plugin "${plugin.name}"`;
			claimEntry(byName, kind.name, kindEntry, subject);
			if ([kind.draw, kind.layout, kind.bound].filter(Boolean).length !== 1) {
				throw new Error(
					`${owned} needs exactly one of \`draw\` and \`layout\`, or \`bound: true\``,
				);
			}
			if (kind.bound && !plugin.binder) {
				throw new Error(`${subject} is bound, but plugin "${plugin.name}" has no \`binder\``);
			}
			kinds.push(kindEntry);
			const match = kind.match;
			if (!match.fence?.length && !match.container?.length && !match.node?.length) {
				throw new Error(`${owned} matches no fence, container or node`);
			}
			if (match.fence === "*") {
				if (anyFence) throw claimError(`block kind for fence "*"`, anyFence.plugin, plugin.name);
				anyFence = kindEntry;
			}
			for (const language of match.fence === "*" ? [] : (match.fence ?? [])) {
				claimEntry(
					byFence,
					language.toLowerCase(),
					kindEntry,
					`block kind for fence "${language}"`,
				);
			}
			for (const container of match.container ?? []) {
				claimEntry(byContainer, container, kindEntry, `block kind for container "${container}"`);
			}
			for (const node of match.node ?? []) {
				claimEntry(byNode, node, kindEntry, `block kind for node "${node}"`);
			}
		}

		const markdown = plugin.markdown;
		if (markdown) {
			for (const marker of markdown.fenceMarkers ?? []) {
				if (!fenceMarkers.includes(marker)) fenceMarkers.push(marker);
			}
			if (markdown.repair) repairs.push(markdown.repair);
			micromarkExtensions.push(...(markdown.micromarkExtensions ?? []));
			fromMarkdownExtensions.push(...(markdown.fromMarkdownExtensions ?? []));
		}
	}

	return {
		syntax,
		kinds,
		byName,
		byFence,
		anyFence,
		byContainer,
		byNode,
		binder: binder?.binder,
		fenceMarkers,
		repairs,
		micromarkExtensions,
		fromMarkdownExtensions,
	};
}

/** The kind a code fence's language selects: a named language first, then `"*"`. */
export function kindForFence(
	resolved: ResolvedPlugins,
	language: string | undefined,
): KindEntry | undefined {
	if (language === undefined) return resolved.anyFence;
	return resolved.byFence.get(language.toLowerCase()) ?? resolved.anyFence;
}

function claimEntry(
	map: Map<string, KindEntry>,
	key: string,
	entry: KindEntry,
	subject: string,
): void {
	const owner = map.get(key);
	if (owner) throw claimError(subject, owner.plugin, entry.plugin);
	map.set(key, entry);
}

function claimError(subject: string, first: string, second: string): Error {
	return new Error(`${subject} is claimed by plugins "${first}" and "${second}"`);
}

function hasName(entry: object): boolean {
	return "name" in entry && typeof entry.name === "string";
}
