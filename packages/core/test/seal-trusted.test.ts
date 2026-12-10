import type { Root } from "hast";
import { describe, expect, it } from "vitest";
import { isSealed, seal } from "../src/index.js";

// Stage 6 for trusted engines (research R6, FR-014).

const scope = "pm-test";

function sealHtml(text: string): Root {
	const result = seal({ format: "trusted-html", engine: "test", text }, { scope });
	if (!result.ok) throw new Error(result.reason);
	return result.tree;
}

describe("seal: trusted engine output", () => {
	it.each(["embed", "link", "meta", "base"])("drops the void element <%s>", (tag) => {
		const html = JSON.stringify(sealHtml(`<span>keep</span><${tag} title="t">`));
		expect(html).toContain("keep");
		expect(html).not.toContain(`"tagName":"${tag}"`);
	});

	it.each(["script", "style", "iframe", "object", "form", "template"])(
		"drops <%s> with its subtree",
		(tag) => {
			const html = JSON.stringify(sealHtml(`<span>keep</span><${tag}><b>gone</b></${tag}>`));
			expect(html).toContain("keep");
			expect(html).not.toContain(`"tagName":"${tag}"`);
			expect(html).not.toContain("gone");
		},
	);

	it("drops foreignObject inside an svg", () => {
		const html = JSON.stringify(
			sealHtml("<svg><foreignObject><p>gone</p></foreignObject><rect/></svg>"),
		);
		expect(html).not.toContain("foreignObject");
		expect(html).toContain('"rect"');
	});

	it("drops event handlers, URL attributes and ids", () => {
		const html = JSON.stringify(
			sealHtml(
				'<a href="javascript:alert(1)" onclick="x()" id="alert" class="k">a</a><img src="https://x.test/i.png" srcset="y 1x"><svg><use xlink:href="https://x.test/s.svg#a"/></svg>',
			),
		);
		for (const name of ["href", "onClick", '"id"', "src", "srcSet", "xLinkHref"]) {
			expect(html).not.toContain(name);
		}
		expect(html).toContain('"className":["k"]');
	});

	it.each([
		"background:url(https://x.test/a)",
		"width:expression(alert(1))",
		"@import 'x'",
		"color:\\72 ed",
		"color:red</style>",
	])("drops the style %j", (style) => {
		const html = JSON.stringify(
			sealHtml(`<span style="${style.replaceAll('"', "&quot;")}">a</span>`),
		);
		expect(html).not.toContain('"style"');
	});

	it("keeps KaTeX-shaped styles", () => {
		const html = JSON.stringify(
			sealHtml('<span style="height:1em;vertical-align:-0.25em">a</span>'),
		);
		expect(html).toContain("height:1em;vertical-align:-0.25em");
	});

	it("drops comments and keeps text", () => {
		const tree = sealHtml("<!-- c --><b>t</b>");
		expect(JSON.stringify(tree)).not.toContain('"comment"');
		expect(JSON.stringify(tree)).toContain('"value":"t"');
	});

	it("copies a trusted hast tree instead of changing it", () => {
		const tree: Root = {
			type: "root",
			children: [
				{ type: "element", tagName: "span", properties: { onClick: "x()" }, children: [] },
			],
		};
		const result = seal({ format: "trusted-hast", engine: "test", tree }, { scope });
		expect(result.ok).toBe(true);
		expect(tree.children[0]).toMatchObject({ properties: { onClick: "x()" } });
	});

	it("brands only what it sealed", () => {
		const tree = sealHtml("<b>a</b>");
		expect(isSealed(tree)).toBe(true);
		expect(isSealed(structuredClone(tree))).toBe(false);
		expect(isSealed({ type: "root", children: [] })).toBe(false);
	});
});
