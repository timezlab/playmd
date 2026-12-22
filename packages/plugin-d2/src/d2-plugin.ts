import type { D2, ThemeOverrides } from "@d2lang/d2";
import type {
	BlockInput,
	BlockKind,
	EngineTheme,
	InvalidSource,
	ParseResult,
	Plugin,
	Poster,
} from "@playmd/core";

// D2 fences, drawn by @d2lang/d2 in its worker as SVG and sealed by core's sanitizer (spec 004
// research R5; data-model.md Diagram plugin). On a server the package's Node build runs; in a
// browser its build with an embedded module worker, about 17 MB, fetched on the first D2 block
// the server did not draw (FR-012).

export interface D2PluginOptions {
	/** "server" keeps D2 out of browsers: there the block shows its source (FR-012). */
	readonly where?: "both" | "server" | undefined;
	/** Pixels around the drawing. Default: D2's own. */
	readonly pad?: number | undefined;
	/** Milliseconds before the worker is dropped. Default 14,000; keep it under the host's limit. */
	readonly timeoutMs?: number | undefined;
	/** TrueType bytes; without them D2 uses its own font (spec 004 plan, Deviations). */
	readonly fonts?:
		| {
				readonly regular: Uint8Array;
				readonly italic?: Uint8Array | undefined;
				readonly bold?: Uint8Array | undefined;
				readonly semibold?: Uint8Array | undefined;
		  }
		| undefined;
}

/** Measured in spec 004 T036 (docs/reference/render-cost.md). */
const maxSourceLength = 20_000;
const defaultTimeoutMs = 14_000;

// `lib: ["es2024"]` has no timers; every runtime the plugin runs in has these two.
const timers = globalThis as unknown as {
	setTimeout(callback: () => void, ms: number): unknown;
	clearTimeout(handle: unknown): void;
};

let engine: Promise<D2> | undefined;

/** One engine per page, made on the first draw (FR-015). A failed load is retried. */
function loadD2(): Promise<D2> {
	engine ??= import("@d2lang/d2")
		.then((module) => new module.D2())
		.catch((error: unknown) => {
			engine = undefined;
			throw error;
		});
	return engine;
}

let drawing = 0;

/**
 * In Node, D2's worker (a `worker_threads` Worker it keeps in `worker`, outside its typings) holds
 * the process open while it lives, so a script that drew one block would never exit. It is held
 * only while a draw runs. A browser's Worker has no `ref`, and nothing is done there.
 */
function holdWorker(d2: D2, hold: boolean): void {
	const worker: unknown = Reflect.get(d2, "worker");
	if (typeof worker !== "object" || worker === null) return;
	const call: unknown = Reflect.get(worker, hold ? "ref" : "unref");
	if (typeof call === "function") call.call(worker);
}

/** Drops the engine, so a stuck worker is stopped and the next draw makes a new one. */
async function dropD2(stuck: Promise<D2>): Promise<void> {
	if (engine === stuck) engine = undefined;
	const d2 = await stuck;
	// The worker may already be gone; the engine is dropped either way.
	await d2.dispose().catch(() => undefined);
}

function withTimeLimit<T>(work: Promise<T>, timeoutMs: number, onLate: () => void): Promise<T> {
	let handle: unknown;
	const late = new Promise<never>((_resolve, reject) => {
		handle = timers.setTimeout(() => {
			onLate();
			reject(new Error(`D2 took longer than ${timeoutMs} ms`));
		}, timeoutMs);
	});
	return Promise.race([work, late]).finally(() => timers.clearTimeout(handle));
}

/** The theme as D2's colour codes (FR-013): neutrals from ink to paper, bases from blue. */
function themeOverrides(theme: EngineTheme): ThemeOverrides {
	const gray = theme.palette.gray ?? { text: theme.ink, background: theme.paper };
	const blue = theme.palette.blue ?? { text: theme.ink, background: theme.paper };
	const purple = theme.palette.purple ?? blue;
	const green = theme.palette.green ?? blue;
	return {
		n1: theme.ink,
		n2: theme.ink,
		n3: gray.text,
		n4: gray.text,
		n5: gray.background,
		n6: gray.background,
		n7: theme.paper,
		b1: blue.text,
		b2: blue.text,
		b3: blue.background,
		b4: blue.background,
		b5: blue.background,
		b6: theme.paper,
		aa2: purple.text,
		aa4: purple.background,
		aa5: purple.background,
		ab4: green.background,
		ab5: green.background,
	};
}

/** No attribute is defined for `d2` (research R11): any one is an error, as is a malformed list. */
function parseD2(input: BlockInput): ParseResult<string> {
	if (input.malformed !== undefined) {
		return { ok: false, reason: `the attribute list is malformed: ${input.malformed}` };
	}
	const names = Object.keys(input.attributes);
	if (names.length > 0) {
		return { ok: false, reason: `d2 takes no attributes; remove ${names.join(", ")}` };
	}
	return { ok: true, spec: input.source };
}

function checkOptions(options: D2PluginOptions): void {
	const { where, pad, timeoutMs, fonts } = options;
	if (where !== undefined && where !== "both" && where !== "server") {
		throw new Error(`d2Plugin: where must be "both" or "server", not ${String(where)}`);
	}
	if (pad !== undefined && !(Number.isFinite(pad) && pad >= 0)) {
		throw new Error("d2Plugin: pad must be a number of pixels, 0 or more");
	}
	if (timeoutMs !== undefined && !(Number.isFinite(timeoutMs) && timeoutMs > 0)) {
		throw new Error("d2Plugin: timeoutMs must be a number of milliseconds, more than 0");
	}
	if (fonts !== undefined) {
		for (const [face, bytes] of Object.entries(fonts)) {
			if (bytes !== undefined && !(bytes instanceof Uint8Array)) {
				throw new Error(`d2Plugin: fonts.${face} must be the bytes of a TrueType file`);
			}
		}
		if (!(fonts.regular instanceof Uint8Array)) {
			throw new Error("d2Plugin: fonts.regular is needed when fonts is set");
		}
	}
}

/** D2 diagrams in ```` ```d2 ```` fences (contracts/public-api.md). */
export function d2Plugin(options: D2PluginOptions = {}): Plugin {
	checkOptions(options);
	const timeoutMs = options.timeoutMs ?? defaultTimeoutMs;
	const fonts = options.fonts
		? {
				fontRegular: options.fonts.regular,
				...(options.fonts.italic ? { fontItalic: options.fonts.italic } : {}),
				...(options.fonts.bold ? { fontBold: options.fonts.bold } : {}),
				...(options.fonts.semibold ? { fontSemibold: options.fonts.semibold } : {}),
			}
		: {};

	async function draw(source: string, theme: EngineTheme): Promise<Poster | InvalidSource> {
		const loading = loadD2();
		const work = (async (): Promise<Poster | InvalidSource> => {
			const d2 = await loading;
			if (drawing++ === 0) holdWorker(d2, true);
			try {
				const report = await d2.validate(source);
				if (!report.valid) {
					const error = report.diagnostics.find((entry) => entry.severity === "error");
					return {
						format: "invalid",
						reason: error?.message ?? "D2 could not read this diagram",
						line: error?.line,
					};
				}
				const svg = await d2.renderSVG(source, {
					noXMLTag: true,
					themeOverrides: themeOverrides(theme),
					...(options.pad === undefined ? {} : { pad: options.pad }),
					...fonts,
				});
				return { format: "svg", text: svg };
			} finally {
				if (--drawing === 0) holdWorker(d2, false);
			}
		})();
		return withTimeLimit(work, timeoutMs, () => {
			void dropD2(loading);
		});
	}

	const d2: BlockKind<string> = {
		name: "d2",
		match: { fence: ["d2"] },
		where: options.where ?? "both",
		limits: { maxSourceLength },
		parse: parseD2,
		draw: (source, context) => draw(source, context.theme),
	};
	return { name: "d2", blockKinds: [d2] };
}
