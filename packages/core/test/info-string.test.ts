import { describe, expect, it } from "vitest";
import { parseInfoString } from "../src/index.js";

// ADR 0010 and data-model.md InfoString.

describe("parseInfoString", () => {
	it("reads the language, values, quoted values and flags", () => {
		expect(parseInfoString('python {run=auto kernel="py 3" flag}')).toEqual({
			language: "python",
			attributes: { run: "auto", kernel: "py 3", flag: true },
		});
	});

	it("reads a language alone, and a list alone", () => {
		expect(parseInfoString("ts")).toEqual({ language: "ts", attributes: {} });
		expect(parseInfoString("{run=auto}")).toEqual({
			language: undefined,
			attributes: { run: "auto" },
		});
		expect(parseInfoString("")).toEqual({ language: undefined, attributes: {} });
		expect(parseInfoString(null)).toEqual({ language: undefined, attributes: {} });
	});

	it('unescapes \\" inside a quoted value', () => {
		expect(parseInfoString('c {title="say \\"hi\\""}').attributes).toEqual({ title: 'say "hi"' });
	});

	it.each([
		["python {run=}", "`run=` has no value"],
		["python {run=auto", "not closed"],
		['python {title="open}', "no closing quote"],
		["python {run=auto} extra", "text after the attribute list"],
		["python run=auto", "not an attribute list"],
		["python {=x}", "unexpected `=`"],
	])("keeps the language of %j and says why the list is ignored", (info, reason) => {
		const result = parseInfoString(info);
		expect(result.language).toBe("python");
		expect(result.attributes).toEqual({});
		expect(result.malformed).toContain(reason);
	});

	it("never throws on 2,000 seeded random strings", () => {
		let seed = 7;
		const random = () => {
			seed = (seed * 1103515245 + 12345) % 2147483648;
			return seed / 2147483648;
		};
		const alphabet = 'ab_1.-={}" \\\t';
		for (let run = 0; run < 2000; run++) {
			let text = "";
			const length = Math.floor(random() * 24);
			for (let index = 0; index < length; index++) {
				text += alphabet.charAt(Math.floor(random() * alphabet.length));
			}
			expect(() => parseInfoString(text)).not.toThrow();
		}
	});
});
