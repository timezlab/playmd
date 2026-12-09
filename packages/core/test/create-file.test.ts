import { describe, expect, it } from "vitest";
import { createFile } from "../src/create-file.js";

describe("createFile: children", () => {
	it("keeps a string", () => {
		expect(createFile({ children: "a *b*" }).value).toBe("a *b*");
	});

	it.each([null, undefined])("treats %s as empty", (children) => {
		expect(createFile({ children }).value).toBe("");
	});

	it("treats a missing children as empty", () => {
		expect(createFile({}).value).toBe("");
	});

	it.each([
		[1, "Unexpected value `1` for `children` prop, expected `string`"],
		[true, "Unexpected value `true` for `children` prop, expected `string`"],
	])("throws on %s, naming the value and the expected type", (children, message) => {
		// The cast is the point of the test: a JavaScript caller can pass anything.
		const options = { children } as unknown as { children: string };
		expect(() => createFile(options)).toThrow(message);
	});
});

// Stage 0 of ADR 0008: `marked` and remark keep `\r\n` in text, which breaks the rule that
// blocks add up to the input once the splitter arrives (S2).
describe("createFile: line endings (stage 0)", () => {
	it.each([
		["a\r\nb", "a\nb"],
		["a\rb", "a\nb"],
		["a\r\n\r\nb\r", "a\n\nb\n"],
		["a\n\rb", "a\n\nb"],
	])("normalizes %j to %j", (input, expected) => {
		expect(createFile({ children: input }).value).toBe(expected);
	});
});
