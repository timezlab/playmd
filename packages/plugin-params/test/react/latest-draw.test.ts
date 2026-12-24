import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DrawTurns, LatestDraw } from "../../src/react/latest-draw.js";

// data-model.md "LatestDraw" (FR-023): one draw at a time, only the newest request, a rest after.

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
});
afterEach(() => {
	vi.useRealTimers();
});

/** A draw that takes `ms`, and what was started and shown. */
function setup(ms: (request: string) => number, turns = new DrawTurns()) {
	const started: string[] = [];
	const shown: string[] = [];
	const latest = new LatestDraw<string, string>(
		(request) => {
			started.push(request);
			return new Promise((resolve) => {
				setTimeout(() => resolve(`${request}!`), ms(request));
			});
		},
		(result) => shown.push(result),
		turns,
	);
	return { latest, started, shown };
}

describe("LatestDraw", () => {
	it("draws a request at once and shows it", async () => {
		const { latest, started, shown } = setup(() => 100);
		latest.request("a");
		expect(started).toEqual(["a"]);
		await vi.advanceTimersByTimeAsync(100);
		expect(shown).toEqual(["a!"]);
	});

	it("runs one at a time, and of what waits only the newest", async () => {
		const { latest, started, shown } = setup(() => 100);
		latest.request("a");
		latest.request("b");
		latest.request("c");
		expect(started).toEqual(["a"]);
		await vi.advanceTimersByTimeAsync(100);
		// "a" is old by now: it never shows.
		expect(shown).toEqual([]);
		await vi.advanceTimersByTimeAsync(99);
		expect(started).toEqual(["a"]);
		await vi.advanceTimersByTimeAsync(1);
		expect(started).toEqual(["a", "c"]);
		await vi.advanceTimersByTimeAsync(100);
		expect(shown).toEqual(["c!"]);
	});

	it("rests as long as the draw took, at most 250 ms, also when nothing waited", async () => {
		const { latest, started } = setup(() => 1_000);
		latest.request("a");
		await vi.advanceTimersByTimeAsync(1_000);
		latest.request("b");
		await vi.advanceTimersByTimeAsync(249);
		expect(started).toEqual(["a"]);
		await vi.advanceTimersByTimeAsync(1);
		expect(started).toEqual(["a", "b"]);
	});

	it("takes turns with the other pictures of a page, with a rest after each", async () => {
		const turns = new DrawTurns();
		const one = setup(() => 100, turns);
		const two = setup(() => 40, turns);
		one.latest.request("a");
		two.latest.request("b");
		two.latest.request("c");
		expect([one.started, two.started]).toEqual([["a"], []]);
		await vi.advanceTimersByTimeAsync(199);
		expect(two.started).toEqual([]);
		// The next one asked for, not the one that drew last.
		one.latest.request("d");
		await vi.advanceTimersByTimeAsync(1);
		expect([one.started, two.started]).toEqual([["a"], ["c"]]);
		await vi.advanceTimersByTimeAsync(80);
		expect(one.started).toEqual(["a", "d"]);
		await vi.advanceTimersByTimeAsync(100);
		expect([one.shown, two.shown]).toEqual([["a!", "d!"], ["c!"]]);
	});

	it("gives up its turn when it is cancelled", async () => {
		const turns = new DrawTurns();
		const one = setup(() => 100, turns);
		const two = setup(() => 40, turns);
		one.latest.request("a");
		two.latest.request("b");
		two.latest.cancel();
		await vi.advanceTimersByTimeAsync(1_000);
		expect(two.started).toEqual([]);
	});

	it("draws at once again after the rest", async () => {
		const { latest, started } = setup(() => 20);
		latest.request("a");
		await vi.advanceTimersByTimeAsync(40);
		latest.request("b");
		expect(started).toEqual(["a", "b"]);
	});

	it("shows nothing after it is cancelled, and works again after that", async () => {
		const { latest, started, shown } = setup(() => 100);
		latest.request("a");
		latest.request("b");
		latest.cancel();
		await vi.advanceTimersByTimeAsync(1_000);
		expect([started, shown]).toEqual([["a"], []]);
		latest.request("c");
		await vi.advanceTimersByTimeAsync(100);
		expect(shown).toEqual(["c!"]);
	});

	it("does not start a second draw when a request follows a cancel", async () => {
		const { latest, started, shown } = setup(() => 100);
		latest.request("a");
		latest.cancel();
		latest.request("b");
		expect(started).toEqual(["a"]);
		await vi.advanceTimersByTimeAsync(300);
		expect([started, shown]).toEqual([["a", "b"], ["b!"]]);
	});
});
