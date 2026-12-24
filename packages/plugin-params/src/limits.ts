// Every limit of the plugin (specs/005-params-expressions/research.md R3). Each bounds work, not
// the size of a text alone: S3b showed that a short text can cost seconds.

/** Characters of one formula. */
export const MAX_FORMULA_LENGTH = 1_000;
/** Nesting of one formula: brackets, calls, conditions and unary operators. */
export const MAX_FORMULA_DEPTH = 32;
/** Steps of one evaluation: one per part of the formula, one per array item made or read. */
export const MAX_EVAL_STEPS = 100_000;
/** Items in one array, checked before the array is made. */
export const MAX_ARRAY_LENGTH = 10_000;
/** Steps of one pass over the document: opening it, or one change of a parameter. */
export const MAX_DOCUMENT_STEPS = 1_000_000;
/**
 * What a value in a sentence or a metric costs of the document's steps, besides its formula:
 * the page renders it again after each change, which takes longer than computing it. In a block
 * that compares, each value costs twice as much: its default is shown beside it.
 */
export const SHOWN_STEPS = 200;
/** The same for a table cell, which React renders as part of one table. */
export const CELL_STEPS = 110;
/** Cells one table shows. */
export const MAX_TABLE_CELLS = 4_000;
/**
 * What a picture costs before its first item: an engine takes about 10 ms for the smallest one.
 * This and the two below bound how much the pictures of a document show. How long one picture may
 * take is for the plugin that draws it to bound.
 */
export const PICTURE_STEPS = 10_000;
/** Each number, text or other single value in the body of a picture: a point to draw. */
export const ITEM_STEPS = 50;
/** Each character of a text in a table or a picture: a formula can repeat a long cell for free. */
export const CHARACTER_STEPS = 1;
/** Cells of one data block. In JSON each row may name columns of its own, which all rows then have. */
export const MAX_DATA_CELLS = 100_000;

/** A limit in a message: 10,000. Not `toLocaleString`, which reads the reader's locale. */
export function limitText(limit: number): string {
	return String(limit).replace(/\B(?=(?:\d{3})+$)/g, ",");
}
