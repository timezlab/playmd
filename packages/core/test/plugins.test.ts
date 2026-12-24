import { describe, expect, it } from "vitest";
import {
	type BlockKind,
	type DocumentBinder,
	isSyntaxOn,
	type Plugin,
	toHastSync,
} from "../src/index.js";

// FR-003 and data-model.md Plugin.name, BlockKind.name, BlockKind.match, BlockKind.draw and
// BlockKind.layout: what a consumer gets wrong at setup is thrown, naming both sides.

const drawn = (name: string, match: BlockKind["match"]): BlockKind => ({
	name,
	match,
	parse: (input) => ({ ok: true, spec: input.source }),
	draw: async () => ({
		format: "trusted-hast",
		engine: "test",
		tree: { type: "root", children: [] },
	}),
});

const plugin = (name: string, ...blockKinds: BlockKind[]): Plugin => ({ name, blockKinds });
const syntaxOn: Plugin = { name: "syntax", blockKinds: [], syntax: true };

describe("plugin setup checks", () => {
	it("throws when a plugin is listed twice", () => {
		const math = plugin("math", drawn("math", { fence: ["math"] }));
		expect(() => isSyntaxOn({ plugins: [math, plugin("math")] })).toThrow(
			'playmd plugin "math" is listed twice',
		);
	});

	it("throws when two plugins declare one kind name", () => {
		expect(() =>
			isSyntaxOn({
				plugins: [
					plugin("a", drawn("chart", { fence: ["chart"] })),
					plugin("b", drawn("chart", { fence: ["chart2"] })),
				],
			}),
		).toThrow('block kind "chart" is claimed by plugins "a" and "b"');
	});

	it.each([
		["fence", { fence: ["python"] }, 'block kind for fence "python"'],
		["container", { container: ["columns"] }, 'block kind for container "columns"'],
		["node", { node: ["math"] }, 'block kind for node "math"'],
	] as const)("throws when two plugins match one %s", (_what, match, subject) => {
		expect(() =>
			isSyntaxOn({ plugins: [plugin("a", drawn("one", match)), plugin("b", drawn("two", match))] }),
		).toThrow(`${subject} is claimed by plugins "a" and "b"`);
	});

	it("throws on two kinds with fence `*`", () => {
		expect(() =>
			isSyntaxOn({
				plugins: [
					plugin("a", drawn("one", { fence: "*" })),
					plugin("b", drawn("two", { fence: "*" })),
				],
			}),
		).toThrow('block kind for fence "*" is claimed by plugins "a" and "b"');
	});

	it("lets a named language and `*` live together; the named one wins", () => {
		const plugins = [
			plugin("code", drawn("code", { fence: "*" })),
			plugin("math", drawn("math", { fence: ["math"] })),
		];
		expect(() => isSyntaxOn({ plugins })).not.toThrow();
		const tree = toHastSync({ children: "```math\nx\n```\n\n```python\ny\n```\n", plugins });
		const kinds = tree.children
			.filter((node) => node.type === "element")
			.map((node) => node.data?.playmdBlock?.block.kind);
		expect(kinds).toEqual(["math", "code"]);
	});

	it.each([
		[
			"both",
			{
				draw: async () => ({ format: "svg", text: "" }),
				layout: () => ({ type: "element", tagName: "div", properties: {}, children: [] }),
			},
		],
		["neither", {}],
	] as const)("throws on a kind with %s of draw and layout", (_what, extra) => {
		const kind = {
			name: "odd",
			match: { fence: ["odd"] },
			parse: () => ({ ok: true, spec: 0 }),
			...extra,
		};
		expect(() => isSyntaxOn({ plugins: [plugin("p", kind as unknown as BlockKind)] })).toThrow(
			'block kind "odd" of plugin "p" needs exactly one of `draw` and `layout`',
		);
	});

	it("lets one kind match a fence and a node type", () => {
		const dot = plugin("p", drawn("dot", { fence: ["dot"], node: ["highlight"] }));
		// `==y==` is a `highlight` node only when a plugin sets `syntax`.
		const tree = toHastSync({ children: "```dot\nx\n```\n\n==y==\n", plugins: [dot, syntaxOn] });
		expect(JSON.stringify(tree).match(/"kind":"dot"/g)).toHaveLength(2);
	});

	it.each([
		["nothing", {}],
		["empty lists", { fence: [], node: [] }],
	])("throws on a kind that matches %s", (_what, match) => {
		expect(() => isSyntaxOn({ plugins: [plugin("p", drawn("none", match))] })).toThrow(
			'block kind "none" of plugin "p" matches no fence, container or node',
		);
	});

	it("still rejects a remark plugin passed in `plugins` (S2)", () => {
		const remarkPlugin = () => undefined;
		expect(() => isSyntaxOn({ plugins: [remarkPlugin as unknown as Plugin] })).toThrow(
			"pass remark plugins in `remarkPlugins`",
		);
	});
});

// Spec 005 (contracts/public-api.md, @playmd/core): bound kinds and the binder.
describe("bound kinds at setup", () => {
	const binder: DocumentBinder = { bind: () => ({ blocks: new Map() }) };
	const bound: BlockKind = {
		name: "metric",
		match: { fence: ["metric"] },
		parse: (input) => ({ ok: true, spec: input.source }),
		bound: true,
	};

	it("accepts a bound kind beside its binder, and a drawn kind with bind and no binder", () => {
		const chart = { ...drawn("chart", { fence: ["chart"] }), bind: () => ({ ok: true, spec: 0 }) };
		expect(() =>
			isSyntaxOn({
				plugins: [{ ...plugin("params", bound), binder }, plugin("echarts", chart as BlockKind)],
			}),
		).not.toThrow();
		expect(() => isSyntaxOn({ plugins: [plugin("echarts", chart as BlockKind)] })).not.toThrow();
	});

	it.each([
		["draw", { draw: async () => ({ format: "svg", text: "" }) }],
		[
			"layout",
			{ layout: () => ({ type: "element", tagName: "div", properties: {}, children: [] }) },
		],
	] as const)("throws on a kind with both bound and %s", (_what, extra) => {
		const kind = { ...bound, ...extra } as unknown as BlockKind;
		expect(() => isSyntaxOn({ plugins: [{ ...plugin("p", kind), binder }] })).toThrow(
			'block kind "metric" of plugin "p" needs exactly one of `draw` and `layout`, or `bound: true`',
		);
	});

	it("throws on a bound kind whose plugin has no binder, also when another plugin has one", () => {
		expect(() =>
			isSyntaxOn({ plugins: [{ ...plugin("other"), binder }, plugin("p", bound)] }),
		).toThrow('block kind "metric" is bound, but plugin "p" has no `binder`');
	});

	it("throws on two binders", () => {
		expect(() =>
			isSyntaxOn({
				plugins: [
					{ ...plugin("a"), binder },
					{ ...plugin("b"), binder },
				],
			}),
		).toThrow('the binder is claimed by plugins "a" and "b"');
	});
});
