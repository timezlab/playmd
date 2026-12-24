import { describe, expect, it } from "vitest";
import type { Parameter, ParameterValue } from "../../src/declarations/parameter.js";
import { headingOf, readSegments, writeSegments } from "../../src/react/url-segments.js";

// data-model.md "URL segment"; FR-026, FR-027.

const strange = "a&b=c d%é";
const parameters: readonly Parameter[] = [
	{ name: "speed", type: "range", min: 0, max: 120, step: 5, default: 60 },
	{ name: "mass", type: "number", default: 10 },
	{ name: "metal", type: "select", options: ["iron", 5, strange, "\ud800"], default: "iron" },
	{ name: "on", type: "toggle", default: true },
	{ name: "label", type: "text", default: "a" },
];
const defaults = new Map(parameters.map((parameter) => [parameter.name, parameter.default]));
const values = (changed: Readonly<Record<string, ParameterValue>>) =>
	new Map<string, ParameterValue>([...defaults, ...Object.entries(changed)]);

const read = (hash: string, prefix = "p") => {
	const found = readSegments(hash, prefix, parameters);
	return found && Object.fromEntries(found);
};
const write = (hash: string, changed: Readonly<Record<string, ParameterValue>>, prefix = "p") =>
	writeSegments(hash, prefix, parameters, values(changed));

describe("reading the hash", () => {
	it("gives each value the type its parameter has", () => {
		expect(read("#p.speed=90&p.mass=-2.5e1&p.metal=5&p.on=false&p.label=b-1")).toEqual({
			speed: 90,
			mass: -25,
			metal: 5,
			on: false,
			label: "b-1",
		});
	});

	it("leaves every other segment alone", () => {
		expect(read("#kinetic-energy&p.speed=90&q.speed=30&speed=0")).toEqual({ speed: 90 });
	});

	it.each(["", "#", "#kinetic-energy", "#px.speed=90", "#q.speed=90", "#speed=90"])(
		"finds nothing of its own in %j",
		(hash) => {
			expect(read(hash)).toBeUndefined();
		},
	);

	it.each([
		["out of range", "p.speed=125"],
		["off a step", "p.speed=61"],
		["empty", "p.speed="],
		["no number", "p.speed=fast"],
		["a number no document can write", "p.speed=0x5a"],
		["too large for a number", "p.mass=1e999"],
		["another type", "p.speed=true"],
		["no boolean", "p.on=yes"],
		["a number for a boolean", "p.on=1"],
		["no option", "p.metal=lead"],
		["characters outside the rule", "p.label=%3Cb%3E"],
		["no valid encoding", "p.label=%E0%A4%A"],
		["a name without a value", "p.speed"],
		["an unknown name", "p.weight=1"],
		["a name of the prototype", "p.__proto__=1"],
		["another one", "p.constructor=1"],
		["a name with no valid encoding", "p.%E0%A4%A=1"],
	])("drops a value that is %s", (_name, segment) => {
		expect(read(`#${segment}`)).toEqual({});
		expect(read(`#${segment}&p.mass=3`)).toEqual({ mass: 3 });
	});
});

describe("a hash made to be slow", () => {
	it("costs one check for each parameter, however often a link repeats it", () => {
		let checks = 0;
		const options = Array.from({ length: 100 }, (_, index) => index);
		const counted: Parameter = {
			name: "a",
			type: "select",
			get options() {
				checks++;
				return options;
			},
			default: 0,
		};
		const found = readSegments(`#${"p.a=7&".repeat(10_000)}p.a=5`, "p", [counted]);
		expect(found).toEqual(new Map([["a", 5]]));
		expect(checks).toBeLessThan(5);
	});

	it("takes the last value of a name, right or wrong", () => {
		expect(read("#p.speed=30&p.speed=90")).toEqual({ speed: 90 });
		expect(read("#p.speed=30&p.speed=fast")).toEqual({});
	});
});

describe("writing the hash", () => {
	it("holds only what differs from the default", () => {
		expect(write("", { speed: 90, on: false })).toBe("#p.speed=90&p.on=false");
		expect(write("", {})).toBe("");
		expect(write("#p.speed=90", {})).toBe("");
	});

	it.each([
		["#kinetic-energy", "#kinetic-energy&p.speed=90"],
		["#a&p.speed=30&b", "#a&p.speed=90&b"],
		["#caf%C3%A9&x=1&&q.speed=3&%E0", "#caf%C3%A9&x=1&&q.speed=3&%E0&p.speed=90"],
		["#p.speed=30&p.speed=35&a", "#p.speed=90&a"],
		["#p.weight=1&a&p.mass=4", "#a&p.speed=90"],
	])("keeps every other segment of %j as it was, in its place", (hash, expected) => {
		expect(write(hash, { speed: 90 })).toBe(expected);
	});

	it("encodes a value so that it comes back the same", () => {
		const hash = write("#a", { metal: strange, mass: 1e21 }, "doc-2");
		expect(hash.split("&")).toHaveLength(3);
		expect(read(hash, "doc-2")).toEqual({ metal: strange, mass: 1e21 });
	});

	it("survives a text that is not valid Unicode", () => {
		expect(read(write("", { metal: "\ud800", speed: 90 }))).toEqual({ speed: 90 });
	});
});

describe("the heading of an address", () => {
	it.each([
		["#kinetic-energy&p.speed=90", "kinetic-energy"],
		["#p.speed=90&caf%C3%A9", "caf%C3%A9"],
		["#p.speed=90", undefined],
		["", undefined],
	])("is the first segment that is not a value: %j", (hash, expected) => {
		expect(headingOf(hash, "p")).toBe(expected);
	});
});
