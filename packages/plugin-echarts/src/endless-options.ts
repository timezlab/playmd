// What makes ECharts work without an end, or for a time that no amount of data explains: a key, a
// number, a list or a text that is wrong by itself. What only adds up is in cost-limits.ts.
import { count, isObject, type Json, valuesIn } from "./json-values.js";

const maxListLength = 50;
/** Components that look at every value, or name every one. */
const maxListLengths = new Map([
	["legend", 4],
	["visualMap", 4],
	["dataZoom", 4],
	["toolbox", 4],
]);
/** Lists that hold data: the work bounds them. */
const dataLists = new Set(["data", "nodes", "links", "edges", "children", "source", "value"]);
/** The engine walks a text here letter by letter, and an object as far as its `length` says. */
const onlyLists = new Set([
	"data",
	"nodes",
	"links",
	"edges",
	"children",
	"indicator",
	"pieces",
	"splitList",
	"categories",
	"dimensions",
	"customValues",
	"colorStops",
	"levels",
]);

/** Keys that choose between options, or change one over time. */
const otherOptions = new Set(["timeline", "baseOption", "options", "media"]);
/** Keys whose work depends on sizes that only the engine knows, and a pattern it would run. */
const endless = new Set([
	"symbolRepeat",
	"breaks",
	"maxInterval",
	"reg",
	"dashArrayX",
	"dashArrayY",
	"maxTileWidth",
	"maxTileHeight",
	"svgElement",
]);
/** The engine multiplies sizes: past this one the product is infinite, and a layout never ends. */
const maxNumber = 1e50;
const maxCounts = new Map([
	["splitNumber", 20],
	["layoutIterations", 100],
	["autoCurveness", 50],
	["friction", 1],
	// A treemap never ends its first row with a ratio that is no number.
	["squareRatio", 100],
	// The parts of a pie are raised by one until they are 100 in all: with 14 digits, one is lost.
	["percentPrecision", 10],
]);
const maxPartsOfTick = 10;
const maxRipples = 10;
/** ECharts walks an object with a number at `length` as if it were a list. */
const maxFakeLength = 1_000;
/** A pattern is a tile as wide as the lengths of its rows of symbols multiplied. */
const maxPatternSymbols = 4;

const maxCalendarYears = 3;

/** Keys whose text is a name or is written for a reader: it may be long, and is never a size. */
const written = new Set(["name", "text", "subtext", "formatter", "id", "target"]);
/** Every other text names a colour, a size or a choice. */
const maxChoiceLength = 1_000;
/** The engine searches a text for spaces at its end from every space it finds. */
const maxSpaces = { written: 100, choice: 10 };
/** It searches from every `{` to the next `}`. */
const maxOpenStyles = 100;
/** Without a canvas it searches the font for a size from every digit, for each text it measures. */
const maxFontLength = 200;
const digitsOfFont = /[\d.]{11}/;

/** The first key, number, list or text that no amount of data explains, or `undefined`. */
export function findEndless(option: Json): string | undefined {
	return findIn(option, "", "");
}

/** Looks at `value`, held by the key `parent`. */
function findIn(value: unknown, path: string, parent: string): string | undefined {
	if (/^dataset(\[\d+\])?\.source$/.test(path)) return findInSource(value, path);
	if (Array.isArray(value)) {
		const most = maxListLengths.get(parent) ?? maxListLength;
		if (value.length > most && !dataLists.has(parent)) {
			return `${path} holds ${count(value.length)} items; at most ${count(most)}`;
		}
		return firstOf(value.entries(), ([index, item]) => findIn(item, `${path}[${index}]`, parent));
	}
	if (typeof value === "number") {
		return Math.abs(value) > maxNumber ? `${path} is over ${maxNumber}` : undefined;
	}
	if (typeof value === "string") return findInText(value, path, parent);
	if (!isObject(value)) return undefined;
	return firstOf(Object.entries(value), ([key, item]) => {
		const at = path === "" ? key : `${path}.${key}`;
		return findInKey(key, item, at, parent) ?? findIn(item, at, key);
	});
}

/** The columns of a dataset have any name, and the engine reads them as data only. */
function findInSource(source: unknown, path: string): string | undefined {
	if (source === null) return undefined;
	if (typeof source !== "object") return `${path} must be a list`;
	return (
		(isObject(source) ? findInKey("length", source.length, `${path}.length`, "") : undefined) ??
		findInCells(source, path)
	);
}

function findInCells(value: unknown, path: string): string | undefined {
	if (typeof value === "string") return findSlowSearch(value, path, maxSpaces.written);
	if (typeof value !== "object" || value === null) return undefined;
	if (Array.isArray(value)) return firstOf(value, (item) => findInCells(item, path));
	return firstOf(Object.entries(value), ([name, item]) => {
		return findInCells(name, path) ?? findInCells(item, path);
	});
}

function firstOf<T>(items: Iterable<T>, find: (item: T) => string | undefined): string | undefined {
	for (const item of items) {
		const found = find(item);
		if (found !== undefined) return found;
	}
	return undefined;
}

function findInKey(key: string, value: unknown, path: string, parent: string): string | undefined {
	if (path === key && otherOptions.has(key)) {
		return `${path} holds other options, which a static chart does not draw`;
	}
	if (endless.has(key) || path === "matrix") {
		return `${path} could keep the chart drawing without an end`;
	}
	// `aria.data` holds the words for a screen reader.
	if (onlyLists.has(key) && !path.startsWith("aria") && value !== null && !Array.isArray(value)) {
		return `${path} must be a list`;
	}
	if (key === "range" && /^calendar(\[\d+\])?$/.test(path.slice(0, -".range".length))) {
		return isShortRange(value)
			? undefined
			: `${path} must be a year, a month or dates such as 2026-01-31, over at most ${maxCalendarYears} years`;
	}
	if (key === "symbol" && /^decals?$/.test(parent) && valuesIn(value) > maxPatternSymbols) {
		return `${path} holds ${count(valuesIn(value))} symbols; at most ${maxPatternSymbols}`;
	}
	const most = maxCountOf(key, parent);
	if (most === undefined || value === null || typeof value === "boolean") return undefined;
	// A length may also be a share of the chart, such as "10%", which the engine never counts to.
	if (key === "length" && typeof value !== "number") return undefined;
	if (typeof value === "number" && value <= most) return undefined;
	return `${path} must be a number, at most ${count(most)}`;
}

function maxCountOf(key: string, parent: string): number | undefined {
	if (key === "length") return maxFakeLength;
	if (key === "number" && parent === "rippleEffect") return maxRipples;
	if (key === "splitNumber" && /tick$/i.test(parent)) return maxPartsOfTick;
	return maxCounts.get(key);
}

/** The engine draws every day of the range, and reads a large number as a moment. */
function isShortRange(value: unknown): boolean {
	const ends = Array.isArray(value) ? value : [value];
	const years = ends.map(yearOf);
	if (years.length === 0 || years.includes(undefined)) return false;
	const numbers = years.map(Number);
	return Math.max(...numbers) - Math.min(...numbers) < maxCalendarYears;
}

/** A month 99 is eight years later to the engine. */
function yearOf(date: unknown): string | undefined {
	const [, year, month = 1, day = 1] =
		/^(\d{4})(?:[-/](\d{1,2})(?:[-/](\d{1,2}))?)?$/.exec(String(date)) ?? [];
	return Number(month) <= 12 && Number(day) <= 31 ? year : undefined;
}

function findInText(text: string, path: string, key: string): string | undefined {
	const isWritten = written.has(key) || dataLists.has(key);
	if (!isWritten && sizeIn(text) > maxNumber) {
		return `${path} is over ${maxNumber}`;
	}
	if (/^font/.test(key) && (text.length > maxFontLength || digitsOfFont.test(text))) {
		return `${path} must be at most ${maxFontLength} characters, with at most 10 digits in a row`;
	}
	const isPath = /symbol|icon/i.test(key) && text.startsWith("path://");
	if (!isWritten && !isPath && text.length > maxChoiceLength) {
		return `${path} holds ${count(text.length)} characters; at most ${count(maxChoiceLength)}`;
	}
	return findSlowSearch(text, path, isWritten ? maxSpaces.written : maxSpaces.choice);
}

/** The engine reads `"1e300%"` as a size, and `"0xff"` in some places. */
function sizeIn(text: string): number {
	return Math.max(Math.abs(Number(text)) || 0, Math.abs(Number.parseFloat(text)) || 0);
}

function findSlowSearch(text: string, path: string, spaces: number): string | undefined {
	if (new RegExp(`\\s{${spaces + 1}}`).test(text)) {
		return `${path} holds more than ${spaces} spaces in a row`;
	}
	const hasOpenStyles = text.split("}").some((part) => part.split("{").length - 1 > maxOpenStyles);
	return hasOpenStyles ? `${path} holds more than ${maxOpenStyles} { without a }` : undefined;
}
