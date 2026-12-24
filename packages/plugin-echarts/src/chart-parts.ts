// The parts of an option with how much each one draws: shapes, labels, ticks and days. The work of
// a chart (cost-limits.ts) and the text of its labels (label-text.ts) are both counted on them.
import { isObject, type Json, lengthOf, listOf, mostOf, valuesIn } from "./json-values.js";

/** ECharts itself stops an axis at 3,000 ticks. */
const maxTicks = 3_000;
const daysOfYear = 366;
/** The labels that an axis, a gauge or a calendar has by itself, at most. */
const usualLabels = 100;
const labelsOfIndicator = 25;

/** Series that draw a value with one plain shape. Every other type counts as slow. */
const quickSeries = new Set([
	"line",
	"bar",
	"scatter",
	"candlestick",
	"boxplot",
	"heatmap",
	"lines",
	"parallel",
]);

export const isQuick = ({ type }: Json): boolean => quickSeries.has(String(type));

/** What the series read from the datasets. */
interface Table {
	/** Rows, or columns where there are more: a series may read either way. */
	readonly rows: number;
	readonly values: number;
	readonly cells: number;
	/** The cells of its longest row. */
	readonly width: number;
	/** Its rows as they are written: the columns of a series with `seriesLayoutBy: "row"`. */
	readonly height: number;
	/** Whether some, or all, of the datasets are read by row. */
	readonly byRow: "some" | "all" | "none";
}

/** A series, with the numbers and texts it draws. */
export interface SeriesPart {
	readonly series: Json;
	/** The marks on it, as a component of their own. */
	readonly marks: Json;
	readonly markCount: number;
	/** Values of its own and values it reads, without those of its marks. */
	readonly values: number;
	/** The items of its data, or the rows it reads. */
	readonly items: number;
	/** The cells of its table once every row is as long as the longest. */
	readonly cells: number;
	/** The dimensions its data has. */
	readonly columns: number;
	/** The times it may write a formatter. */
	readonly labels: number;
}

/** An axis, a legend, a title: every component but the series and the datasets. */
export interface ComponentPart {
	readonly key: string;
	readonly component: Json;
	readonly values: number;
	readonly ticks: number;
	readonly days: number;
	/** The names it may show: categories, or the entries of a legend. */
	readonly names: number;
	/** The times it may write a formatter. */
	readonly labels: number;
}

export interface ChartParts {
	readonly series: readonly SeriesPart[];
	readonly components: readonly ComponentPart[];
	readonly table: Pick<Table, "rows" | "values">;
}

export function partsOf(option: Json): ChartParts {
	const table = tableOf(option);
	const series = listOf(option.series).map((entry) => seriesPart(entry, table));
	const mostItems = mostOf(series.map(({ items }) => items));
	const named = series.reduce((sum, part) => sum + (isQuick(part.series) ? 1 : part.values), 0);
	const components = Object.entries(option).flatMap(([key, value]) => {
		if (key === "series" || key === "dataset") return [];
		const list = key === "parallelAxis" ? parallelAxesOf(option) : listOf(value);
		return list.map((component) => ({ key, component }));
	});
	const mostTicks = mostOf(components.map(({ component }) => ticksOf(component)));
	return {
		series,
		table,
		components: components.map(({ key, component }) => {
			const values = valuesIn(component);
			// Such an axis takes the ticks of another one.
			const ticks = component.alignTicks ? mostTicks : ticksOf(component);
			const names = namesOf(key, component, key === "legend" ? named : mostItems);
			const usual = usualLabels + lengthOf(component.indicator) * labelsOfIndicator;
			const labels = Math.max(values + ticks + names, usual);
			const days = key === "calendar" ? daysOf(component) : 0;
			return { key, component, values, ticks, days, names, labels };
		}),
	};
}

/** Each parallel axis with the values that it takes from its `parallel`. */
function parallelAxesOf({ parallel, parallelAxis }: Json): readonly Json[] {
	const defaults = listOf(parallel)
		.map((each) => each.parallelAxisDefault)
		.filter(isObject);
	const axes = listOf(parallelAxis);
	return defaults.length === 0
		? axes
		: axes.flatMap((axis) => defaults.map((values) => withDefaults(axis, values)));
}

function withDefaults(own: Json, defaults: Json): Json {
	const both = Object.entries(own).map(([key, value]) => {
		const other = defaults[key];
		return [key, isObject(value) && isObject(other) ? withDefaults(value, other) : value];
	});
	return { ...defaults, ...Object.fromEntries(both) };
}

/** The cells of the longest row of a table, or of the longest of its columns. */
function widestOf(lists: unknown): number {
	if (typeof lists !== "object" || lists === null) return 0;
	return mostOf(
		Object.values(lists).map((item) => {
			const list = isObject(item) && Array.isArray(item.value) ? item.value : item;
			return typeof list === "object" && list !== null ? Object.keys(list).length : 1;
		}),
	);
}

/** The cells of a table once each row is as long as the longest: the engine gives it so many. */
function cellsIn(lists: unknown): number {
	return typeof lists === "object" && lists !== null
		? Object.keys(lists).length * widestOf(lists)
		: 0;
}

function tableOf(option: Json): Table {
	const datasets = listOf(option.dataset);
	const sources = datasets
		.map(({ source }) => source)
		.filter((source) => typeof source === "object" && source !== null);
	const most = (measure: (source: unknown) => number) => mostOf(sources.map(measure));
	const height = most((source) => Object.keys(source as object).length);
	const values = most(valuesIn);
	// Each value of the source may become a row of the outliers.
	const isSpread = datasets.some((dataset) =>
		listOf(dataset.transform).some(({ type }) => /boxplot/i.test(String(type))),
	);
	const readByRow = datasets.filter(({ seriesLayoutBy }) => seriesLayoutBy === "row").length;
	return {
		rows: isSpread ? values : Math.max(height, most(widestOf)),
		values: isSpread ? 2 * values : values,
		cells: most(cellsIn),
		// A source that is no list of rows holds its columns by name.
		width: most((source) => (isObject(source) ? Object.keys(source).length : widestOf(source))),
		height,
		byRow: readByRow === 0 ? "none" : readByRow === datasets.length ? "all" : "some",
	};
}

function seriesPart(series: Json, table: Table): SeriesPart {
	const { markPoint, markLine, markArea } = series;
	const marks = { markPoint, markLine, markArea };
	const markCount = Object.values(marks).reduce<number>(
		(sum, mark) => sum + (mark === undefined ? 0 : valuesIn(mark)),
		0,
	);
	const own = valuesIn(series) - markCount;
	const part = { series, marks, markCount };
	// The engine reads the dataset where it finds nothing in the series, `null` too.
	if (series.data || series.nodes) {
		const items = Math.max(lengthOf(series.data), lengthOf(series.nodes));
		const values = own + lettersOfRows(series);
		const columns = widestOf(series.data);
		const labels = labelsOf(series, values);
		return { ...part, values, items, cells: cellsIn(series.data), columns, labels };
	}
	// A plain series reads two columns of a dataset, any other may read all of them.
	const read = isQuick(series) && series.type !== "parallel" ? 2 * table.rows : table.values;
	const values = own + read;
	const columns = columnsRead(series, table);
	const labels = labelsOf(series, values);
	return { ...part, values, items: table.rows, cells: table.cells, columns, labels };
}

/** A gauge also has the ticks of an axis. */
function labelsOf({ type }: Json, values: number): number {
	return type === "gauge" ? Math.max(values, usualLabels) : values;
}

/** A river reads a row that is a text as if it were a list of its letters. */
function lettersOfRows({ type, data }: Json): number {
	return type === "themeRiver" ? 2 * lengthOf(data) : 0;
}

function columnsRead({ seriesLayoutBy }: Json, { width, height, byRow }: Table): number {
	const mayReadRows = seriesLayoutBy === "row" || (!seriesLayoutBy && byRow !== "none");
	const mayReadColumns = seriesLayoutBy ? seriesLayoutBy !== "row" : byRow !== "all";
	return Math.max(mayReadRows ? height : 0, mayReadColumns ? width : 0);
}

/** As the engine decides: any type that is empty counts as none. */
export function isCategoryAxis({ type, data }: Json): boolean {
	return type ? type === "category" : Boolean(data);
}

/**
 * The ticks an axis asks for by itself: an axis with an interval has as many as the interval says,
 * whatever `splitNumber` is, and a category axis has a place for every whole number up to its ends.
 */
function ticksOf(component: Json): number {
	const { interval, min, max, startValue } = component;
	if (isCategoryAxis(component)) {
		// An end that is a text names a category.
		return mostOf(
			[min, max, startValue].map((end) =>
				typeof end === "string" ? 0 : Math.abs(Number(end)) || 0,
			),
		);
	}
	if (interval === undefined || interval === null) return 0;
	if (typeof min !== "number" || typeof max !== "number") return maxTicks;
	const ticks = Math.abs((max - min) / Number(interval));
	// An interval that is no number has no known end either.
	return Number.isNaN(ticks) ? maxTicks : Math.min(ticks, maxTicks);
}

/** The option is known to hold a short range (endless-options.ts). */
function daysOf({ range }: Json): number {
	const years = [range].flat().map((end) => Number.parseInt(String(end), 10) || 0);
	return (Math.max(...years) - Math.min(...years) + 1) * daysOfYear;
}

function namesOf(key: string, component: Json, others: number): number {
	const own = lengthOf(component.data);
	if (key === "legend") return Math.max(own, others);
	if (!isCategoryAxis(component)) return own;
	return own === 0 ? others : own;
}
