import type { BlockInput, BlockKind, EngineTheme, ParseResult, Plugin, Poster } from "@playmd/core";
import { findRefusal } from "./refuse-keys.js";

// Static ECharts charts from a JSON option, drawn by ECharts' server renderer as SVG on both
// sides, so the server and the browser give the same picture (spec 004 research R5,
// data-model.md Diagram plugin). The bindable `chart` kind is S4.

export interface EChartsPluginOptions {
	/** Picture width in pixels. Default 640. */
	readonly width?: number | undefined;
	/** Picture height in pixels. Default 400. */
	readonly height?: number | undefined;
}

/** A JSON object: what `parse` read from the body. */
type Option = Readonly<Record<string, unknown>>;

/** Measured in spec 004 T036 (docs/reference/render-cost.md). */
const maxSourceLength = 100_000;
const maxSide = 4_000;

type ECharts = typeof import("echarts");

let loading: Promise<ECharts> | undefined;

/** The engine, loaded with the first chart drawn on the page (FR-015). A failed load is retried. */
function loadECharts(): Promise<ECharts> {
	loading ??= import("echarts").catch((error: unknown) => {
		loading = undefined;
		throw error;
	});
	return loading;
}

/** V8 writes "(line N column M)" or "at position N"; N is counted in the body. */
function jsonErrorLine(message: string, body: string): number | undefined {
	const line = /\bline (\d+)\b/.exec(message)?.[1];
	if (line !== undefined) return Number(line);
	const position = /\bposition (\d+)\b/.exec(message)?.[1];
	if (position === undefined) return undefined;
	return body.slice(0, Number(position)).split("\n").length;
}

function parseOption(input: BlockInput): ParseResult<Option> {
	if (input.malformed !== undefined) {
		return { ok: false, reason: `the attribute list is malformed: ${input.malformed}` };
	}
	const names = Object.keys(input.attributes);
	if (names.length > 0) {
		return { ok: false, reason: `echarts takes no attributes; remove ${names.join(", ")}` };
	}
	let option: unknown;
	try {
		option = JSON.parse(input.source);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return {
			ok: false,
			reason: `the body is not JSON: ${message}`,
			line: jsonErrorLine(message, input.source),
		};
	}
	if (typeof option !== "object" || option === null || Array.isArray(option)) {
		return { ok: false, reason: "the body must be a JSON object: an ECharts option" };
	}
	const refusal = findRefusal(option);
	if (refusal) return { ok: false, reason: `${refusal.path} ${refusal.why}` };
	return { ok: true, spec: option as Option };
}

/** The theme as an ECharts theme object (FR-013). */
function chartTheme(theme: EngineTheme): Record<string, unknown> {
	const order = ["blue", "orange", "green", "red", "purple", "yellow", "gray"] as const;
	const colors = order.flatMap((name) => {
		const entry = theme.palette[name];
		return entry ? [entry.text] : [];
	});
	const grid = theme.palette.gray?.background ?? theme.paper;
	const text = { color: theme.ink, fontFamily: theme.fonts.body };
	const axis = {
		axisLine: { lineStyle: { color: theme.ink } },
		axisTick: { lineStyle: { color: theme.ink } },
		axisLabel: { color: theme.ink, fontFamily: theme.fonts.body },
		splitLine: { lineStyle: { color: grid } },
		nameTextStyle: text,
	};
	return {
		color: colors.length > 0 ? colors : [theme.ink],
		backgroundColor: "transparent",
		textStyle: text,
		title: { textStyle: text, subtextStyle: text },
		legend: { textStyle: text },
		categoryAxis: axis,
		valueAxis: axis,
		logAxis: axis,
		timeAxis: axis,
	};
}

/**
 * zrender numbers its SVG classes and ids per instance and per process (`zr3-cls-7`), so two
 * draws of one chart differ. Renumbered in order of first use, the same chart gives the same
 * text on the server and in the browser (SC-006). The sealer still checks every id.
 */
function renumberIds(svg: string): string {
	const names = new Map<string, string>();
	const counts = new Map<string, number>();
	return svg.replace(/\bzr\d+-([a-z]+)-?(\d+)\b/g, (whole, category: string) => {
		let name = names.get(whole);
		if (name === undefined) {
			const count = counts.get(category) ?? 0;
			counts.set(category, count + 1);
			name = `zr-${category}-${count}`;
			names.set(whole, name);
		}
		return name;
	});
}

function checkSide(name: string, value: number | undefined): void {
	if (value === undefined) return;
	if (!(Number.isInteger(value) && value > 0 && value <= maxSide)) {
		throw new Error(`echartsPlugin: ${name} must be a whole number of pixels, 1 to ${maxSide}`);
	}
}

/** ECharts charts in ```` ```echarts ```` fences (contracts/public-api.md). */
export function echartsPlugin(options: EChartsPluginOptions = {}): Plugin {
	checkSide("width", options.width);
	checkSide("height", options.height);
	const width = options.width ?? 640;
	const height = options.height ?? 400;

	async function draw(option: Option, theme: EngineTheme): Promise<Poster> {
		const echarts = await loadECharts();
		const chart = echarts.init(null, chartTheme(theme), {
			renderer: "svg",
			ssr: true,
			width,
			height,
		});
		try {
			// A copy: ECharts keeps and changes what it is given, and the spec is shared.
			chart.setOption({ ...JSON.parse(JSON.stringify(option)), animation: false });
			return { format: "svg", text: renumberIds(chart.renderToSVGString()) };
		} finally {
			chart.dispose();
		}
	}

	const kind: BlockKind<Option> = {
		name: "echarts",
		match: { fence: ["echarts"] },
		where: "both",
		limits: { maxSourceLength },
		parse: parseOption,
		draw: (option, context) => draw(option, context.theme),
	};
	return { name: "echarts", blockKinds: [kind] };
}
