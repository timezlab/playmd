import { describe, expect, it, vi } from "vitest";
import type { DocumentJson } from "../../src/document/bound-document.js";
import { ParamsStore } from "../../src/react/params-store.js";

// data-model.md "ParamsStore": live and committed values, and who hears of a change.

const block = (id: number, spec: string, live = true) => ({
	id,
	kind: "binding",
	spec,
	live,
	compare: false,
});

const json: DocumentJson = {
	parameters: [
		{ name: "speed", type: "range", min: 0, max: 120, step: 5, default: 60 },
		{ name: "mass", type: "number", min: 0, default: 10 },
		{ name: "name", type: "text", default: "a" },
	],
	data: [],
	blocks: [block(0, "speed * 2"), block(3, "mass"), block(4, "speed", false)],
};

function shown(store: ParamsStore, id: number): string | undefined {
	const content = store.resultOf(id);
	if (content?.state !== "content") return content?.state;
	const [span] = content.children;
	const [text] = span?.type === "element" ? span.children : [];
	return text?.type === "text" ? text.value : undefined;
}

describe("ParamsStore", () => {
	it("starts at the defaults, with no result: the page already shows them", () => {
		const store = new ParamsStore(json);
		expect(store.valueOf("speed")).toBe(60);
		expect([0, 3, 4].map((id) => store.resultOf(id))).toEqual([undefined, undefined, undefined]);
	});

	it("changes live blocks at once, and commit blocks on commit", () => {
		const store = new ParamsStore(json);
		expect(store.set("speed", 90)).toBe(true);
		expect(store.valueOf("speed")).toBe(90);
		expect([shown(store, 0), shown(store, 4)]).toEqual(["180", undefined]);
		store.commit();
		expect([shown(store, 0), shown(store, 4)]).toEqual(["180", "90"]);
	});

	it.each([
		["out of range", "speed", 125],
		["off a step", "speed", 61],
		["of another type", "speed", "90"],
		["not a number", "mass", Number.NaN],
		["of characters outside the rule", "name", "<b>"],
		["for a name nobody declared", "constructor", 1],
	])("drops a value %s", (_name, name, value) => {
		const store = new ParamsStore(json);
		const listener = vi.fn();
		store.subscribe(name, listener);
		store.subscribe(0, listener);
		const before = store.valueOf(name);
		expect(store.set(name, value)).toBe(false);
		expect(store.valueOf(name)).toBe(before);
		expect(listener).not.toHaveBeenCalled();
	});

	it("has no result again once the values are the defaults", () => {
		const store = new ParamsStore(json);
		store.set("speed", 90);
		store.set("speed", 60);
		expect(store.resultOf(0)).toBeUndefined();
	});

	it("tells only the blocks whose result changed and the control that moved", () => {
		const store = new ParamsStore(json);
		const heard: (string | number)[] = [];
		for (const key of ["speed", "mass", 0, 3, 4]) store.subscribe(key, () => heard.push(key));
		store.set("speed", 90);
		expect(heard).toEqual(["speed", 0]);
		heard.length = 0;
		store.set("speed", 90);
		expect(heard).toEqual([]);
		store.commit();
		expect(heard).toEqual([4]);
		heard.length = 0;
		store.commit();
		expect(heard).toEqual([]);
	});

	it("stops telling a listener that left", () => {
		const store = new ParamsStore(json);
		const listener = vi.fn();
		const leave = store.subscribe(0, listener);
		leave();
		store.set("speed", 90);
		expect(listener).not.toHaveBeenCalled();
	});

	it("gives the same object for the same result, as React needs", () => {
		const store = new ParamsStore(json);
		store.set("speed", 90);
		const first = store.resultOf(0);
		expect(first).toBeDefined();
		expect(store.resultOf(0)).toBe(first);
		store.set("mass", 11);
		expect(store.resultOf(0)).toBe(first);
	});

	it("keeps what a new document still allows, and gives the rest their default", () => {
		const store = new ParamsStore(json);
		store.set("speed", 90);
		store.set("mass", 500);
		store.commit();
		store.set("name", "b");
		const next = new ParamsStore(
			{
				parameters: [
					{ name: "speed", type: "range", min: 0, max: 100, step: 10, default: 50 },
					{ name: "mass", type: "number", max: 100, default: 20 },
					{ name: "name", type: "toggle", default: true },
				],
				data: [],
				blocks: [block(0, "speed * 3"), block(1, "mass"), block(2, "speed", false)],
			},
			store,
		);
		expect(["speed", "mass", "name"].map((name) => next.valueOf(name))).toEqual([90, 20, true]);
		expect([0, 1, 2].map((id) => shown(next, id))).toEqual(["270", undefined, "90"]);
	});
});
