// @vitest-environment jsdom
import type { BlockKind, Plugin, Poster } from "@playmd/core";
import { createServerHost } from "@playmd/core";
import { type BoundBlockProps, Markdown, MarkdownAsync, PlaymdHostProvider } from "@playmd/react";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BlockIsland } from "../../src/react/block-island.js";
import { paramsPlugin } from "../../src/react/index.js";
import { control, fence, move, release } from "./page.js";

// A drawn kind of another plugin in a document with parameters (FR-020, FR-023; contract,
// "chart"). A stand-in for plugin-echarts: a package's tests import no other plugin.

const defer = () => {
	let settle = () => {};
	const promise = new Promise<void>((resolve) => {
		settle = resolve;
	});
	return { promise, settle };
};

function setup() {
	/** Every draw, with the value drawn; a draw waits while `gate` is set. */
	const draws: string[] = [];
	const state: { gate?: ReturnType<typeof defer> | undefined } = {};
	const kind: BlockKind<{ n: unknown }> = {
		name: "pic",
		match: { fence: ["pic"] },
		where: "both",
		parse: (input) => ({ ok: true, spec: JSON.parse(input.source) }),
		bind({ value, compare, baseline }) {
			const { n } = value as { n: unknown };
			if (n === 13) return { ok: false, reason: "13 is refused" };
			const { n: before } = (baseline ?? {}) as { n?: unknown };
			return { ok: true, spec: compare && before !== undefined ? { n, before } : { n } };
		},
		async draw(spec): Promise<Poster | { format: "invalid"; reason: string }> {
			draws.push(JSON.stringify(spec));
			await state.gate?.promise;
			if (spec.n === 404) throw new Error("engine broke");
			if (spec.n === 400) return { format: "invalid", reason: "the engine found it wrong" };
			return {
				format: "svg",
				text: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><text x="1" y="5">${JSON.stringify(spec)}</text></svg>`,
			};
		},
	};
	const drawn: Plugin = { name: "pic", blockKinds: [kind] };
	return { draws, state, plugins: [paramsPlugin(), drawn] };
}

const text = (info = "pic") =>
	`${fence("params", { x: { type: "number", default: 1 } })}${fence(info, { n: { $: "x" } })}`;
const picture = (container: ParentNode) =>
	container.querySelector('[data-kind="pic"] svg')?.textContent;
const box = (container: ParentNode) => container.querySelector('[data-kind="pic"]')?.textContent;
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 5)));

afterEach(cleanup);

/** Under Server Components a block gets no plugins, only what the page's provider holds. */
function BlockFromServer({ plugins: _plugins, ...props }: BoundBlockProps) {
	return <BlockIsland {...props} />;
}

function fromServer([, drawn]: readonly Plugin[]) {
	const params = paramsPlugin();
	const islands = { ...params.islands, Block: BlockFromServer };
	const plugins = [{ ...params, islands }, ...(drawn ? [drawn] : [])];
	return MarkdownAsync({ plugins, host: createServerHost(), children: text() });
}

describe("a picture in a document with parameters", () => {
	it("is the server's until the first change, and again back at the defaults", async () => {
		const { draws, plugins } = setup();
		const page = await MarkdownAsync({ plugins, host: createServerHost(), children: text() });
		const { container } = render(page);
		expect(draws).toEqual(['{"n":1}']);
		await settle();
		expect(draws).toHaveLength(1);
		const x = control(container, "x");
		move(x, "2");
		await waitFor(() => expect(picture(container)).toBe('{"n":2}'));
		move(x, "1");
		expect(picture(container)).toBe('{"n":1}');
		expect(draws).toEqual(['{"n":1}', '{"n":2}']);
	});

	it("is drawn in the browser when no server drew it", async () => {
		const { draws, plugins } = setup();
		const { container } = render(<Markdown plugins={plugins}>{text()}</Markdown>);
		await waitFor(() => expect(picture(container)).toBe('{"n":1}'));
		move(control(container, "x"), "2");
		await waitFor(() => expect(picture(container)).toBe('{"n":2}'));
		expect(draws).toHaveLength(2);
	});

	it("stays while the next one is drawn", async () => {
		const { state, plugins } = setup();
		const { container } = render(<Markdown plugins={plugins}>{text()}</Markdown>);
		await waitFor(() => expect(picture(container)).toBe('{"n":1}'));
		for (const [value, before] of [
			["2", 1],
			["3", 2],
		] as const) {
			state.gate = defer();
			move(control(container, "x"), value);
			await settle();
			expect(picture(container)).toBe(`{"n":${before}}`);
			state.gate.settle();
			await waitFor(() => expect(picture(container)).toBe(`{"n":${value}}`));
		}
	});

	it("gets the default values beside the live ones to compare", async () => {
		const { plugins } = setup();
		const { container } = render(
			<Markdown plugins={plugins}>{text("pic {compare=baseline}")}</Markdown>,
		);
		await waitFor(() => expect(picture(container)).toBe('{"n":1}'));
		move(control(container, "x"), "2");
		await waitFor(() => expect(picture(container)).toBe('{"n":2,"before":1}'));
	});

	it("waits for the release with bind=commit", async () => {
		const { draws, plugins } = setup();
		const { container } = render(
			<Markdown plugins={plugins}>{text("pic {bind=commit}")}</Markdown>,
		);
		await waitFor(() => expect(picture(container)).toBe('{"n":1}'));
		const x = control(container, "x");
		for (const value of ["2", "3", "4"]) move(x, value);
		await settle();
		expect(draws).toHaveLength(1);
		release(x);
		await waitFor(() => expect(picture(container)).toBe('{"n":4}'));
		expect(draws).toHaveLength(2);
	});

	it("gives way to a box that says what is wrong, and comes back", async () => {
		const { plugins } = setup();
		const { container } = render(<Markdown plugins={plugins}>{text()}</Markdown>);
		const x = control(container, "x");
		move(x, "13");
		await waitFor(() => expect(box(container)).toContain("pic line 5: 13 is refused"));
		move(x, "400");
		await waitFor(() => expect(box(container)).toContain("pic line 5: the engine found it wrong"));
		move(x, "404");
		// The engine failed: the block shows its source, as in S3b.
		await waitFor(() =>
			expect(container.querySelector('[data-kind="pic"] pre.playmd-fallback')?.textContent).toBe(
				'{"n":{"$":"x"}}',
			),
		);
		move(x, "2");
		await waitFor(() => expect(picture(container)).toBe('{"n":2}'));
	});

	it("shows an error at once when its formula fails", async () => {
		const { plugins } = setup();
		const { container } = render(
			<Markdown plugins={plugins}>{text().replace('"$":"x"', '"$":"1 / x"')}</Markdown>,
		);
		await waitFor(() => expect(picture(container)).toBe('{"n":1}'));
		move(control(container, "x"), "0");
		expect(box(container)).toContain("pic line 5: n: the result is not a finite number");
		move(control(container, "x"), "2");
		await waitFor(() => expect(picture(container)).toBe('{"n":0.5}'));
	});

	it("stays at the defaults, and says so, when the browser has no plugin to draw it", async () => {
		const { plugins } = setup();
		const page = await fromServer(plugins);
		const { container } = render(<PlaymdHostProvider>{page}</PlaymdHostProvider>);
		expect(box(container)).toBe('{"n":1}');
		move(control(container, "x"), "2");
		await settle();
		expect(box(container)).toBe('{"n":1}This pic shows the default values.');
		expect(container.querySelector("p.playmd-note")).not.toBeNull();
		move(control(container, "x"), "1");
		expect(box(container)).toBe('{"n":1}');
	});

	it("is drawn with the provider's plugins when a server gave it none", async () => {
		const { plugins } = setup();
		const page = await fromServer(plugins);
		const { container } = render(<PlaymdHostProvider plugins={plugins}>{page}</PlaymdHostProvider>);
		move(control(container, "x"), "2");
		await waitFor(() => expect(picture(container)).toBe('{"n":2}'));
	});
});
