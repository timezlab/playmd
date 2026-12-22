import type { Element, Root, RootContent } from "hast";
import { describe, expect, it, vi } from "vitest";
import {
	type BlockData,
	type BlockKind,
	createBrowserHost,
	createServerHost,
	defaultDarkTheme,
	type InvalidSource,
	isSealed,
	type Plugin,
	type Poster,
	toHast,
	type Where,
} from "../src/index.js";

// Stage 5 with a counting test-double kind (FR-007 to FR-010, FR-013; data-model.md
// RenderHost.side, RenderHost.cacheSize and the cache key).

function countingKind(
	where: Where,
	draw: (source: string) => Promise<Poster | InvalidSource> = async (source) => ({
		format: "trusted-hast",
		engine: "test",
		tree: { type: "root", children: [{ type: "text", value: `drawn:${source}` }] },
	}),
) {
	const calls = { draw: 0 };
	const kind: BlockKind<string> = {
		name: "pic",
		match: { fence: ["pic"] },
		where,
		parse: (input) => ({ ok: true, spec: input.source }),
		draw: async (spec) => {
			calls.draw++;
			return draw(spec);
		},
	};
	const plugins: Plugin[] = [{ name: "pic", blockKinds: [kind] }];
	return { calls, kind, plugins };
}

function blocks(tree: Root): Element[] {
	const found: Element[] = [];
	const walk = (nodes: readonly RootContent[]) => {
		for (const node of nodes) {
			if (node.type !== "element") continue;
			if (node.tagName === "playmd-block") found.push(node);
			walk(node.children);
		}
	};
	walk(tree.children);
	return found;
}

const dataOf = (element: Element | undefined): BlockData => {
	const data = element?.data?.playmdBlock;
	if (!data) throw new Error("no block data");
	return data;
};

const fence = (source: string) => `\`\`\`pic\n${source}\n\`\`\`\n`;

describe("hosts", () => {
	it("draws and seals a ready block, and puts the poster in the tree", async () => {
		const { plugins } = countingKind("both");
		const tree = await toHast({ children: fence("a"), plugins, host: createServerHost() });
		const data = dataOf(blocks(tree)[0]);
		expect(isSealed(data.poster)).toBe(true);
		expect(JSON.stringify(blocks(tree)[0]?.children)).toContain("drawn:a");
	});

	it("shows the fallback for a browser-only kind on the server host, with no draw (FR-009)", async () => {
		const { calls, plugins } = countingKind("browser");
		const tree = await toHast({ children: fence("a"), plugins, host: createServerHost() });
		// Still ready, with no poster: stage 7 hands it to the browser's block component, which
		// draws it after hydration (spec 004, Mermaid under @playmd/next).
		expect(dataOf(blocks(tree)[0]).block.state).toBe("ready");
		expect(dataOf(blocks(tree)[0]).poster).toBeUndefined();
		expect(calls.draw).toBe(0);
		// US3 scenario 2: the source, in the default fallback box.
		const box = blocks(tree)[0]?.children[0];
		expect(box?.type === "element" && box.tagName).toBe("pre");
		expect(box?.type === "element" && box.properties.className).toEqual(["playmd-fallback"]);
		expect(JSON.stringify(box)).toContain('"value":"a');
		const browser = await toHast({ children: fence("a"), plugins, host: createBrowserHost() });
		expect(isSealed(dataOf(blocks(browser)[0]).poster)).toBe(true);
	});

	it.each([
		[
			"throws",
			async (): Promise<Poster> => {
				throw new Error("engine broke");
			},
		],
		["rejects", (): Promise<Poster> => Promise.reject(new Error("engine broke"))],
	])("shows the fallback when draw %s, and toHast resolves (FR-007)", async (_how, draw) => {
		const { plugins } = countingKind("both", draw);
		const tree = await toHast({
			children: `${fence("a")}\nafter\n`,
			plugins,
			host: createServerHost(),
		});
		expect(dataOf(blocks(tree)[0]).block.state).toBe("fallback");
		expect(JSON.stringify(tree)).toContain("after");
	});

	it("draws the same block once per host and theme (FR-010)", async () => {
		const { calls, plugins } = countingKind("both");
		const host = createServerHost();
		await toHast({ children: fence("a"), plugins, host });
		await toHast({ children: fence("a"), plugins, host });
		expect(calls.draw).toBe(1);
		await toHast({ children: fence("a"), plugins, host, theme: defaultDarkTheme });
		expect(calls.draw).toBe(2);
	});

	it("shares one draw between two equal blocks drawn at the same time", async () => {
		const { calls, plugins } = countingKind("both");
		const tree = await toHast({
			children: `${fence("a")}\n${fence("a")}`,
			plugins,
			host: createServerHost(),
		});
		expect(blocks(tree)).toHaveLength(2);
		expect(calls.draw).toBe(1);
	});

	it("evicts the least recently used poster past cacheSize", async () => {
		const { calls, plugins } = countingKind("both");
		const host = createServerHost({ cacheSize: 2 });
		for (const source of ["a", "b", "c"]) await toHast({ children: fence(source), plugins, host });
		expect(calls.draw).toBe(3);
		await toHast({ children: fence("c"), plugins, host });
		expect(calls.draw).toBe(3);
		await toHast({ children: fence("a"), plugins, host });
		expect(calls.draw).toBe(4);
	});

	it.each([
		["two roots", '<svg xmlns="http://www.w3.org/2000/svg"></svg><svg></svg>'],
		["over the size cap", `<svg>${" ".repeat(2_000_001)}</svg>`],
	])(
		"shows the fallback, and nothing of the raw SVG, when sealing rejects %s (FR-013)",
		async (_what, text) => {
			const { plugins } = countingKind("both", async () => ({ format: "svg", text }));
			const tree = await toHast({ children: fence("x"), plugins, host: createServerHost() });
			const [element] = blocks(tree);
			expect(dataOf(element).block.state).toBe("fallback");
			expect(dataOf(element).poster).toBeUndefined();
			expect(JSON.stringify(element?.children)).not.toContain('"svg"');
			expect(element?.children[0]).toMatchObject({
				tagName: "pre",
				properties: { className: ["playmd-fallback"] },
			});
		},
	);
});

describe("host cache identity", () => {
	it("never shares a poster between two kinds that only share a name", async () => {
		const first = countingKind("both", async () => ({
			format: "trusted-hast",
			engine: "t",
			tree: { type: "root", children: [{ type: "text", value: "first" }] },
		}));
		const second = countingKind("both", async () => ({
			format: "trusted-hast",
			engine: "t",
			tree: { type: "root", children: [{ type: "text", value: "second" }] },
		}));
		const host = createServerHost();
		await toHast({ children: fence("same"), plugins: first.plugins, host });
		const tree = await toHast({ children: fence("same"), plugins: second.plugins, host });
		expect(JSON.stringify(tree)).toContain("second");
		expect(second.calls.draw).toBe(1);
	});
});

// Spec 004 (research R2, R3; data-model.md HostOptions.drawTimeoutMs, InvalidSource,
// PosterResult.invalid).
describe("host time limit and invalid sources", () => {
	const ready = async (kind: BlockKind, source = "a") => {
		const tree = await toHast({
			children: fence(source),
			plugins: [{ name: "pic", blockKinds: [kind] }],
		});
		const block = dataOf(blocks(tree)[0]).block;
		if (block.state !== "ready") throw new Error(`not ready: ${block.state}`);
		return block;
	};

	it("gives up on a draw that does not settle within drawTimeoutMs, and does not cache it", async () => {
		const { calls, kind } = countingKind("both", () => new Promise<Poster>(() => {}));
		const host = createServerHost({ drawTimeoutMs: 50 });
		const block = await ready(kind);
		const started = Date.now();
		const first = await host.draw(kind, block);
		expect(Date.now() - started).toBeLessThan(2_000);
		expect(first).toEqual({ ok: false, reason: "took longer than 50 ms" });
		await host.draw(kind, block);
		expect(calls.draw).toBe(2);
	});

	it("shows the fallback for a block whose draw times out", async () => {
		const { plugins } = countingKind("both", () => new Promise<Poster>(() => {}));
		const tree = await toHast({
			children: fence("a"),
			plugins,
			host: createServerHost({ drawTimeoutMs: 20 }),
		});
		expect(dataOf(blocks(tree)[0]).block.state).toBe("fallback");
	});

	it("has a default limit of 15,000 ms", async () => {
		vi.useFakeTimers();
		try {
			const { kind } = countingKind("both", () => new Promise<Poster>(() => {}));
			const host = createServerHost();
			const block = await ready(kind);
			const drawing = host.draw(kind, block);
			let settled = false;
			void drawing.then(() => {
				settled = true;
			});
			await vi.advanceTimersByTimeAsync(14_999);
			expect(settled).toBe(false);
			await vi.advanceTimersByTimeAsync(1);
			expect(await drawing).toEqual({ ok: false, reason: "took longer than 15000 ms" });
		} finally {
			vi.useRealTimers();
		}
	});

	it("passes an InvalidSource on as invalid, and caches it", async () => {
		const invalid: InvalidSource = { format: "invalid", reason: "bad edge", line: 2 };
		const { calls, kind } = countingKind("both", async () => invalid);
		const host = createServerHost();
		const block = await ready(kind);
		expect(await host.draw(kind, block)).toEqual({
			ok: false,
			reason: "bad edge",
			invalid: { line: 2 },
		});
		await host.draw(kind, block);
		expect(calls.draw).toBe(1);
	});

	it("still does not cache a draw that throws", async () => {
		const { calls, kind } = countingKind("both", async () => {
			throw new Error("engine broke");
		});
		const host = createServerHost();
		const block = await ready(kind);
		await host.draw(kind, block);
		await host.draw(kind, block);
		expect(calls.draw).toBe(2);
	});
});
