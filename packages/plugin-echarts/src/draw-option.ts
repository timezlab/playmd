// An ECharts option to SVG, by ECharts' server renderer on both sides (spec 004 research R5).
import type { EngineTheme, Poster } from "@playmd/core";
import type { Option } from "./option.js";

export interface PictureSize {
	readonly width: number;
	readonly height: number;
}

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

export async function drawOption(
	option: Option,
	theme: EngineTheme,
	size: PictureSize,
): Promise<Poster> {
	const echarts = await loadECharts();
	const chart = echarts.init(null, chartTheme(theme), { renderer: "svg", ssr: true, ...size });
	try {
		// A copy: ECharts keeps and changes what it is given, and the spec is shared.
		chart.setOption({ ...JSON.parse(JSON.stringify(option)), animation: false });
		return { format: "svg", text: renumberIds(chart.renderToSVGString()) };
	} finally {
		chart.dispose();
	}
}
