// The text a chart may write into its labels. A formatter may put a long name into every label,
// and the size of the source does not show it.
import type { ChartParts, ComponentPart, SeriesPart } from "./chart-parts.js";
import { isCategoryAxis, isQuick } from "./chart-parts.js";
import { count, hasKey, type Json } from "./json-values.js";

/** SVG text this long is refused by the sealer in any case. */
const maxLabelText = 2_000_000;
/** Text that wraps or has styles inside is placed piece by piece. */
const maxPlacedText = 100_000;
/** Each line is an element of its own. */
const charactersOfLine = 20;
const usualRipples = 3;

/** What a label may write: its own text, and the texts that its places are filled with. */
interface LabelText {
	/** The characters of a formatter, repeated at every label. */
	readonly formatter: number;
	/** The characters of a symbol that is a path, repeated at every point. */
	readonly path: number;
	/** The places to fill, such as `{b}`. */
	readonly places: number;
	/** The longest text that can fill one. */
	readonly longest: number;
	/** All the texts together. */
	readonly characters: number;
	/** Whether the engine measures and places the text piece by piece. */
	readonly isPlaced: boolean;
}

const noText: LabelText = {
	formatter: 0,
	path: 0,
	places: 0,
	longest: 0,
	characters: 0,
	isPlaced: false,
};

/** Text that is drawn once, or only under a pointer. */
const textDrawnOnce = new Set(["title", "tooltip"]);

function sizeOf(text: string): number {
	return text.length + charactersOfLine * (text.split("\n").length - 1);
}

function readText(value: unknown, isFormatter = false, key = ""): LabelText {
	if (typeof value === "string") {
		const size = sizeOf(value);
		if (isFormatter) {
			const places = value.split("{").length - 1;
			return { ...noText, formatter: size, places, isPlaced: /\{[^{}|]*\|/.test(value) };
		}
		if (value.startsWith("path://")) return { ...noText, path: size };
		const isPlaced = key === "overflow" && value.startsWith("break");
		return { ...noText, longest: size, characters: size, isPlaced };
	}
	if (typeof value !== "object" || value === null) return noText;
	const text = { ...noText };
	for (const [name, item] of Object.entries(value)) {
		if (textDrawnOnce.has(name)) continue;
		const found = readText(item, isFormatter || name === "formatter", name);
		text.formatter = Math.max(text.formatter, found.formatter);
		text.path = Math.max(text.path, found.path);
		text.places = Math.max(text.places, found.places);
		text.longest = Math.max(text.longest, found.longest);
		text.characters += found.characters;
		// A name may bring the marks of a style with it.
		text.isPlaced ||= found.isPlaced || name === "rich";
	}
	return text;
}

interface Written {
	readonly characters: number;
	readonly isPlaced: boolean;
}

function textOfSeries(part: SeriesPart, all: LabelText, mapped: LabelText): Written {
	const { markPoint, markLine, markArea, ...own } = part.series;
	const text = readText(own);
	// A label without a formatter shows the name or the value.
	const showsNames = !isQuick(own) || hasKey(own, "label") || hasKey(own, "endLabel");
	const places = Math.max(text.places, showsNames ? 1 : 0);
	const path = (text.path + mapped.path) * (1 + ripplesOf(own));
	return {
		characters: part.labels * (text.formatter + path + places * all.longest),
		isPlaced: text.isPlaced,
	};
}

function ripplesOf({ type, rippleEffect }: Json): number {
	if (type !== "effectScatter") return 0;
	const { number } = (rippleEffect ?? {}) as Json;
	return Number(number ?? usualRipples) || 0;
}

function textOfMarks({ marks, markCount }: SeriesPart, all: LabelText): Written {
	const { formatter, path, places, isPlaced } = readText(marks);
	const label = formatter + path + Math.max(places, 1) * all.longest;
	return { characters: markCount * label, isPlaced };
}

function textOfComponent(part: ComponentPart, all: LabelText): Written {
	const { key, component, labels } = part;
	const { formatter, path, places, isPlaced } = readText(component);
	const showsNames = key === "legend" || isCategoryAxis(component);
	return {
		characters: labels * (formatter + path) + Math.max(places, showsNames ? 1 : 0) * all.characters,
		isPlaced,
	};
}

/** Why the labels of the option could hold more text than a picture may, or `undefined`. */
export function findTooMuchText(option: Json, parts: ChartParts): string | undefined {
	const all = readText(option);
	const mapped = readText(option.visualMap);
	const written = [
		...parts.series.flatMap((part) => [textOfSeries(part, all, mapped), textOfMarks(part, all)]),
		...parts.components
			.filter(({ key }) => !textDrawnOnce.has(key))
			.map((part) => textOfComponent(part, all)),
	];
	const sum = (isPlaced: boolean) =>
		written.reduce((total, text) => total + (text.isPlaced === isPlaced ? text.characters : 0), 0);
	const reason = (characters: number, most: number, why: string) =>
		`the labels of the chart could take ${count(characters)} characters; at most ${count(most)}${why}`;
	const placed = sum(true);
	if (placed > maxPlacedText) {
		return reason(placed, maxPlacedText, " when they wrap or have styles inside");
	}
	const plain = sum(false);
	return plain > maxLabelText ? reason(plain, maxLabelText, "") : undefined;
}
