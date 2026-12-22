import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Root } from "hast";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Poster } from "../src/index.js";
import { seal } from "../src/seal/seal.js";
import { sealLazily } from "../src/seal/seal-lazily.js";

// Spec 004 US1 (research R1, FR-002, FR-004): drawAndSeal loads each format's sealer on first
// use, gives the same tree as the synchronous seal, and fails closed when a sealer cannot load.

const corpusDir = join(import.meta.dirname, "fixtures", "sanitize-svg", "corpus");
const scope = "p-test";

const trustedHast: Root = {
	type: "root",
	children: [
		{
			type: "element",
			tagName: "span",
			properties: { className: ["token"], style: "color: #cf222e", onClick: "x()" },
			children: [{ type: "text", value: "const" }],
		},
	],
};

const posters: Array<[string, Poster]> = [
	...readdirSync(corpusDir)
		.filter((file) => file.endsWith(".svg"))
		.map((file): [string, Poster] => [
			file,
			{ format: "svg", text: readFileSync(join(corpusDir, file), "utf8") },
		]),
	[
		"trusted-html",
		{
			format: "trusted-html",
			engine: "test",
			text: '<span class="katex"><span style="height:1em" onclick="x()">x</span><script>y()</script></span>',
		},
	],
	["trusted-hast", { format: "trusted-hast", engine: "test", tree: trustedHast }],
];

describe("sealLazily", () => {
	it.each(posters)("seals %s to the same tree as seal", async (_name, poster) => {
		const eager = seal(poster, { scope });
		const lazy = await sealLazily(poster, { scope });
		expect(lazy.ok).toBe(eager.ok);
		if (lazy.ok && eager.ok) expect(JSON.stringify(lazy.tree)).toBe(JSON.stringify(eager.tree));
	});

	it("refuses an unknown format", async () => {
		const result = await sealLazily({ format: "png" } as unknown as Poster, { scope });
		expect(result).toEqual({ ok: false, reason: "unknown poster format" });
	});
});

describe("a sealer that fails to load", () => {
	afterEach(() => {
		vi.doUnmock("../src/seal/sanitize-svg.js");
		vi.resetModules();
	});

	it("gives a failure, and the block shows its fallback with no picture", async () => {
		vi.resetModules();
		vi.doMock("../src/seal/sanitize-svg.js", () => {
			throw new Error("the chunk could not be fetched");
		});
		const fresh = await import("../src/seal/seal-lazily.js");
		const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>hi</text></svg>';
		const result = await fresh.sealLazily({ format: "svg", text: svg }, { scope });
		expect(result.ok).toBe(false);

		// Not ../src/index.js: it re-exports sanitizeSvg statically, for consumers who seal by hand.
		const { toHast } = await import("../src/to-hast.js");
		const { createServerHost } = await import("../src/host/create-host.js");
		const tree = await toHast({
			children: "```pic\nx\n```\n",
			plugins: [
				{
					name: "pic",
					blockKinds: [
						{
							name: "pic",
							match: { fence: ["pic"] },
							parse: (input) => ({ ok: true, spec: input.source }),
							draw: async () => ({ format: "svg", text: svg }),
						},
					],
				},
			],
			host: createServerHost(),
		});
		const html = JSON.stringify(tree);
		expect(html).toContain("playmd-fallback");
		expect(html).not.toContain('"svg"');
	});
});
