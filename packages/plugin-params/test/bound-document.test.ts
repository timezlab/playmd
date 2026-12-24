import { describe, expect, it } from "vitest";
import { BoundDocument, type DocumentJson } from "../src/document/bound-document.js";
import { MAX_DOCUMENT_STEPS, MAX_TABLE_CELLS } from "../src/limits.js";
import { bound, failed, fence, html } from "./render.js";

// data-model.md "BoundDocument" and "ParamsStore": one pass over the document per change
// (FR-005, FR-006, FR-011, FR-012, FR-021).

const number = (name: string, value: number) => ({ name, type: "number", default: value }) as const;

function documentOf(formulas: readonly string[], rest: Partial<DocumentJson> = {}): BoundDocument {
	return new BoundDocument({
		parameters: [number("x", 1), number("y", 2)],
		data: [],
		blocks: formulas.map((spec, id) => ({
			id,
			kind: "binding",
			spec,
			live: true,
			compare: false,
		})),
		...rest,
	});
}

const values = (x: number, y: number) =>
	new Map<string, number | string | boolean>([
		["x", x],
		["y", y],
	]);

/** What each block of a pass shows, as text. */
function texts(document: BoundDocument, pass: ReturnType<BoundDocument["open"]>): string[] {
	return document.blocks.map(({ id }) => {
		const content = document.contentOf(id, pass);
		if (content?.state !== "content") return String(content?.state);
		const [span] = content.children;
		const [text] = span?.type === "element" ? span.children : [];
		return text?.type === "text" ? text.value : "";
	});
}

describe("one change", () => {
	it("evaluates only the blocks that read a changed value", () => {
		const document = documentOf(["x + 1", "y + 1", "x + y", "3"]);
		const opened = document.open();
		const next = document.next(opened, values(5, 2), values(5, 2));
		expect(texts(document, next)).toEqual(["6", "3", "7", "3"]);
		// An entry that was not evaluated again is the same object.
		expect([0, 1, 2, 3].map((id) => next.get(id) === opened.get(id))).toEqual([
			false,
			true,
			false,
			true,
		]);
		const same = document.next(next, values(5, 2), values(5, 2));
		expect([0, 1, 2, 3].every((id) => same.get(id) === next.get(id))).toBe(true);
	});

	it("gives the entries of the opening back when the values are the defaults again", () => {
		const document = documentOf(["x + 1"]);
		const opened = document.open();
		const moved = document.next(opened, values(5, 2), values(5, 2));
		const back = document.next(moved, values(1, 2), values(1, 2));
		expect(back.get(0)).toBe(opened.get(0));
	});

	it("gives a commit block the committed values", () => {
		const document = documentOf([], {
			blocks: [
				{ id: 0, kind: "binding", spec: "x", live: true, compare: false },
				{ id: 1, kind: "binding", spec: "x", live: false, compare: false },
			],
		});
		const opened = document.open();
		const next = document.next(opened, values(5, 2), values(1, 2));
		expect(texts(document, next)).toEqual(["5", "1"]);
	});
});

describe("the document's budget", () => {
	// Each costs about 80,000 steps, so the thirteenth does not fit in 1,000,000.
	const heavy = (name: string) => Array(4).fill(`sum(range(${name} * 10000))`).join(" + ");
	const reason = `the formulas of this document need more than 1,000,000 steps`;

	it("runs out at the same block whatever changed", () => {
		expect(MAX_DOCUMENT_STEPS).toBe(1_000_000);
		const formulas = [...Array(10).fill(heavy("x")), ...Array(5).fill(heavy("(y / 2)")), "1"];
		const document = documentOf(formulas);
		const failedAt = (pass: ReturnType<BoundDocument["open"]>) =>
			texts(document, pass).indexOf(`error: ${reason}`);
		const opened = document.open();
		const first = failedAt(opened);
		expect(first).toBeGreaterThan(10);
		// Everything after it fails too, however cheap: "1" is the last block.
		expect(texts(document, opened).at(-1)).toBe(`error: ${reason}`);
		// Same work, another value: x moves the first ten blocks, y the others.
		const byX = document.next(opened, values(0.9999, 2), values(0.9999, 2));
		const byY = document.next(opened, values(1, 1.9998), values(1, 1.9998));
		expect([failedAt(byX), failedAt(byY)]).toEqual([first, first]);
	});

	it("lets later blocks work once an earlier one got cheaper", () => {
		const document = documentOf([...Array(13).fill(heavy("x")), "y"]);
		const opened = document.open();
		expect(texts(document, opened).at(-1)).toBe(`error: ${reason}`);
		const next = document.next(opened, values(0.1, 2), values(0.1, 2));
		expect(texts(document, next).at(-1)).toBe("2");
	});

	it("pays for each cell the page shows, and twice for a table that compares", () => {
		const column = { label: "a", values: { $: `range(${MAX_TABLE_CELLS}) + x` } };
		const states = (compare: boolean, tables: number) => {
			const ids = Array.from({ length: tables }, (_, id) => id);
			const document = documentOf([], {
				blocks: ids.map((id) => ({
					id,
					kind: "table",
					spec: { columns: [column] },
					live: true,
					compare,
				})),
			});
			return ids.map((id) => document.contentOf(id, document.open())?.state);
		};
		expect(states(false, 3)).toEqual(["content", "content", "error"]);
		expect(states(true, 2)).toEqual(["content", "error"]);
	});

	/** How many of `count` copies of a block fit, one after the other. */
	const fitting = (kind: string, spec: unknown, count: number, options: Partial<Options> = {}) => {
		const ids = Array.from({ length: count }, (_, id) => id);
		const document = documentOf([], {
			blocks: ids.map((id) => ({ id, kind, spec, live: true, compare: options.compare ?? false })),
			...(options.data ? { data: options.data } : {}),
		});
		const states = ids.map((id) => document.contentOf(id, document.open()));
		const failed = states.findIndex((content) => content?.state === "error");
		return { fits: failed < 0 ? count : failed, first: states[failed] };
	};
	interface Options {
		readonly compare: boolean;
		readonly data: DocumentJson["data"];
	}

	it("pays for each picture and each of its items, and twice for one that compares", () => {
		const chart = (points: number) => ({ series: [{ data: { $: `range(x, ${points + 1})` } }] });
		expect(fitting("chart", { series: [] }, 200).fits).toBe(100);
		// 10,000 for the picture, 50 for each point, and what the formula takes.
		expect(fitting("chart", chart(3_000), 20).fits).toBe(6);
		expect(fitting("chart", chart(3_000), 20, { compare: true })).toMatchObject({
			fits: 3,
			first: {
				state: "error",
				reason:
					"the pictures and formulas of this document need more than 1,000,000 steps; this one no longer fits",
			},
		});
		// Points written by hand take as long to draw.
		expect(fitting("chart", { data: Array(30_000).fill(1) }, 1).fits).toBe(0);
	});

	it("pays for the text of cells, which a block can repeat as often as it names them", () => {
		const data = [{ name: "d", columns: [{ name: "t", cells: ["a".repeat(99_000)] }] }];
		expect(fitting("table", { data: "d" }, 1_000, { data }).fits).toBe(10);
		const column = { label: "", values: { $: 'col(d, "t")' } };
		expect(fitting("table", { columns: Array(20).fill(column) }, 1, { data }).fits).toBe(0);
		expect(fitting("chart", { data: Array(20).fill(column.values) }, 1, { data }).fits).toBe(0);
	});
});

describe("a document's names", () => {
	it("resolves a parameter declared after its use", () => {
		const page = html(`{{ x }}\n\n${fence("params", { x: { type: "number", default: 7 } })}`);
		expect(page).toContain(`<p>${bound("7")}</p>`);
	});

	it("refuses the second block that declares a name, names both lines, and keeps the first", () => {
		const page = html(
			`${fence("params", { x: { type: "number", default: 7 } })}${fence(
				"params",
				'{\n"y": { "type": "number", "default": 1 },\n"x": { "type": "number", "default": 8 }\n}',
			)}{{ x }} {{ y }}`,
		);
		expect(page).toContain(
			'<strong>params</strong> line 8: "x" is declared twice; the first is in the block on line 1',
		);
		expect(page).toContain(bound("7"));
		expect(page).toContain(failed('unknown name "y"'));
	});

	it("keeps a failed formula to its own place", () => {
		const page = html(
			`${fence("params", { x: { type: "number", default: 7 } })}{{ x }} {{ x / 0 }} {{ x + 1 }}`,
		);
		expect(page).toContain(
			`<p>${bound("7")} <playmd-inline>${failed("the result is not a finite number")}</playmd-inline> ${bound("8")}</p>`,
		);
	});
});
