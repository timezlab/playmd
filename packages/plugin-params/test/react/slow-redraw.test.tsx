// @vitest-environment jsdom
import type { BlockKind, Plugin } from "@playmd/core";
import { Markdown } from "@playmd/react";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { paramsPlugin } from "../../src/react/index.js";
import { control, fence, move, release } from "./page.js";

// US6 (FR-022, FR-023, SC-005): a block whose engine takes half a second. Real timers: the sealer
// loads by a dynamic import, which fake ones do not wait for.

const drawMs = 500;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A page with a slow picture of `x`; `draws` holds every value the engine was asked for. */
function open(info: string, more = "") {
	const draws: unknown[] = [];
	const kind: BlockKind<{ n: unknown }> = {
		name: "pic",
		match: { fence: ["pic"] },
		where: "both",
		parse: (input) => ({ ok: true, spec: JSON.parse(input.source) }),
		bind: ({ value }) => ({ ok: true, spec: value }),
		async draw({ n }) {
			draws.push(n);
			await pause(drawMs);
			return {
				format: "svg",
				text: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><text x="1" y="5">${n}</text></svg>`,
			};
		},
	};
	const slow: Plugin = { name: "pic", blockKinds: [kind] };
	const parameters = { x: { type: "range", min: 0, max: 100, default: 0 } };
	const text = `${fence("params", parameters)}${fence(info, { n: { $: "x" } })}${more}`;
	const plugins = [paramsPlugin(), slow];
	const { container } = render(<Markdown plugins={plugins}>{text}</Markdown>);
	const picture = () => container.querySelector('[data-kind="pic"] svg')?.textContent;
	/** What the block showed, in order: a picture's text, or "none" once there was a picture. */
	const shown: unknown[] = [];
	new MutationObserver(() => {
		const now = picture() ?? "none";
		if (now !== shown.at(-1) && (now !== "none" || shown.length > 0)) shown.push(now);
	}).observe(container, { characterData: true, childList: true, subtree: true });
	return { container, draws, picture, shown };
}

/** A hand on the slider: 20 values in less time than one draw takes. */
async function drag(slider: HTMLElement): Promise<void> {
	for (let value = 1; value <= 20; value++) {
		move(slider, String(value));
		await pause(10);
	}
}

afterEach(cleanup);

describe("a picture that takes half a second", () => {
	it("follows a drag to its last value and never shows one in between", async () => {
		const { container, draws, picture, shown } = open("pic");
		await waitFor(() => expect(picture()).toBe("0"), { timeout: 3_000 });
		await drag(control(container, "x"));
		await waitFor(() => expect(picture()).toBe("20"), { timeout: 3_000 });
		await pause(drawMs + 300);
		expect(shown).toEqual(["0", "20"]);
		// The default, the first value of the drag, and the last one.
		expect(draws).toEqual([0, 1, 20]);
	});

	it("is drawn once, on release, with bind=commit, and a metric waits with it", async () => {
		const metric = fence("metric {bind=commit}", { label: "L", value: { $: "x" } });
		const { container, draws, picture, shown } = open("pic {bind=commit}", metric);
		const metricText = () => container.querySelector(".playmd-metric")?.textContent;
		await waitFor(() => expect(picture()).toBe("0"), { timeout: 3_000 });
		const slider = control(container, "x");
		await drag(slider);
		expect(metricText()).toBe("L 0");
		expect(draws).toEqual([0]);
		release(slider);
		expect(metricText()).toBe("L 20");
		await waitFor(() => expect(picture()).toBe("20"), { timeout: 3_000 });
		expect(draws).toEqual([0, 20]);
		expect(shown).toEqual(["0", "20"]);
	});

	it("is not drawn again for a value it was drawn for before", async () => {
		const { container, draws, picture, shown } = open("pic");
		const slider = control(container, "x");
		await waitFor(() => expect(picture()).toBe("0"), { timeout: 3_000 });
		for (const value of ["7", "8"]) {
			move(slider, value);
			await waitFor(() => expect(picture()).toBe(value), { timeout: 3_000 });
		}
		await pause(300);
		const started = performance.now();
		move(slider, "7");
		await waitFor(() => expect(picture()).toBe("7"));
		expect(performance.now() - started).toBeLessThan(drawMs / 2);
		// The default too, and the last picture stays until it is there: the page never blinks.
		shown.length = 0;
		move(slider, "0");
		expect(picture()).toBe("7");
		await waitFor(() => expect(picture()).toBe("0"));
		expect(shown).toEqual(["7", "0"]);
		expect(draws).toEqual([0, 7, 8]);
	});
});
