// What one chart may cost (docs/reference/render-cost.md, "What one chart may cost"). ECharts draws
// on the caller's own thread and nothing can stop it there, so an option that would hold the page
// or a server render is refused before the engine sees it. The numbers are measured on ECharts
// 6.1.0 with `pnpm measure:cost`: run it again when its version changes.
import {
	type ChartParts,
	type ComponentPart,
	isCategoryAxis,
	isQuick,
	partsOf,
	type SeriesPart,
} from "./chart-parts.js";
import { findEndless } from "./endless-options.js";
import { count, hasKey, isObject, type Json, lengthOf, listOf, valuesIn } from "./json-values.js";
import { findTooMuchText } from "./label-text.js";

/** The work one chart may be. One unit is about 40 µs, so a chart stays under a second. */
const maxWork = 20_000;
/** A grid, an axis, a series, a title: with the ticks the other limits allow it. */
const workOfComponent = 100;
const workOfLabelled = 5;
const workOfSlow = 10;
/** A river fills a place for every layer at every moment, where the data has one or not. */
const workOfRiver = 20;
/** On top of its values: each node of a force graph pushes every other one, 500 times. */
const workOfForceNode = 50;
/** A pattern on a shape is a second shape. */
const workOfPattern = 0.5;
const cellsPerWork = 100;
/** A median or an average of a mark reads the whole series. */
const valuesPerMarkWork = 1_000;
/** With the rings of a radar, each with a label and a tick. */
const workOfIndicator = 8;
const workOfDay = 0.2;
const workOfCategory = 2;
/** The usual number of parts between two ticks, once any are drawn, and what they cost. */
const usualParts = 5;
const partsPerWork = 4;
/** Every label reads all the styles its text may use, and every shape makes its gradient again. */
const stylesPerWork = 15;
/** The engine looks for a free name for each column among the names of all the others. */
const columnPairsPerWork = 1_500;
/** Labels that hide each other are compared in pairs. */
const labelPairsPerWork = 2_000;
/** A point that is kept apart starts again at the first point each time it moves. */
const jitterTriplesPerWork = 40_000;
/** An axis skips labels by itself while they have a size that can be seen. */
const minFontSize = 6;

/** Why an option may take the engine too long, or `undefined`. */
export function findCost(option: Json): string | undefined {
	const endless = findEndless(option);
	if (endless !== undefined) return endless;
	const parts = partsOf(option);
	return findTooMuchWork(option, parts) ?? findTooMuchText(option, parts);
}

function findTooMuchWork(option: Json, parts: ChartParts): string | undefined {
	const items = parts.series.reduce((sum, part) => sum + part.items, 0);
	const shared = {
		styles: stylesIn(option.color) + stylesIn(option.visualMap),
		hasPattern: hasKey(option.aria, "decal") || hasKey(option.visualMap, "decal"),
	};
	const works = [
		...listOf(option.dataset).map((dataset) => workOfDataset(dataset, parts.table.rows)),
		...parts.series.map((part) => workOfSeries(part, shared)),
		...parts.components.map((part) => workOfPart(part, items)),
	];
	const work = works.reduce((sum, each) => sum + workOfComponent + each, 0);
	if (work <= maxWork) return undefined;
	return `the chart has too much to draw: it counts ${count(Math.ceil(work))}, and at most ${count(maxWork)} fit`;
}

/** A transform is tried, whole, on every row. */
function workOfDataset({ source, transform }: Json, rows: number): number {
	return (
		(source === undefined ? 0 : valuesIn(source)) +
		(transform === undefined ? 0 : valuesIn(transform) * rows)
	);
}

function workOfSeries(
	{ series, markCount, values, cells, columns }: SeriesPart,
	shared: { readonly styles: number; readonly hasPattern: boolean },
): number {
	const nodes =
		series.layout === "force" ? Math.max(lengthOf(series.nodes), lengthOf(series.data)) : 0;
	const hasPattern = shared.hasPattern || hasKey(series, "decal");
	const each =
		workOfValue(series) +
		(stylesIn(series) + shared.styles) / stylesPerWork +
		(hasPattern ? workOfPattern : 0);
	return (
		values * each +
		markCount * (workOfSlow + values / valuesPerMarkWork) +
		nodes * workOfForceNode +
		cells / cellsPerWork +
		columns ** 2 / columnPairsPerWork
	);
}

function workOfValue(series: Json): number {
	if (series.type === "themeRiver") return workOfRiver;
	if (!isQuick(series)) return workOfSlow;
	return hasKey(series, "label") ? workOfLabelled : 1;
}

function workOfPart(part: ComponentPart, items: number): number {
	const { component, values, ticks, days, names } = part;
	const places = values + ticks + days + names;
	return (
		2 * values +
		ticks * (isCategoryAxis(component) ? workOfCategory : 1 + partsBetweenTicks(component)) +
		days * workOfDay +
		lengthOf(component.indicator) * workOfIndicator +
		(places * stylesIn(component)) / stylesPerWork +
		labelsThatHide(part) ** 2 / labelPairsPerWork +
		(keepsApart(component) ? items ** 3 / jitterTriplesPerWork : 0)
	);
}

/** The styles and the colours of gradients that one label or one shape may use. */
function stylesIn(value: unknown): number {
	if (typeof value !== "object" || value === null) return 0;
	if (Array.isArray(value)) {
		return value.reduce<number>((most, item) => Math.max(most, stylesIn(item)), 0);
	}
	return Object.entries(value).reduce((sum, [key, item]) => {
		const own = key === "rich" || key === "colorStops" ? Object.keys(item ?? {}).length : 0;
		return sum + own + stylesIn(item);
	}, 0);
}

function partsBetweenTicks({ minorTick, minorSplitLine }: Json): number {
	const isShown = [minorTick, minorSplitLine].some((part) => isObject(part) && part.show);
	if (!isShown) return 0;
	const { splitNumber } = (minorTick ?? {}) as Json;
	return Number(splitNumber ?? usualParts) / partsPerWork;
}

function labelsThatHide({ component, ticks, names }: ComponentPart): number {
	const { axisLabel } = component;
	if (!isObject(axisLabel) || !axisLabel.hideOverlap) return 0;
	const { interval, formatter, rich, fontSize = minFontSize } = axisLabel;
	const showsAll =
		interval !== undefined ||
		rich !== undefined ||
		(formatter !== undefined && !String(formatter).includes("{value}")) ||
		!(Number(fontSize) >= minFontSize);
	return ticks + (showsAll ? names : 0);
}

function keepsApart({ jitterOverlap }: Json): boolean {
	return jitterOverlap !== undefined && jitterOverlap !== null && !jitterOverlap;
}
