import { fromMarkdown } from "mdast-util-from-markdown";
import { codes } from "micromark-util-symbol";
import type { Construct } from "micromark-util-types";
import remarkGfm from "remark-gfm";
import { describe, expect, it } from "vitest";
import { bindingFromMarkdown, bindingSyntax } from "../src/syntax/binding-syntax.js";
import { afterControls, bound, failed, fence, html } from "./render.js";

// {{ ... }} in prose (FR-014, research R4).

describe("a formula in a sentence", () => {
	it.each([
		["plain", "a {{ a + b }} b", `<p>a ${bound("5")} b</p>`],
		["without spaces", "{{a+b}}", `<p>${bound("5")}</p>`],
		["that markdown would read as emphasis", "{{ a*b*c }}", `<p>${bound("24")}</p>`],
		["that HTML would read as a tag", "{{ a < b }} x >", `<p>${bound("true")} x ></p>`],
		["over a soft line break", "{{ a +\nb }}", `<p>${bound("5")}</p>`],
		[
			"over a line break in a quote",
			"> {{ a +\n> b }}",
			`<blockquote>\n<p>${bound("5")}</p>\n</blockquote>`,
		],
		["with a closing brace in the text beside it", "{{ a }}}", `<p>${bound("2")}}</p>`],
		["twice", "{{ a }}{{ b }}", `<p>${bound("2")}${bound("3")}</p>`],
		["in a heading", "## v {{ a }}", `<h2>v ${bound("2")}</h2>`],
		["in emphasis", "**{{ a }}**", `<p><strong>${bound("2")}</strong></p>`],
		["in a link's text", "[{{ a }}](/x)", `<p><a href="/x">${bound("2")}</a></p>`],
		["in a list", "- {{ a }}", `<ul>\n<li>${bound("2")}</li>\n</ul>`],
		["text", "{{ name }} {{ metal }}", `<p>${bound("x-y")} ${bound("gold")}</p>`],
	])("%s", (_name, text, expected) => {
		expect(afterControls(text)).toBe(expected);
	});

	it("is one cell's content in a GFM table", () => {
		const table = "| h |\n| - |\n| {{ a }} |\n";
		expect(afterControls(table, { remarkPlugins: [remarkGfm] })).toContain(
			`<td>${bound("2")}</td>`,
		);
	});

	it.each([
		["an unknown name", "{{ sped }}", 'unknown name "sped"'],
		["an empty formula", "{{ }}", "the formula is empty"],
		["no single value", "{{ range(50) }}", "an array of 50 values has no single value to show"],
		[
			"a formula far too long",
			`{{ ${"1+".repeat(500_000)}1 }}`,
			"the formula is longer than 1,000 characters",
		],
	])("shows an error value for %s, and the rest of the sentence", (_name, text, reason) => {
		expect(afterControls(`x ${text} y`)).toBe(
			`<p>x <playmd-inline>${failed(reason)}</playmd-inline> y</p>`,
		);
	});
});

describe("what stays as written in a document with parameters", () => {
	it.each([
		["an escaped brace", "\\{{ a }}", "<p>{{ a }}</p>"],
		["both braces escaped", "\\{\\{ a }}", "<p>{{ a }}</p>"],
		["an opener that is never closed", "x {{ a } y", "<p>x {{ a } y</p>"],
		["a single brace", "{ a }", "<p>{ a }</p>"],
		["inline code", "`{{ a }}`", "<p><code>{{ a }}</code></p>"],
		["a code block", "    {{ a }}", "<pre><code>{{ a }}\n</code></pre>"],
		[
			"a fence",
			fence("text", "{{ a }}").trim(),
			'<pre><code class="language-text">{{ a }}\n</code></pre>',
		],
		["a link's address", "[x](/a?{{a}})", '<p><a href="/a?%7B%7Ba%7D%7D">x</a></p>'],
		["a link's title", '[x](/a "{{ a }}")', '<p><a href="/a" title="{{ a }}">x</a></p>'],
		["alt text", "![{{ a }}](/i.png)", '<p><img src="/i.png" alt="{{ a }}"></p>'],
	])("%s", (_name, text, expected) => {
		expect(afterControls(text)).toBe(expected);
	});

	it("many openers that are never closed cost no more than reading them", () => {
		const started = performance.now();
		const text = "{{ ".repeat(50_000);
		expect(afterControls(text)).toContain("{{ {{ {{");
		expect(performance.now() - started).toBeLessThan(5_000);
	});

	it.each(["{{\n", "[{{", "a {{ b "])(
		"after one search to the end for a closer, %j splits the text no more",
		(unit) => {
			// Every attempt splits the text around it, and joining the pieces again takes a time that
			// grows with their square.
			const construct = bindingSyntax.text?.[codes.leftCurlyBrace] as Construct;
			let attempts = 0;
			const counted: Construct = {
				...construct,
				tokenize(effects, ok, nok) {
					attempts++;
					return construct.tokenize.call(this, effects, ok, nok);
				},
			};
			fromMarkdown(unit.repeat(1_000), {
				extensions: [{ text: { [codes.leftCurlyBrace]: counted } }],
				mdastExtensions: [bindingFromMarkdown],
			});
			expect(attempts).toBe(1);
		},
	);
});

describe("a document without parameters", () => {
	it("shows the braces as written, as one text with the words around them", () => {
		expect(html("a {{ b }} c {{ d }}")).toBe("<p>a {{ b }} c {{ d }}</p>");
	});

	it("evaluates once a params block is there, also a wrong one, whose names are then unknown", () => {
		expect(html(`{{ a }}\n\n${fence("params", "{")}`)).toContain(
			`<playmd-inline>${failed('unknown name "a"')}</playmd-inline>`,
		);
	});
});
