// How a number is shown (contracts/expression-language.md, "Showing a number"). Not `Intl`:
// a server and a browser in another language must show the same text (FR-013).

const significantDigits = 4;
/** From here on, and below 1e-6, JavaScript writes a number with an exponent, and so do we. */
const exponentFrom = 1e21;
/** Whole parts shorter than this have no commas, so a year reads 2024. */
const groupFrom = 5;

/** The number as text. `isExact`: with all its digits, because its author rounded or wrote it. */
export function formatNumber(value: number, isExact: boolean): string {
	const size = Math.abs(value);
	let shown = size;
	if (!isExact && size !== 0) {
		const wholeDigits = size < exponentFrom ? String(Math.trunc(size)).length : 0;
		// Back to a number first: "1.000e+4" from 9999.6 then reads 10000, and "375.0" reads 375.
		shown = Number(size.toPrecision(Math.max(significantDigits, wholeDigits)));
	}
	// -0 is 0, also when rounding made it.
	return (value < 0 && shown !== 0 ? "-" : "") + group(String(shown).replace("e+", "e"));
}

/** A difference from the baseline, always with its sign: `+208.3`, `-12`. */
export function formatDifference(difference: number): string {
	const text = formatNumber(difference, false);
	return difference > 0 ? `+${text}` : text;
}

function group(text: string): string {
	if (text.includes("e")) return text;
	const [whole = "", fraction] = text.split(".");
	const grouped = whole.length < groupFrom ? whole : whole.replace(/\B(?=(?:\d{3})+$)/g, ",");
	return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}
