// @vitest-environment jsdom
import { type BoundBlockProps, type InteractivePlugin, Markdown } from "@playmd/react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { Profiler, type ReactNode } from "react";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BlockIsland } from "../../src/react/block-island.js";
import { paramsPlugin } from "../../src/react/index.js";
import { control, fence, fixture, move, release } from "./page.js";

// FR-001 to FR-004, FR-006, FR-016, FR-021, SC-010, and rule 6 of AGENTS.md.

const plugins = [paramsPlugin()];
const page = (children: string, own = plugins) => <Markdown plugins={own}>{children}</Markdown>;
const parameters = fence("params", {
	speed: { type: "range", min: 0, max: 120, step: 5, default: 60, unit: "km/h" },
	mass: { type: "number", min: 0, max: 100, default: 10 },
	metal: { type: "select", options: ["iron", 5], default: 5 },
	on: { type: "toggle", default: true },
	name: { type: "text", default: "x-y" },
});

afterEach(cleanup);

describe("a document inside a form of the page", () => {
	it("adds none of its controls to what the form sends", () => {
		const { container } = render(
			<form>
				<input defaultValue="t" name="title" />
				{page(parameters)}
			</form>,
		);
		const form = container.querySelector("form");
		if (!form) throw new Error("no form");
		expect(control(container, "speed").value).toBe("60");
		expect([...new FormData(form)]).toEqual([["title", "t"]]);
		expect(form.elements).toHaveLength(1);
	});
});

/** Which islands React rendered, in order; a test empties it. */
const renders: string[] = [];

function CountedBlock(props: BoundBlockProps) {
	return (
		<Profiler id={`${props.kind} ${props.id}`} onRender={(id) => renders.push(id)}>
			<BlockIsland {...props} />
		</Profiler>
	);
}

const counted = plugins.map(
	(plugin): InteractivePlugin => ({
		...plugin,
		islands: { ...plugin.islands, Block: CountedBlock },
	}),
);

function Counted({ onRender, children }: { onRender: () => void; children?: ReactNode }) {
	onRender();
	return <p>{children}</p>;
}

describe("a change", () => {
	it("renders the control and the blocks that read it again, and nothing else", () => {
		renders.length = 0;
		const paragraph = vi.fn();
		const { container } = render(
			<Markdown
				components={{
					p: ({ children }) => <Counted onRender={paragraph}>{children}</Counted>,
				}}
				plugins={counted}
			>
				{`${parameters}{{ speed }} and {{ mass }}\n\n${fence("metric", {
					label: "L",
					value: { $: "speed * mass" },
				})}`}
			</Markdown>,
		);
		expect(renders).toEqual(["params 0", "binding 1", "binding 2", "metric 3"]);
		const paragraphs = paragraph.mock.calls.length;
		renders.length = 0;
		move(control(container, "speed"), "65");
		expect(renders.toSorted()).toEqual(["binding 1", "metric 3", "params 0"]);
		renders.length = 0;
		release(control(container, "speed"));
		// The control itself may render once more: its field drops the text a reader typed.
		expect(renders.filter((id) => id !== "params 0")).toEqual([]);
		expect(paragraph.mock.calls.length).toBe(paragraphs);
	});

	it("stays in its own document", () => {
		const text = `${parameters}{{ speed }}`;
		const { container } = render(
			<>
				<div id="a">{page(text)}</div>
				<div id="b">{page(text)}</div>
			</>,
		);
		const [a, b] = [...container.querySelectorAll("#a, #b")];
		if (!a || !b) throw new Error("no page");
		move(control(a, "speed"), "90");
		expect(a.querySelector("p")?.textContent).toBe("90");
		expect(b.querySelector("p")?.textContent).toBe("60");
		expect(control(b, "speed").value).toBe("60");
	});

	it("shows markup in a value as text, and never reads a formula out of one", () => {
		const text = `${fence("params", {
			t: {
				type: "select",
				options: ["a", "<img src=x onerror=alert(1)>", "{{ 1 + 1 }}"],
				default: "a",
			},
		})}{{ t }}`;
		const { container } = render(page(text));
		for (const value of ["<img src=x onerror=alert(1)>", "{{ 1 + 1 }}"]) {
			fireEvent.change(control(container, "t"), { target: { value } });
			expect(container.querySelector("p")?.textContent).toBe(value);
		}
		expect(container.querySelector("img")).toBeNull();
	});

	it("never changes the text of the document", () => {
		const text = `${parameters}{{ speed }}`;
		const seen: unknown[] = [];
		const [plugin] = plugins;
		if (!plugin) throw new Error("no plugin");
		const { container, rerender } = render(page(text));
		move(control(container, "speed"), "90");
		release(control(container, "speed"));
		rerender(
			page(text, [
				{
					...plugin,
					binder: {
						bind(blocks) {
							seen.push(...blocks.map((block) => block.state === "ready" && block.input.source));
							return plugin.binder?.bind(blocks) ?? { blocks: new Map() };
						},
					},
				},
			]),
		);
		expect(seen.length).toBeGreaterThan(0);
		expect(JSON.stringify(seen)).not.toContain("90");
	});
});

describe("controls", () => {
	const shown = (container: ParentNode, name: string) =>
		control(container, name).closest(".playmd-param")?.querySelector(".playmd-param-value")
			?.textContent;

	it("are the static page's controls, with something behind them", () => {
		const { container } = render(page(parameters));
		const html = container.querySelector(".playmd-params")?.outerHTML ?? "";
		expect(html).toContain("speed (km/h) ");
		expect(html).not.toContain("disabled");
		expect(control(container, "speed").getAttribute("aria-valuetext")).toBe("60 km/h");
		expect([...container.querySelectorAll("label")].map((label) => label.textContent)).toEqual([
			"speed (km/h) ",
			"mass ",
			"metal iron5",
			"on ",
			"name ",
		]);
	});

	it("change the value of each type, a number option as a number", () => {
		const { container } = render(
			page(
				`${parameters}{{ speed + 1 }}|{{ mass + 1 }}|{{ metal }}|{{ on ? "yes" : "no" }}|{{ name }}`,
			),
		);
		const text = () => container.querySelector("p")?.textContent;
		expect(text()).toBe("61|11|5|yes|x-y");
		move(control(container, "speed"), "120");
		move(control(container, "mass"), "2.5");
		fireEvent.change(control(container, "metal"), { target: { value: "iron" } });
		fireEvent.click(control(container, "on"));
		move(control(container, "name"), "Zoe 2");
		expect(text()).toBe("121|3.5|iron|no|Zoe 2");
		fireEvent.change(control(container, "metal"), { target: { value: "5" } });
		expect(text()).toBe("121|3.5|5|no|Zoe 2");
		expect(control(container, "speed").getAttribute("aria-valuetext")).toBe("120 km/h");
		expect(shown(container, "on")).toBe("false");
	});

	it("keep what a reader types, and mark it while it is not a value", () => {
		const { container } = render(page(`${parameters}{{ mass }}`));
		const mass = control(container, "mass");
		const value = () => container.querySelector("p")?.textContent;
		// Each step of typing 2.50: the text stays as typed, though 2.5 and 2.50 are one value.
		for (const [typed, expected] of [
			["2", "2"],
			["2.5", "2.5"],
			["2.50", "2.5"],
		] as const) {
			move(mass, typed);
			expect([mass.value, value()]).toEqual([typed, expected]);
			expect(mass.getAttribute("aria-invalid")).toBeNull();
		}
		for (const wrong of ["250", ""]) {
			move(mass, wrong);
			expect([mass.value, value()]).toEqual([wrong, "2.5"]);
			expect(mass.getAttribute("aria-invalid")).toBe("true");
			expect(shown(container, "mass")).toBe("2.5");
		}
		release(mass);
		expect(mass.value).toBe("");
		move(mass, "7.0");
		expect(mass.getAttribute("aria-invalid")).toBeNull();
		// Left with a value: the field shows it as the page does.
		release(mass);
		expect(mass.value).toBe("7");
	});

	it("keep a table that fails after a change to its own place, and bring it back", () => {
		const body = {
			columns: [
				{ label: "a", values: [1, 2] },
				{ label: "b", values: { $: "range(mass / 5)" } },
			],
		};
		const { container } = render(page(`${parameters}${fence("table", body)}`));
		const block = () => container.querySelector('[data-kind="table"]');
		expect(block()?.querySelectorAll("td")).toHaveLength(4);
		move(control(container, "mass"), "15");
		expect(block()?.textContent).toBe(
			'error: the columns have different lengths: "a" has 2 values, "b" has 3',
		);
		expect(block()?.querySelector('.playmd-value-error[role="note"]')).not.toBeNull();
		move(control(container, "mass"), "10");
		expect(block()?.querySelectorAll("td")).toHaveLength(4);
	});

	it("refuse a text outside the rule", () => {
		const { container } = render(page(`${parameters}{{ name }}`));
		const name = control(container, "name");
		move(name, "a;b");
		expect(name.getAttribute("aria-invalid")).toBe("true");
		expect(container.querySelector("p")?.textContent).toBe("x-y");
	});
});

describe("a document whose text changes", () => {
	it("keeps the reader's values where the new declaration allows them", () => {
		const text = (max: number) =>
			`${fence("params", { x: { type: "number", max, default: 1 } })}{{ x * 2 }}`;
		const { container, rerender } = render(page(text(100)));
		move(control(container, "x"), "50");
		rerender(page(text(60)));
		expect(control(container, "x").value).toBe("50");
		expect(container.querySelector("p")?.textContent).toBe("100");
		rerender(page(text(40)));
		expect(control(container, "x").value).toBe("1");
		expect(container.querySelector("p")?.textContent).toBe("2");
	});

	it("loses nothing when it is rendered again with the same text", () => {
		const text = `${parameters}{{ speed }}`;
		const { container, rerender } = render(page(text));
		move(control(container, "speed"), "90");
		rerender(page(text));
		expect(container.querySelector("p")?.textContent).toBe("90");
	});
});

describe("a page from a server", () => {
	it("shows the defaults, and the browser takes it over without a message", () => {
		const text = `${parameters}${fixture("params.md").replace(/```params[\s\S]*?```/, "")}\n\n{{ mass }}`;
		const element = page(text);
		const html = renderToString(element);
		expect(renderToStaticMarkup(element)).toContain('<strong class="playmd-value">');
		const container = document.createElement("div");
		container.innerHTML = html;
		document.body.append(container);
		const error = vi.spyOn(console, "error");
		const recovered = vi.fn();
		render(element, { container, hydrate: true, onRecoverableError: recovered });
		expect(error).not.toHaveBeenCalled();
		expect(recovered).not.toHaveBeenCalled();
		move(control(container, "mass"), "20");
		expect(container.querySelector("p:last-child")?.textContent).toBe("20");
		cleanup();
		container.remove();
		error.mockRestore();
	});

	it("has the same markup for a control as a page without scripts, but for `disabled`", async () => {
		const { staticParamsPlugin } = await import("../../src/index.js");
		const still = renderToStaticMarkup(
			<Markdown plugins={[staticParamsPlugin()]}>{parameters}</Markdown>,
		);
		const live = renderToStaticMarkup(page(parameters));
		const attributes = (html: string) =>
			html
				.replaceAll(/ disabled=""/g, "")
				// React writes attributes in its own order.
				.replaceAll(/<(\w+) ([^>]*?)\/?>/g, (_tag, name: string, list: string) =>
					[`<${name}`, ...(list.match(/[\w-]+="[^"]*"/g) ?? []).toSorted()].join(" "),
				);
		expect(still).toContain('disabled=""');
		expect(attributes(live)).toBe(attributes(still));
	});
});
