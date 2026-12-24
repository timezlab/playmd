import type { ElementContent } from "hast";
import { toHtml } from "hast-util-to-html";
import { describe, expect, it } from "vitest";
import { BoundDocument } from "../src/document/bound-document.js";
import { afterControls, failed, fence, html } from "./render.js";

// The markup of contracts/public-api.md, "Markup" (FR-002, FR-004, FR-015, FR-017, FR-024).

const metric = (inner: string) =>
	`<playmd-block><div class="playmd-metric">${inner}</div></playmd-block>`;
const label = (text: string) => `<span class="playmd-metric-label">${text}</span>`;
const value = (text: string) => ` <strong class="playmd-value">${text}</strong>`;
const unit = (text: string) => ` <span class="playmd-unit">${text}</span>`;

describe("controls", () => {
	const control = (definition: unknown) => html(fence("params", { p: definition }));

	it.each([
		[
			"range",
			{ type: "range", min: 0, max: 120, step: 5, default: 60, unit: "km/h" },
			'<label>p (km/h) <input type="range" name="p" min="0" max="120" step="5" value="60" aria-valuetext="60 km/h" form="" disabled></label><span class="playmd-param-value" aria-hidden="true">60 km/h</span>',
		],
		[
			"number",
			{ type: "number", min: 0, default: 12500, unit: "kg" },
			'<label>p (kg) <input type="number" name="p" min="0" step="any" value="12500" form="" disabled></label><span class="playmd-param-value" aria-hidden="true">12,500 kg</span>',
		],
		[
			"select",
			{ type: "select", options: ["iron", 5], default: 5 },
			'<label>p <select name="p" form="" disabled><option value="iron">iron</option><option value="5" selected>5</option></select></label><span class="playmd-param-value" aria-hidden="true">5</span>',
		],
		[
			"toggle",
			{ type: "toggle", default: true },
			'<label>p <input type="checkbox" name="p" checked form="" disabled></label><span class="playmd-param-value" aria-hidden="true">true</span>',
		],
		[
			"text",
			{ type: "text", default: "a-b" },
			'<label>p <input type="text" name="p" maxlength="64" value="a-b" form="" disabled></label><span class="playmd-param-value" aria-hidden="true">a-b</span>',
		],
	])("%s", (_type, definition, expected) => {
		expect(control(definition)).toBe(
			`<playmd-block><div class="playmd-params" role="group"><div class="playmd-param">${expected}</div></div></playmd-block>\n`.trimEnd(),
		);
	});

	it.each([
		["{bind=commit}", 'params takes no attribute "bind"'],
		["{wide}", 'params takes no attribute "wide"'],
		["{bind=", "the attribute list is malformed"],
	])("refuses attributes: %s", (list, reason) => {
		const page = html(fence(`params ${list}`, { p: { type: "toggle", default: true } }));
		expect(page).toContain(reason);
		expect(page).toContain('class="playmd-error"');
	});
});

describe("a metric", () => {
	it("shows its label, value and unit", () => {
		expect(
			afterControls(fence("metric", { label: "L", unit: "kJ", value: { $: "1000 / 6" } })),
		).toBe(metric(label("L") + value("166.7") + unit("kJ")));
	});

	it.each([
		[{ label: "L", value: 1234.5678 }, label("L") + value("1234.5678")],
		[{ label: "L", value: "as is" }, label("L") + value("as is")],
		[{ label: "L", value: false }, label("L") + value("false")],
		[{ label: "L", value: { $: "round(1000 / 6, 2)" } }, label("L") + value("166.67")],
		[{ label: "L", value: { $: "metal" } }, label("L") + value("gold")],
		[
			{ label: { $: 'on ? "On" : "Off"' }, unit: { $: "metal" }, value: 1 },
			label("On") + value("1") + unit("gold"),
		],
	])("%j", (body, expected) => {
		expect(afterControls(fence("metric", body))).toBe(metric(expected));
	});

	it("shows an error value in the place of a failed formula", () => {
		expect(afterControls(fence("metric", { label: "L", unit: "m", value: { $: "sped" } }))).toBe(
			metric(`${label("L")} ${failed('unknown name "sped"')}${unit("m")}`),
		);
	});

	it("needs no parameters: a formula of constants is a formula", () => {
		expect(html(fence("metric", { label: "L", value: { $: "1 + 1" } }))).toContain(
			'<strong class="playmd-value">2</strong>',
		);
	});

	it.each([
		["not json", "the body is not JSON"],
		["[1]", "the body must be a JSON object"],
		[{ value: 1 }, '"label" is missing'],
		[{ label: "L" }, '"value" is missing'],
		[{ label: 5, value: 1 }, '"label" must be text or a formula'],
		[{ label: "L", value: [1] }, '"value" must be a number, text, true, false or a formula'],
		[{ label: "L", value: null }, '"value" must be a number, text, true, false or a formula'],
		[{ label: "L", value: 1, color: "red" }, 'a metric has no field "color"'],
		[
			{ label: "L", value: { $: "1", extra: 2 } },
			'value: a formula is {"$": "text"}, with no other key',
		],
		[{ label: "L", value: { $: 5 } }, 'value: a formula is {"$": "text"}, with no other key'],
		[{ label: { $: ["1"] }, value: 1 }, 'label: a formula is {"$": "text"}, with no other key'],
	])("refuses %j", (body, reason) => {
		const page = afterControls(fence("metric", body));
		expect(page).toContain('class="playmd-error"');
		expect(page).toContain(`<strong>metric</strong> line`);
		expect(page).toContain(reason.replaceAll("<", "&#x3C;"));
	});

	it.each([
		["{compare=default}", 'compare must be "baseline", not "default"'],
		["{compare}", 'compare must be "baseline"'],
		["{bind=never}", 'bind must be "live" or "commit", not "never"'],
		["{color=red}", 'metric takes no attribute "color"'],
		["{bind=", "the attribute list is malformed"],
	])("refuses the attributes %s", (list, reason) => {
		const page = afterControls(fence(`metric ${list}`, { label: "L", value: 1 }));
		expect(page).toContain(reason);
		expect(page).toContain('class="playmd-error"');
	});

	it.each(["{bind=live}", "{bind=commit}", "{compare=baseline bind=commit}"])(
		"takes the attributes %s",
		(list) => {
			expect(afterControls(fence(`metric ${list}`, { label: "L", value: 1 }))).toBe(
				metric(label("L") + value("1")),
			);
		},
	);
});

describe("the ghost and the difference", () => {
	const show = (formula: string, x: number, compare = true): string => {
		const document = new BoundDocument({
			parameters: [{ name: "x", type: "number", default: 60 }],
			data: [],
			blocks: [
				{
					id: 0,
					kind: "metric",
					spec: { label: "L", unit: "m", value: { $: formula } },
					live: true,
					compare,
				},
			],
		});
		const opened = document.open();
		const values = new Map([["x", x]]);
		const content = document.contentOf(0, document.next(opened, values, values));
		if (content?.state !== "content") throw new Error("no content");
		return toHtml(content.children as ElementContent[]);
	};
	const inner = (rest: string) => `<div class="playmd-metric">${label("L")}${rest}</div>`;
	const ghost = (text: string) => ` <del class="playmd-baseline">${text}</del>`;
	const difference = (text: string) => ` <span class="playmd-difference">${text}</span>`;

	it("shows both when a number differs", () => {
		expect(show("x / 7", 90)).toBe(
			inner(value("12.86") + unit("m") + ghost("8.571") + difference("+4.286")),
		);
		expect(show("x", 50)).toBe(inner(value("50") + unit("m") + ghost("60") + difference("-10")));
	});

	it.each([
		["the value is the default", "x", 60, true, "60"],
		["the shown text is the same", "x / 7", 60.0001, true, "8.571"],
		["the block does not compare", "x", 90, false, "90"],
	])("shows neither when %s", (_name, formula, x, compare, text) => {
		expect(show(formula, x, compare)).toBe(inner(value(text) + unit("m")));
	});

	it("shows no difference for text or true and false", () => {
		expect(show('x > 60 ? "fast" : "slow"', 90)).toBe(
			inner(value("fast") + unit("m") + ghost("slow")),
		);
		expect(show("x > 60", 90)).toBe(inner(value("true") + unit("m") + ghost("false")));
	});

	it("shows no ghost for a value that failed, now or at the defaults", () => {
		expect(show("1 / (x - 90)", 90)).toBe(
			inner(` ${failed("the result is not a finite number")}${unit("m")}`),
		);
		expect(show("1 / (x - 60)", 62)).toBe(inner(value("0.5") + unit("m")));
	});
});
