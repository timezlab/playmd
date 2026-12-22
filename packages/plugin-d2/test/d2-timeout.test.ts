import { createServerHost, toHast } from "@playmd/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { blocks, dataOf } from "../../core/test/block-helpers.js";

// Spec 004 research R3 (data-model.md Diagram plugin, options): a D2 call that does not settle
// drops the worker, so the next block gets a fresh one. The engine is a double here.

const engine = vi.hoisted(() => ({ made: 0, disposed: 0, hang: true, worker: [] as string[] }));

vi.mock("@d2lang/d2", () => ({
	D2: class {
		// Node's worker_threads Worker: D2 keeps one here, outside its typings.
		worker = {
			ref: () => engine.worker.push("ref"),
			unref: () => engine.worker.push("unref"),
		};
		constructor() {
			engine.made++;
		}
		validate() {
			return Promise.resolve({ valid: true, diagnostics: [] });
		}
		// As D2 does, dispose() rejects the calls still waiting on the worker.
		waiting: ((error: Error) => void)[] = [];
		renderSVG() {
			if (!engine.hang) return Promise.resolve("<svg></svg>");
			return new Promise((_resolve, reject) => this.waiting.push(reject));
		}
		dispose() {
			engine.disposed++;
			for (const reject of this.waiting) reject(new Error("D2 instance has been disposed"));
			return Promise.resolve();
		}
	},
}));

const { d2Plugin } = await import("../src/index.js");

afterEach(() => {
	vi.useRealTimers();
});

describe("D2's own time limit", () => {
	it("disposes the engine after timeoutMs and makes a new one for the next block", async () => {
		const plugin = d2Plugin({ timeoutMs: 30 });
		const tree = await toHast({
			children: "```d2\na -> b\n```\n",
			plugins: [plugin],
			host: createServerHost(),
		});
		expect(dataOf(blocks(tree)[0]).block.state).toBe("fallback");
		expect(engine.disposed).toBe(1);
		engine.hang = false;
		const next = await toHast({
			children: "```d2\nc -> d\n```\n",
			plugins: [plugin],
			host: createServerHost(),
		});
		expect(dataOf(blocks(next)[0]).poster).toBeDefined();
		expect(engine.made).toBe(2);
		engine.hang = true;
	});

	it("waits 14,000 ms by default", async () => {
		vi.useFakeTimers();
		const kind = d2Plugin().blockKinds[0];
		if (!kind || typeof kind.draw !== "function") throw new Error("no drawn kind");
		const disposedBefore = engine.disposed;
		const drawing = kind.draw("a -> b", {
			side: "server",
			theme: (await import("@playmd/core")).defaultLightTheme,
			input: { source: "a -> b", attributes: {}, display: "block", line: 1 },
		});
		const outcome = drawing.then(
			() => "drawn",
			() => "dropped",
		);
		await vi.advanceTimersByTimeAsync(13_999);
		expect(engine.disposed).toBe(disposedBefore);
		await vi.advanceTimersByTimeAsync(1);
		expect(await outcome).toBe("dropped");
		expect(engine.disposed).toBe(disposedBefore + 1);
	});
});

describe("D2's worker between draws", () => {
	it("holds the process only while a draw runs, so a script that drew can exit", async () => {
		engine.hang = false;
		engine.worker.length = 0;
		await toHast({
			children: "```d2\na -> b\n```\n\n```d2\nc -> d\n```\n",
			plugins: [d2Plugin()],
			host: createServerHost(),
		});
		engine.hang = true;
		expect(engine.worker[0]).toBe("ref");
		expect(engine.worker.at(-1)).toBe("unref");
	});
});
