import { describe, expect, it, vi } from "vitest";
import { formatDifference, formatNumber } from "../src/views/format-number.js";

// contracts/expression-language.md, "Showing a number" (FR-013, FR-017).

const computed: readonly (readonly [number, string])[] = [
	[0, "0"],
	[-0, "0"],
	[375, "375"],
	[166.66666666666666, "166.7"],
	[0.012345, "0.01235"],
	[1234567.8, "1,234,568"],
	[2024, "2024"],
	[2024.4, "2024"],
	[9999.6, "10,000"],
	[12500, "12,500"],
	[-12500.4, "-12,500"],
	[99999.5, "100,000"],
	[0.5, "0.5"],
	[-0.25, "-0.25"],
	[1 / 3, "0.3333"],
	[0.000001, "0.000001"],
	[1e-9, "1e-9"],
	[1.23456e-9, "1.235e-9"],
	[1e21, "1e21"],
	[-1.23456e25, "-1.235e25"],
	[123456789012345680000, "123,456,789,012,345,680,000"],
];

const exact: readonly (readonly [number, string])[] = [
	[-0, "0"],
	[166.67, "166.67"],
	[1234.5678, "1234.5678"],
	[12345.6789, "12,345.6789"],
	[2024, "2024"],
	[1e21, "1e21"],
];

const differences: readonly (readonly [number, string])[] = [
	[208.33333333333334, "+208.3"],
	[-12, "-12"],
	[12500, "+12,500"],
	[0.10000000000000009, "+0.1"],
	[-0.012345, "-0.01235"],
];

describe("formatNumber", () => {
	it.each(computed)("shows %d as %s", (value, text) => {
		expect(formatNumber(value, false)).toBe(text);
	});

	it.each(exact)("keeps every digit of a rounded %d: %s", (value, text) => {
		expect(formatNumber(value, true)).toBe(text);
	});

	it.each(differences)("signs a difference of %d: %s", (value, text) => {
		expect(formatDifference(value)).toBe(text);
	});

	it("reads no locale: every function that would is broken here", () => {
		const broken = () => {
			throw new Error("the formatter read the locale");
		};
		vi.spyOn(Number.prototype, "toLocaleString").mockImplementation(broken);
		vi.stubGlobal("Intl", new Proxy({}, { get: broken }));
		// The control: a formatter that used them would fail this test.
		expect(() => (1).toLocaleString()).toThrow("read the locale");
		expect(() => new Intl.NumberFormat()).toThrow("read the locale");
		const shown = [
			...computed.map(([value]) => formatNumber(value, false)),
			...exact.map(([value]) => formatNumber(value, true)),
			...differences.map(([value]) => formatDifference(value)),
		];
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
		expect(shown).toEqual([...computed, ...exact, ...differences].map(([, text]) => text));
	});
});
