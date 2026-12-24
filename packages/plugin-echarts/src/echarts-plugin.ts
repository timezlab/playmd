import type { BlockInput, BlockKind, ParseResult, Plugin } from "@playmd/core";
import { chartKind } from "./chart-kind.js";
import { drawOption } from "./draw-option.js";
import { checkCost, maxSourceLength, type Option, readOption } from "./option.js";

// Static ECharts charts from a JSON option, drawn by ECharts' server renderer as SVG on both
// sides, so the server and the browser give the same picture (spec 004 research R5,
// data-model.md Diagram plugin). `chart` is the same option with formulas in it (spec 005).

export interface EChartsPluginOptions {
	/** Picture width in pixels. Default 640. */
	readonly width?: number | undefined;
	/** Picture height in pixels. Default 400. */
	readonly height?: number | undefined;
}

const maxSide = 4_000;

function parseOption(input: BlockInput): ParseResult<Option> {
	if (input.malformed !== undefined) {
		return { ok: false, reason: `the attribute list is malformed: ${input.malformed}` };
	}
	const names = Object.keys(input.attributes);
	if (names.length > 0) {
		return { ok: false, reason: `echarts takes no attributes; remove ${names.join(", ")}` };
	}
	const option = readOption(input.source);
	return option.ok ? checkCost(option.spec) : option;
}

function checkSide(name: string, value: number | undefined): void {
	if (value === undefined) return;
	if (!(Number.isInteger(value) && value > 0 && value <= maxSide)) {
		throw new Error(`echartsPlugin: ${name} must be a whole number of pixels, 1 to ${maxSide}`);
	}
}

/** ECharts charts in ```` ```echarts ```` and ```` ```chart ```` fences (contracts/public-api.md). */
export function echartsPlugin(options: EChartsPluginOptions = {}): Plugin {
	checkSide("width", options.width);
	checkSide("height", options.height);
	const size = { width: options.width ?? 640, height: options.height ?? 400 };

	const kind: BlockKind<Option> = {
		name: "echarts",
		match: { fence: ["echarts"] },
		where: "both",
		limits: { maxSourceLength },
		parse: parseOption,
		draw: (option, context) => drawOption(option, context.theme, size),
	};
	return { name: "echarts", blockKinds: [kind, chartKind(size)] };
}
