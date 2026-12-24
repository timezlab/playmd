// The `chart` kind: an ECharts option whose values may be formulas (spec 005 research R9). A
// binder evaluates them; this file checks the result as strictly as a body written by hand.
import type { BoundBody, DrawnBlockKind, ParseResult } from "@playmd/core";
import { drawOption, type PictureSize } from "./draw-option.js";
import { count } from "./json-values.js";
import { checkCost, checkOption, maxSourceLength, type Option, readOption } from "./option.js";

type Series = Readonly<Record<string, unknown>>;

/** The types whose points have a place on the axes, so a second copy can stand beside them. */
const comparable = ["line", "bar", "scatter"];
const ghostOpacity = 0.3;
/** Below the live series, which ECharts draws at 2. */
const ghostLayer = 1;

export function chartKind(size: PictureSize): DrawnBlockKind<Option> {
	return {
		name: "chart",
		match: { fence: ["chart"] },
		where: "both",
		limits: { maxSourceLength },
		parse: (input) => readOption(input.source),
		bind: bindChart,
		draw: (option, context) => drawOption(option, context.theme, size),
	};
}

function bindChart({ value, compare, baseline }: BoundBody): ParseResult<Option> {
	const checked = checkOption(value);
	if (!checked.ok) return checked;
	const before = baseline === undefined ? undefined : checkOption(baseline);
	if (before?.ok === false) return before;
	const compared = compare ? withGhosts(checked.spec, baseline) : checked;
	if (!compared.ok) return compared;
	const { length } = JSON.stringify(compared.spec);
	if (length <= maxSourceLength) return checkCost(compared.spec);
	return {
		ok: false,
		reason: `the option has ${count(length)} characters after its formulas; a chart can have at most ${count(maxSourceLength)}`,
	};
}

function seriesOf(option: unknown): readonly Series[] {
	const { series } = (option ?? {}) as Option;
	return [series].flat().filter((entry): entry is Series => {
		return typeof entry === "object" && entry !== null;
	});
}

/**
 * The option with a faint copy, holding the default data, of each series that differs from the
 * default one. The copies share the live axes, so the two can be read against each other.
 */
function withGhosts(option: Option, baseline: unknown): ParseResult<Option> {
	const live = seriesOf(option);
	const other = live.find(({ type }) => !comparable.includes(String(type)));
	if (other) {
		const type = other.type === undefined ? "one without a type" : `"${String(other.type)}"`;
		return {
			ok: false,
			reason: `compare=baseline works with line, bar and scatter series, not ${type}`,
		};
	}
	// Formulas stand for values only, so both options have the same series in the same places.
	const before = seriesOf(baseline);
	const differs = live.map((series, index) => {
		const old = before[index];
		return old !== undefined && JSON.stringify(series) !== JSON.stringify(old);
	});
	// A bar on a stack stands on the bars below it, so its copy needs copies of those too.
	const stacks = new Set(live.filter((_, index) => differs[index]).map(({ stack }) => stack));
	const ghosts = before.flatMap((old, index) =>
		differs[index] || (old.stack !== undefined && stacks.has(old.stack)) ? [ghost(old, index)] : [],
	);
	return ghosts.length === 0
		? { ok: true, spec: option }
		: { ok: true, spec: { ...option, series: [...live, ...ghosts] } };
}

function ghost(series: Series, index: number): Series {
	const faint = (style: unknown, opacity: number) => ({
		...(typeof style === "object" ? style : {}),
		opacity,
	});
	return {
		...series,
		// One name, one palette colour and one entry in the legend. ECharts itself calls a series
		// without a name by this one, and leaves such a name out of the legend.
		name: series.name ?? `series\0${index}`,
		...(series.stack === undefined ? {} : { stack: `${String(series.stack)} (default)` }),
		silent: true,
		z: ghostLayer,
		itemStyle: faint(series.itemStyle, ghostOpacity),
		lineStyle: faint(series.lineStyle, ghostOpacity),
		...(series.areaStyle === undefined
			? {}
			: { areaStyle: faint(series.areaStyle, ghostOpacity / 2) }),
	};
}
