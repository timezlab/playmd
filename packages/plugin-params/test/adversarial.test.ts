import { readFileSync } from "node:fs";
import { join } from "node:path";
import { toHastSync } from "@playmd/core";
import type { Element, Root } from "hast";
import { afterAll, describe, expect, it } from "vitest";
import { BoundDocument } from "../src/document/bound-document.js";
import { createBudget, evaluateFormula } from "../src/expression/evaluate.js";
import { parseFormula } from "../src/expression/parse-formula.js";
import type { Cell, DataTable } from "../src/expression/values.js";
import { staticParamsPlugin } from "../src/index.js";
import { fence } from "./render.js";

// US2: the set of adversarial.json, and documents too large to write down (SC-002, SC-003).

type Text = string | readonly (readonly [string, number])[];
interface Adversarial {
	readonly names: readonly string[];
	readonly formulas: readonly { readonly text: Text; readonly reason: string }[];
	readonly documents: readonly {
		readonly name: string;
		readonly text: Text;
		readonly reason: string;
	}[];
	readonly markup: readonly string[];
}

const set: Adversarial = JSON.parse(
	readFileSync(join(import.meta.dirname, "fixtures", "adversarial.json"), "utf8"),
);
const written = (text: Text) =>
	typeof text === "string" ? text : text.map(([part, count]) => part.repeat(count)).join("");
const label = (text: Text) => written(text).slice(0, 40);

/** The keys of every object a page shares: none may change (SC-002). */
const sharedKeys = () =>
	[Object.prototype, Array.prototype, Function.prototype, String.prototype, globalThis].map(
		(object) => Reflect.ownKeys(object).map(String).sort(),
	);
const before = sharedKeys();
afterAll(() => {
	expect(sharedKeys()).toEqual(before);
	expect(Reflect.get({}, "unit")).toBeUndefined();
	expect(Reflect.get({}, "polluted")).toBeUndefined();
});

const table: DataTable = {
	rows: 2,
	columns: new Map<string, readonly Cell[]>([["v", [1, "<img src=x onerror=alert(1)>"]]]),
};
const scope = {
	parameters: new Map<string, number | string | boolean>([["x", 1]]),
	data: new Map([["d", table]]),
};

function evaluate(text: string) {
	const parsed = parseFormula(text);
	return parsed.ok ? evaluateFormula(parsed.formula, scope, createBudget()) : parsed;
}

describe("a formula", () => {
	it.each(set.formulas.map(({ text, reason }) => [label(text), written(text), reason]))(
		"%s fails with its reason",
		(_label, text, reason) => {
			expect(evaluate(text)).toEqual({ ok: false, reason });
		},
	);

	it.each(set.names)("cannot reach %s", (name) => {
		expect(evaluate(name)).toEqual({ ok: false, reason: `unknown name "${name}"` });
		expect(evaluate(`${name}(1)`)).toEqual({ ok: false, reason: `unknown function "${name}"` });
		for (const text of [`x.${name}`, `${name}.x`, `x["${name}"]`, `${name}["x"]`]) {
			expect(evaluate(text)).toEqual({
				ok: false,
				reason: expect.stringMatching(/^unexpected "[.[]"/),
			});
		}
		expect(evaluate(`col(d, "${name}")`)).toEqual({
			ok: false,
			reason: `data block "d" has no column "${name}"`,
		});
		expect(evaluate(`col(${name}, "v")`)).toMatchObject({ ok: false });
		// As a text it is a text, and no function takes it for a name.
		expect(evaluate(`"${name}"`)).toEqual({ ok: true, value: name });
	});
});

function elements(node: Root | Element): Element[] {
	return node.children.flatMap((child) =>
		child.type === "element" ? [child, ...elements(child)] : [],
	);
}

function textOf(node: Root | Element): string {
	return node.children
		.map((child) => {
			if (child.type === "text") return child.value;
			return child.type === "element" ? textOf(child) : "";
		})
		.join("");
}

const open = (children: string) => toHastSync({ plugins: [staticParamsPlugin()], children });

describe("a document", () => {
	it.each(set.documents.map(({ name, text, reason }) => [name, written(text), reason]))(
		"with %s is refused with its reason",
		(_name, text, reason) => {
			const tree = open(text);
			expect(textOf(tree)).toContain(reason);
			expect(elements(tree).filter(({ tagName }) => /img|script/.test(tagName))).toEqual([]);
		},
	);

	it.each(set.markup)("shows %s as text wherever a value can stand", (value) => {
		const parameters = { p: { type: "select", options: [value], default: value } };
		const tree = open(
			`${fence("params", parameters)}{{ p }}\n\n${fence("metric", { label: value, unit: { $: "p" }, value })}`,
		);
		const names = new Set(elements(tree).map(({ tagName }) => tagName));
		expect([...names].sort()).toEqual(
			[
				"div",
				"label",
				"option",
				"p",
				"playmd-block",
				"playmd-inline",
				"select",
				"span",
				"strong",
			].sort(),
		);
		// The control's option and value, the sentence, and the metric's three parts.
		expect(textOf(tree).split(value)).toHaveLength(7);
	});

	it("lets a declared name hide nothing of the page: it is the value it declares", () => {
		const tree = open(
			`${fence("params", { window: { type: "number", default: 7 } })}{{ window }} {{ document }}`,
		);
		expect(textOf(tree)).toContain('7 error: unknown name "document"');
	});
});

describe("a large document", () => {
	const x = { name: "x", type: "number", default: 1 } as const;
	const documentOf = (formula: string, count: number) =>
		new BoundDocument({
			parameters: [x],
			data: [],
			blocks: Array.from({ length: count }, (_, id) => ({
				id,
				kind: "binding",
				spec: formula,
				live: true,
				compare: false,
			})),
		});

	it.each([
		[
			"thousands of formulas just under the limit of one",
			"sum(range(x * 10000)) + ".repeat(4),
			5_000,
		],
		["tens of thousands of short formulas", "x + ", 50_000],
		["thousands of long formulas", "x + ".repeat(240), 5_000],
	])("%s is bounded, on open and on a change", (_name, start, count) => {
		const formula = `${start}1`;
		const started = performance.now();
		const document = documentOf(formula, count);
		const opened = document.open();
		const values = new Map([["x", 0.5]]);
		const next = document.next(opened, values, values);
		for (let id = 0; id < count; id++) document.contentOf(id, next);
		// The hard bound of SC-003 for the page is checked in a browser (params.spec.mjs); this one
		// only catches work that grows with the square of the document.
		expect(performance.now() - started).toBeLessThan(5_000);
		expect(next.size).toBe(count);
	});
});
