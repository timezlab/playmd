import type {
	createBrowserHost,
	createServerHost,
	defaultDarkTheme,
	defaultLightTheme,
	BlockKind,
	Plugin,
	sanitizeSvg,
	toHast,
} from "../../src/index.js";

export interface CorpusCore {
	readonly toHast: typeof toHast;
	readonly createServerHost: typeof createServerHost;
	readonly createBrowserHost: typeof createBrowserHost;
	readonly sanitizeSvg: typeof sanitizeSvg;
	readonly defaultLightTheme: typeof defaultLightTheme;
	readonly defaultDarkTheme: typeof defaultDarkTheme;
}

export function section(text: string, name: string): string;

export function drawCorpus(
	core: CorpusCore,
	plugin: Plugin,
	fixture: string,
	side?: "server" | "browser",
): Promise<Record<string, string>>;

export function droppedBy(
	core: CorpusCore,
	files: Record<string, string>,
): Record<string, string[]>;

export function pathologicalBlock(
	fixture: string,
	language: "dot" | "d2" | "echarts" | "mermaid",
	kind: BlockKind,
): string;
