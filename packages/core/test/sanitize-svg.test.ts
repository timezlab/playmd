import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Element, Root, RootContent } from "hast";
import { toHtml } from "hast-util-to-html";
import { describe, expect, it } from "vitest";
import { isSealed, sanitizeSvg } from "../src/index.js";
import { benignChecks, payloads } from "./fixtures/sanitize-svg/payloads.mjs";

// ADR 0009 rules 1 to 8, one `describe` each, then the corpus (FR-017, research R14).

const fixtures = join(import.meta.dirname, "fixtures/sanitize-svg");
const scope = "pm-test";

const svg = (inner: string, attributes = "") =>
	`<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" ${attributes}>${inner}</svg>`;

function sanitize(text: string) {
	const result = sanitizeSvg(text, { scope });
	if (!result.ok) throw new Error(`rejected: ${result.reason}`);
	return result;
}

function html(text: string): string {
	return toHtml(sanitize(text).tree, { space: "svg" });
}

function elements(node: Root | RootContent): Element[] {
	const found: Element[] = [];
	if (node.type === "element") found.push(node);
	if ("children" in node) for (const child of node.children) found.push(...elements(child));
	return found;
}

function styleText(text: string): string {
	const style = elements(sanitize(text).tree).find((element) => element.tagName === "style");
	return style?.children.map((child) => (child.type === "text" ? child.value : "")).join("") ?? "";
}

describe("rule 1: one root svg", () => {
	it("returns a sealed tree holding one svg, with comments and the prolog dropped", () => {
		const result = sanitize(`<?xml version="1.0"?><!-- c -->${svg("<rect/>")}`);
		expect(isSealed(result.tree)).toBe(true);
		expect(result.tree.children.map((node) => node.type)).toEqual(["element"]);
		expect((result.tree.children[0] as Element).tagName).toBe("svg");
		expect(html(`<!-- c -->${svg("<rect/><!-- d -->")}`)).not.toContain("<!--");
	});

	it.each([
		["a second root", `${svg("")}<img src=x>`],
		["two svg roots", `${svg("")}${svg("")}`],
		["a math root", "<math><mi>x</mi></math>"],
		["text only", "hello"],
		["an svg broken out of by <p>", `<svg width="10"><p>x</p></svg>`],
		["nothing", ""],
	])("rejects %s", (_name, text) => {
		expect(sanitizeSvg(text, { scope }).ok).toBe(false);
	});
});

const allowed = [
	"svg",
	"g",
	"defs",
	"title",
	"desc",
	"rect",
	"circle",
	"ellipse",
	"line",
	"polyline",
	"polygon",
	"path",
	"text",
	"tspan",
	"textPath",
	"linearGradient",
	"radialGradient",
	"stop",
	"clipPath",
	"mask",
	"marker",
	"pattern",
	"symbol",
	"use",
	"image",
	"a",
	"style",
	"filter",
	"feBlend",
	"feColorMatrix",
	"feComposite",
	"feDropShadow",
	"feFlood",
	"feGaussianBlur",
	"feMerge",
	"feMergeNode",
	"feOffset",
];

describe("rule 2: the 37 elements", () => {
	it("keeps each of the 37", () => {
		expect(allowed).toHaveLength(37);
		for (const name of allowed.filter((name) => name !== "svg")) {
			// An empty `<style>` is dropped, so it gets a rule.
			const inner = name === "style" ? "rect{fill:red}" : "";
			const kept = elements(sanitize(svg(`<${name}>${inner}</${name}>`)).tree).map(
				(e) => e.tagName,
			);
			expect(kept, name).toContain(name);
		}
	});

	it.each([
		"script",
		"foreignObject",
		"animate",
		"set",
		"animateTransform",
		"iframe",
		"switch",
		"feImage",
	])("drops %s with its subtree", (name) => {
		// No self-closing tags: inside `foreignObject` the parser reads HTML, where `<rect/>`
		// stays open and would swallow the `circle`.
		const result = sanitize(svg(`<${name}><rect id="inside"></rect></${name}><circle></circle>`));
		const names = elements(result.tree).map((element) => element.tagName);
		expect(names).toEqual(["svg", "circle"]);
		expect(result.dropped).toContain(`element ${name}`);
	});
});

describe("rule 3: attributes", () => {
	it("keeps geometry and presentation attributes", () => {
		const out = html(svg(`<rect x="1" y="2" width="3" height="4" fill="#f00" stroke-width="2"/>`));
		expect(out).toContain('x="1"');
		expect(out).toContain('fill="#f00"');
		expect(out).toContain('stroke-width="2"');
	});

	it("drops event handlers, xmlns and data attributes", () => {
		const result = sanitize(
			svg(
				`<rect onclick="x()" onmouseover="y()" data-a="1" fill="red"/>`,
				'xmlns:xlink="http://www.w3.org/1999/xlink" onload="z()"',
			),
		);
		const out = toHtml(result.tree, { space: "svg" });
		expect(out).not.toMatch(/onclick|onmouseover|onload|xmlns|data-a/);
		expect(result.dropped).toEqual(
			expect.arrayContaining([
				"attribute onclick on rect",
				"attribute data-a on rect",
				"attribute xmlns on svg",
				"attribute xmlns:xlink on svg",
				"attribute onload on svg",
			]),
		);
	});

	it("keeps only allowlisted properties in a style attribute", () => {
		const out = html(svg(`<rect style="fill:red;position:fixed;z-index:9;stroke-width:2"/>`));
		expect(out).toContain("fill:red");
		expect(out).toContain("stroke-width:2");
		expect(out).not.toMatch(/position|z-index/);
	});
});

describe("rule 4: URLs", () => {
	it.each([
		["https://example.com/x?y=1", "https://example.com/x?y=1"],
		["mailto:a@b.co", "mailto:a@b.co"],
		[" HTTPS://Example.com", "https://example.com/"],
	])("keeps the link %j, normalized, with rel", (href, expected) => {
		const a = elements(sanitize(svg(`<a href="${href}"><rect/></a>`)).tree).find(
			(element) => element.tagName === "a",
		);
		expect(a?.properties.href).toBe(expected);
		expect(a?.properties.rel).toEqual(["noopener", "noreferrer", "nofollow"]);
	});

	it.each([
		"javascript:alert(1)",
		"jav&#x09;ascript:alert(1)",
		" JaVaScRiPt:alert(1)",
		"data:text/html,<b>x</b>",
		"/relative",
		"ftp://example.com",
	])("drops the link %j", (href) => {
		const out = html(svg(`<a href="${href}" xlink:href="${href}"><rect/></a>`));
		expect(out).not.toMatch(/href/);
	});

	it("allows `use` and `textPath` only to `#id`, scoped", () => {
		const out = html(
			svg(
				`<path id="p"/><use href="#p"/><use href="https://x.test/a.svg#p"/><textPath xlink:href="#p">t</textPath>`,
			),
		);
		expect(out.match(/href="#pm-test-p"/g)).toHaveLength(2);
		expect(out).not.toContain("x.test");
	});

	it("keeps a data: PNG image and drops an outside one", () => {
		const png = "data:image/png;base64,iVBORw0KGgo=";
		const result = sanitize(
			svg(
				`<image href="${png}"/><image href="https://x.test/a.png"/><image href="data:image/svg+xml,x"/>`,
			),
		);
		const images = elements(result.tree).filter((element) => element.tagName === "image");
		expect(images.map((image) => image.properties.href)).toEqual([png]);
		expect(result.dropped).toContain("element image (outside URL)");
	});
});

describe("rule 5: scope", () => {
	it("prefixes ids and the references to them, and puts the scope class on the root", () => {
		const out = html(
			svg(
				`<defs><linearGradient id="g"/></defs><rect id="unsetGlobal" fill="url(#g)" style="stroke:url(#g)"/><use href="#g"/>`,
			),
		);
		expect(out).toContain('class="pm-test"');
		expect(out).toContain('id="pm-test-g"');
		expect(out).toContain('id="pm-test-unsetGlobal"');
		expect(out).toContain('fill="url(#pm-test-g)"');
		expect(out).toContain("stroke:url(#pm-test-g)");
		expect(out).not.toMatch(/"g"|#g\)/);
	});

	it("prefixes selectors, keyframes and declared fonts", () => {
		const css = styleText(
			svg(
				`<style>.a > rect, #b:hover { fill: red; animation: spin 1s; font-family: f, serif } @keyframes spin { from { opacity: 0 } to { opacity: 1 } } @font-face { font-family: f; src: url(data:font/woff2;base64,AAAA) }</style>`,
			),
		);
		expect(css).toContain(".pm-test .a>rect");
		expect(css).toContain(".pm-test #pm-test-b:hover");
		expect(css).toContain("@keyframes pm-test-spin");
		expect(css).toContain("animation:pm-test-spin 1s");
		expect(css).toContain("font-family:pm-test-f,serif");
		expect(css).toMatch(
			/@font-face\{font-family:pm-test-f;src:url\(data:font\/woff2;base64,AAAA\)\}/,
		);
	});

	it("keeps a selector of the page out of the page", () => {
		const css = styleText(svg("<style>body, * , #canary, .canary { display: none }</style>"));
		expect(css).toBe(
			".pm-test body,.pm-test *,.pm-test #pm-test-canary,.pm-test .canary{display:none}",
		);
	});
});

describe("rule 6: CSS", () => {
	it.each([
		["a backslash", "r\\65 ct { fill: red }"],
		// In an SVG `<style>` the parser decodes entities, so `&lt;` is a `<` in the CSS.
		["a `<`", "rect { fill: red } a &lt; b { fill: red }"],
		["@import", "@import url(x.css); rect { fill: red }"],
		["expression(", "rect { width: expression(alert(1)) }"],
	])("drops the whole style on %s", (_name, css) => {
		const result = sanitize(svg(`<style>${css}</style><rect/>`));
		expect(elements(result.tree).map((element) => element.tagName)).toEqual(["svg", "rect"]);
		expect(result.dropped).toContain("element style (forbidden text)");
	});

	it("keeps the media queries of colour scheme and motion only", () => {
		const css = styleText(
			svg(
				"<style>@media screen and (prefers-color-scheme: dark) { rect { fill: #000 } } @media (prefers-reduced-motion: reduce) { rect { animation: none } } @media print { rect { fill: red } } @media (min-width: 1px) { rect { fill: red } }</style>",
			),
		);
		expect(css).toContain(
			"@media screen and (prefers-color-scheme:dark){.pm-test rect{fill:#000}}",
		);
		expect(css).toContain("@media (prefers-reduced-motion:reduce){.pm-test rect{animation:none}}");
		expect(css).not.toMatch(/print|min-width|fill:red/);
	});

	it("drops unlisted at-rules, properties, values and pseudo-classes", () => {
		const css = styleText(
			svg(
				"<style>@namespace x url(y); @supports (fill: red) { rect { fill: red } } rect { fill: url(http://x.test/a); stroke: red; position: fixed; behavior: url(x) } rect::before { fill: red } rect:not(.a) { fill: red } rect:first-child { fill: blue } rect[x] { fill: red } rect { fill: var(--x) }</style>",
			),
		);
		expect(css).toBe(".pm-test rect{stroke:red}.pm-test rect:first-child{fill:blue}");
	});

	it("drops an @font-face with a source other than data:font/woff2", () => {
		const css = styleText(
			svg(
				"<style>@font-face { font-family: f; src: url(https://x.test/f.woff2) } rect { font-family: f }</style>",
			),
		);
		expect(css).not.toContain("@font-face");
		expect(css).not.toContain("x.test");
	});
});

describe("rule 7: caps", () => {
	it("rejects more than 2,000,000 characters", () => {
		const text = svg(`<desc>${"x".repeat(2_000_000)}</desc>`);
		expect(sanitizeSvg(text, { scope })).toMatchObject({ ok: false });
	});

	it("rejects more than 100 levels and accepts 100", () => {
		const nest = (levels: number) => svg(`${"<g>".repeat(levels)}${"</g>".repeat(levels)}`);
		expect(sanitizeSvg(nest(99), { scope }).ok).toBe(true);
		expect(sanitizeSvg(nest(100), { scope })).toMatchObject({ ok: false });
	});
});

describe("rule 8 and the payloads", () => {
	// The browser suite proves these in a real page (T034); this checks the tree itself.
	it.each(payloads)("leaves nothing that runs in %s", (_label, text) => {
		const result = sanitizeSvg(text, { scope });
		if (!result.ok) return;
		const all = elements(result.tree);
		const names = all.map((element) => element.tagName);
		expect(names.filter((name) => !allowed.includes(name))).toEqual([]);
		for (const element of all) {
			expect(Object.keys(element.properties).filter((name) => /^on/i.test(name))).toEqual([]);
			const values = Object.values(element.properties).map(String).join(" ");
			expect(values).not.toMatch(/javascript:|127\.0\.0\.1|^(unsetGlobal|canary)$/i);
			if (element.tagName === "style") {
				expect(JSON.stringify(element.children)).not.toMatch(/@import|url\(http|expression\(/i);
			}
		}
		expect(all.map((element) => element.properties.id).filter(Boolean)).not.toContain(
			"unsetGlobal",
		);
	});

	it.each(benignChecks)("keeps %s", (label, text) => {
		const out = toHtml(sanitize(text).tree, { space: "svg" });
		const kept: Record<string, string> = {
			"benign-link-https": 'href="https://example.com/x?y=1"',
			"benign-link-mailto": 'href="mailto:a@b.co"',
			"benign-internal-ref": 'fill="url(#pm-test-g)"',
			"benign-data-png": 'href="data:image/png;base64,',
		};
		expect(out).toContain(kept[label]);
	});
});

describe("the corpus (FR-017)", () => {
	const corpus = join(fixtures, "corpus");
	const approved: Record<string, string[]> = JSON.parse(
		readFileSync(join(fixtures, "dropped.json"), "utf8"),
	);
	const files = readdirSync(corpus).filter((name) => name.endsWith(".svg"));

	it("has the 20 files and an approved list for each", () => {
		expect(files).toHaveLength(20);
		expect(Object.keys(approved).sort()).toEqual(files.sort());
	});

	it.each(files)("accepts %s and drops exactly the approved list", (name) => {
		const result = sanitize(readFileSync(join(corpus, name), "utf8"));
		expect(result.dropped).toEqual(approved[name]);
	});
});
