// The body of an `echarts` or `chart` block: an ECharts option as JSON (spec 004 research R5).
import type { ParseResult } from "@playmd/core";
import { findCost } from "./cost-limits.js";
import { findRefusal } from "./refuse-keys.js";

/** A JSON object: what `readOption` read from the body. */
export type Option = Readonly<Record<string, unknown>>;

/** Measured in spec 004 T036 (docs/reference/render-cost.md). */
export const maxSourceLength = 100_000;

/** V8 writes "(line N column M)" or "at position N"; N is counted in the body. */
function jsonErrorLine(message: string, body: string): number | undefined {
	const line = /\bline (\d+)\b/.exec(message)?.[1];
	if (line !== undefined) return Number(line);
	const position = /\bposition (\d+)\b/.exec(message)?.[1];
	if (position === undefined) return undefined;
	return body.slice(0, Number(position)).split("\n").length;
}

/** The option a body holds, formulas and all, or why it cannot be one; nothing in it is run. */
export function readOption(source: string): ParseResult<Option> {
	let option: unknown;
	try {
		option = JSON.parse(source);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return {
			ok: false,
			reason: `the body is not JSON: ${message}`,
			line: jsonErrorLine(message, source),
		};
	}
	return checkOption(option);
}

/** Whether a JSON value is an option, and holds nothing the plugin refuses to load. */
export function checkOption(option: unknown): ParseResult<Option> {
	if (typeof option !== "object" || option === null || Array.isArray(option)) {
		return { ok: false, reason: "the body must be a JSON object: an ECharts option" };
	}
	const refusal = findRefusal(option);
	if (refusal) return { ok: false, reason: `${refusal.path} ${refusal.why}` };
	return { ok: true, spec: option as Option };
}

/**
 * What ECharts reads at the root of an option. Any other key there does nothing by itself, but
 * every component without a value of its own would inherit it.
 */
const partsOfOption = new Set([
	...["title", "legend", "tooltip", "toolbox", "axisPointer", "brush", "dataZoom", "visualMap"],
	...["grid", "xAxis", "yAxis", "polar", "angleAxis", "radiusAxis", "singleAxis", "radar"],
	...["parallel", "parallelAxis", "calendar", "dataset", "series", "aria"],
	...["color", "backgroundColor", "gradientColor", "textStyle", "colorBy", "darkMode"],
	...[
		"blendMode",
		"useUTC",
		"stateAnimation",
		"hoverLayerThreshold",
		"legacyViewCoordSysCenterBase",
	],
	...["progressive", "progressiveThreshold", "legacyMinMaxDontInverseAxis"],
	// Refused by name (endless-options.ts), so the reader is told why the chart is missing.
	...["matrix", "timeline", "baseOption", "options", "media"],
]);

/** The option as it will be drawn, if the engine can draw it in time. */
export function checkCost(option: Option): ParseResult<Option> {
	const known = Object.fromEntries(
		Object.entries(option).filter(([key]) => partsOfOption.has(key) || /^animation/.test(key)),
	);
	const reason = findCost(known);
	return reason === undefined ? { ok: true, spec: known } : { ok: false, reason };
}
