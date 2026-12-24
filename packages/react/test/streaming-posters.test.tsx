// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type BlockKind, createBrowserHost, type Plugin } from "@playmd/core";
import { codePlugin } from "@playmd/plugin-code";
import { columnsPlugin } from "@playmd/plugin-columns";
import { d2Plugin } from "@playmd/plugin-d2";
import { echartsPlugin } from "@playmd/plugin-echarts";
import { graphvizPlugin } from "@playmd/plugin-graphviz";
import { inkPlugin } from "@playmd/plugin-ink";
import { mathPlugin } from "@playmd/plugin-math";
import { mermaidPlugin } from "@playmd/plugin-mermaid";
import { paramsPlugin } from "@playmd/plugin-params/react";
import { render, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { Markdown, PlaymdHostProvider } from "../src/index.js";

// US4 (SC-005): a text still arriving draws nothing and shows no error box; once it is done,
// every visual block draws exactly once, and the page is the one a whole-text render gives.

// vitest runs from the repo root; `import.meta.url` is not a file URL under jsdom.
const allBlocks = readFileSync(resolve("packages/core/test/fixtures/blocks/all-blocks.md"), "utf8");
const visualBlocks = 5;

interface Counted {
	readonly plugins: Plugin[];
	calls(): number;
}

/** The real plugins, with each kind's `draw` wrapped by a counter. */
function countedPlugins(): Counted {
	let calls = 0;
	const wrap = (plugin: Plugin): Plugin => ({
		...plugin,
		blockKinds: plugin.blockKinds.map((kind): BlockKind => {
			if (!kind.draw) return kind;
			const draw = kind.draw.bind(kind);
			return {
				...kind,
				draw: (spec, context) => {
					calls++;
					return draw(spec, context);
				},
			};
		}),
	});
	const plugins = [mathPlugin(), codePlugin(), columnsPlugin(), inkPlugin()];
	return { plugins: plugins.map(wrap), calls: () => calls };
}

function page(text: string, plugins: Plugin[], isStreaming: boolean, host = createBrowserHost()) {
	return (
		<PlaymdHostProvider host={host}>
			<Markdown isStreaming={isStreaming} plugins={plugins}>
				{text}
			</Markdown>
		</PlaymdHostProvider>
	);
}

async function drawn(container: HTMLElement): Promise<void> {
	await waitFor(() => expect(container.querySelectorAll(".katex")).toHaveLength(3));
	await waitFor(() => expect(container.querySelectorAll("pre.shiki")).toHaveLength(2));
}

describe("posters while the text streams (SC-005)", () => {
	it("draws nothing while streaming, then each visual block once", async () => {
		const counted = countedPlugins();
		const host = createBrowserHost();
		const view = (text: string, isStreaming: boolean): ReactElement =>
			page(text, counted.plugins, isStreaming, host);
		const { container, rerender } = render(view("", true));

		for (let end = 1; end <= allBlocks.length; end++) {
			rerender(view(allBlocks.slice(0, end), true));
			// US4 scenario 2: a half-typed block is never shown as broken.
			expect(container.querySelector(".playmd-error")).toBeNull();
		}
		// Effects have run for every prefix; give a stray draw time to show.
		await new Promise((done) => setTimeout(done, 50));
		expect(counted.calls()).toBe(0);

		rerender(view(allBlocks, false));
		await drawn(container);
		expect(counted.calls()).toBe(visualBlocks);

		const whole = render(page(allBlocks, countedPlugins().plugins, false));
		await drawn(whole.container);
		expect(container.innerHTML).toBe(whole.container.innerHTML);
	}, 60_000);
});

describe("plugin markdown while streaming", () => {
	const plugins = [mathPlugin()];

	it("keeps a display formula with a blank line in one block (fenceMarkers)", () => {
		const { container } = render(page("$$\na\n\nb\n$$\n\nafter", plugins, true));
		const pending = container.querySelectorAll(".playmd-pending");
		expect(pending).toHaveLength(1);
		expect(pending[0]?.textContent).toBe("a\n\nb");
	});

	it("closes a half-typed inline formula as math (repairs)", () => {
		const { container } = render(page("the area is $x^2", plugins, true));
		const pending = container.querySelectorAll(".playmd-pending");
		expect(pending).toHaveLength(1);
		expect(pending[0]?.textContent).toBe("x^2");
	});
});

// Spec 004 T031 (rule 3): the diagram kinds wait for the stream too. Their parse and match are
// the real plugins'; `draw` is a counting double, so no engine runs in jsdom.
describe("diagram blocks while the text streams", () => {
	const diagrams = [
		"Intro.",
		"```dot\ndigraph { a -> b }\n```",
		"```d2\na -> b\n```",
		'```echarts\n{ "series": [{ "type": "bar", "data": [1, 2] }] }\n```',
		"```mermaid\nflowchart LR\n  a --> b\n```",
		"Outro.",
	].join("\n\n");

	it("draws nothing while streaming, then each diagram once", async () => {
		let calls = 0;
		const counted = [graphvizPlugin(), d2Plugin(), echartsPlugin(), mermaidPlugin()].map(
			(plugin): Plugin => ({
				...plugin,
				blockKinds: plugin.blockKinds.map(
					(kind): BlockKind => ({
						...kind,
						layout: undefined,
						draw: async () => {
							calls++;
							return { format: "svg", text: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' };
						},
					}),
				),
			}),
		);
		const host = createBrowserHost();
		const { container, rerender } = render(page("", counted, true, host));
		for (let end = 1; end <= diagrams.length; end++) {
			rerender(page(diagrams.slice(0, end), counted, true, host));
			expect(container.querySelector(".playmd-error")).toBeNull();
		}
		await new Promise((done) => setTimeout(done, 50));
		expect(calls).toBe(0);

		rerender(page(diagrams, counted, false, host));
		await waitFor(() => expect(calls).toBe(4));
		await new Promise((done) => setTimeout(done, 50));
		expect(calls).toBe(4);
	});
});

// Spec 005 T059 (rule 3): the blocks that read parameters, with the real plugins together. Their
// own package tests the fixture; here a chart's draw is counted, and every block kind is present.
describe("blocks bound to parameters while the text streams", () => {
	const fence = (info: string, body: unknown) =>
		`\`\`\`${info}\n${typeof body === "string" ? body : JSON.stringify(body)}\n\`\`\``;
	const bound = [
		"Twice {{ n * 2 }}.",
		fence("metric {compare=baseline}", { label: "N", value: { $: "n" } }),
		fence("chart", {
			xAxis: { type: "category", data: [1, 2] },
			yAxis: { type: "value" },
			series: [{ type: "bar", data: { $: "range(2) + n" } }],
		}),
		fence("data {name=d}", "a,b\n1,2"),
		fence("table", { data: "d" }),
		// Last: what stands above it reads it all the same.
		fence("params", { n: { type: "range", min: 0, max: 9, default: 4 } }),
	].join("\n\n");

	it("computes and draws nothing while streaming, then every block once", async () => {
		const drawn: unknown[] = [];
		const charts: Plugin = {
			...echartsPlugin(),
			blockKinds: echartsPlugin().blockKinds.map(
				(kind): BlockKind => ({
					...kind,
					layout: undefined,
					bound: undefined,
					draw: async (spec) => {
						drawn.push(spec);
						return { format: "svg", text: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' };
					},
				}),
			),
		};
		const plugins = [paramsPlugin(), charts];
		const host = createBrowserHost();
		const { container, rerender } = render(page("", plugins, true, host));
		for (let end = 1; end <= bound.length; end++) {
			rerender(page(bound.slice(0, end), plugins, true, host));
			expect(container.querySelector(".playmd-error, .playmd-value-error, input")).toBeNull();
		}
		await new Promise((done) => setTimeout(done, 50));
		expect(drawn).toEqual([]);
		expect(container.querySelector("p")?.textContent).toBe("Twice {{ n * 2 }}.");

		rerender(page(bound, plugins, false, host));
		await waitFor(() => expect(drawn).toHaveLength(1));
		expect(drawn).toEqual([expect.objectContaining({ series: [{ type: "bar", data: [4, 5] }] })]);
		expect(container.querySelector("p")?.textContent).toBe("Twice 8.");
		expect(container.querySelector(".playmd-metric")?.textContent).toBe("N 4");
		expect(container.querySelectorAll("tbody td")).toHaveLength(2);
		expect(container.querySelectorAll("input")).toHaveLength(1);
	});
});
