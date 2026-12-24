// @vitest-environment jsdom
import type { BlockKind, Plugin } from "@playmd/core";
import { Markdown } from "@playmd/react";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { evaluateFormula } from "../../src/expression/evaluate.js";
import { paramsPlugin } from "../../src/react/index.js";
import { control, fixture, move } from "./page.js";

// US7 (FR-029, SC-007; rule 3 of AGENTS.md): a document that is still arriving stays calm.

vi.mock("../../src/expression/evaluate.js", async (original) => {
	const real = await original<typeof import("../../src/expression/evaluate.js")>();
	return { ...real, evaluateFormula: vi.fn(real.evaluateFormula) };
});

const evaluations = () => vi.mocked(evaluateFormula).mock.calls.length;
const text = fixture("params.md").replaceAll("\r\n", "\n");

/** A stand-in for plugin-echarts: a package's tests import no other plugin. */
function chartPlugin() {
	const draws: unknown[] = [];
	const kind: BlockKind = {
		name: "chart",
		match: { fence: ["chart"] },
		where: "both",
		parse: (input) => ({ ok: true, spec: JSON.parse(input.source) }),
		bind: ({ value }) => ({ ok: true, spec: value }),
		async draw(spec) {
			draws.push(spec);
			return { format: "svg", text: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' };
		},
	};
	const plugin: Plugin = { name: "chart", blockKinds: [kind] };
	return { draws, plugin };
}

const page = (children: string, plugins: readonly Plugin[], isStreaming: boolean) => (
	<Markdown isStreaming={isStreaming} plugins={plugins}>
		{children}
	</Markdown>
);

afterEach(() => {
	cleanup();
	vi.mocked(evaluateFormula).mockClear();
});

describe("the fixture, one character at a time", () => {
	it("computes and draws nothing and shows no error, then is the page of the whole text", async () => {
		const { draws, plugin } = chartPlugin();
		const plugins = [paramsPlugin(), plugin];
		const { container, rerender } = render(page("", plugins, true));
		for (let end = 1; end <= text.length; end++) {
			rerender(page(text.slice(0, end), plugins, true));
			expect(container.querySelector(".playmd-error, .playmd-value-error")).toBeNull();
			// No control either: it would move nothing.
			expect(container.querySelector("input, select")).toBeNull();
		}
		expect(container.textContent).toContain("At twice the speed, {{ round(speed * 2) }} km/h");
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect([evaluations(), draws.length]).toEqual([0, 0]);

		rerender(page(text, plugins, false));
		expect(evaluations()).toBeGreaterThan(0);
		await waitFor(() => expect(container.querySelectorAll("svg")).toHaveLength(1));
		const whole = render(page(text, [paramsPlugin(), chartPlugin().plugin], false)).container;
		await waitFor(() => expect(whole.querySelectorAll("svg")).toHaveLength(1));
		expect(container.innerHTML).toBe(whole.innerHTML);

		move(control(container, "speed"), "90");
		expect(container.querySelector(".playmd-metric")?.textContent).toBe(
			"Kinetic energy 375 kJ 166.7 +208.3",
		);
	}, 60_000);
});

describe("a formula in a sentence", () => {
	const declared = '```params\n{ "a": { "type": "number", "default": 2 } }\n```\n\n';

	it("shows as written from its last bracket on, whatever markdown its characters could be", () => {
		const plugins = [paramsPlugin()];
		const sentence = "It is {{ a*a*a }} and {{ a < 3 ? 1 : 0 }}.";
		const { container, rerender } = render(page("", plugins, true));
		const shown = () => container.querySelector("p")?.textContent;
		for (let end = 1; end <= sentence.length; end++) {
			const written = sentence.slice(0, end);
			rerender(page(declared + written, plugins, true));
			// Until its `}}` arrives, `{{ a*a*` is text like any other, so its stars may be markdown.
			if (written.lastIndexOf("{{") > written.lastIndexOf("}}")) continue;
			expect(shown()?.trimEnd()).toBe(written.trimEnd());
			expect(container.querySelector("p em")).toBeNull();
		}
		rerender(page(declared + sentence, plugins, false));
		expect(shown()).toBe("It is 8 and 1.");
	});

	it("finds a parameter declared later, and names one that is never declared", () => {
		const plugins = [paramsPlugin()];
		const whole = `{{ a }} {{ b }}\n\n${declared}`;
		const { container, rerender } = render(page(whole, plugins, true));
		expect(container.querySelector("p")?.textContent).toBe("{{ a }} {{ b }}");
		rerender(page(whole, plugins, false));
		expect(container.querySelector("p")?.textContent).toBe('2 error: unknown name "b"');
	});
});
