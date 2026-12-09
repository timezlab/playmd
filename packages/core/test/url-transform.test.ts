import type { Element } from "hast";
import { describe, expect, it } from "vitest";
import { defaultUrlTransform, remoteImagesUrlTransform } from "../src/url-transform.js";

const link: Element = { type: "element", tagName: "a", properties: {}, children: [] };

// react-markdown's rules, which playmd keeps for every URL (data-model.md, UrlTransform).
describe("defaultUrlTransform: protocols", () => {
	it.each(["", "/a", "a", "./a", "../a", "#a", "?a=b", "//a.com"])(
		"keeps the relative URL %j",
		(url) => {
			expect(defaultUrlTransform(url, "href", link)).toBe(url);
		},
	);

	it.each([
		"http://a.com",
		"https://a.com",
		"HTTPS://A.COM",
		"irc://a",
		"ircs://a",
		"mailto:a@b.c",
		"xmpp:a@b.c",
	])("keeps the safe protocol in %j", (url) => {
		expect(defaultUrlTransform(url, "href", link)).toBe(url);
	});

	it.each([
		"javascript:alert(1)",
		"vbscript:alert(1)",
		"VBSCRIPT:alert(1)",
		"file:///etc/passwd",
		"data:text/html,a",
	])("empties the unsafe protocol in %j", (url) => {
		expect(defaultUrlTransform(url, "href", link)).toBe("");
	});

	it.each(["/a:b", "?a=b:c", "#a:b"])(
		"treats %j as relative: its first colon comes after `/`, `?` or `#`",
		(url) => {
			expect(defaultUrlTransform(url, "href", link)).toBe(url);
		},
	);
});

// playmd's remote-image rule (FR-008a), on top of react-markdown's rules.
describe("defaultUrlTransform: remote images", () => {
	const image: Element = { type: "element", tagName: "img", properties: {}, children: [] };

	it.each(["https://b.com/c.png", "http://b.com/c.png", "HTTP://B.COM/c.png", "//b.com/c.png"])(
		"removes the src of the remote image %j",
		(url) => {
			expect(defaultUrlTransform(url, "src", image)).toBeUndefined();
		},
	);

	it.each(["/c.png", "c.png", "./c.png", "#a", "?a=b"])("keeps the relative image %j", (url) => {
		expect(defaultUrlTransform(url, "src", image)).toBe(url);
	});

	it("keeps a remote href, and a remote src on an element that is not an image", () => {
		expect(defaultUrlTransform("https://b.com", "href", link)).toBe("https://b.com");
		const video: Element = { type: "element", tagName: "video", properties: {}, children: [] };
		expect(defaultUrlTransform("https://b.com/v.mp4", "src", video)).toBe("https://b.com/v.mp4");
	});

	it("matches remoteImagesUrlTransform everywhere except remote image sources", () => {
		for (const url of ["javascript:a", "mailto:a@b.c", "/a", "https://b.com"]) {
			expect(defaultUrlTransform(url, "href", link)).toBe(
				remoteImagesUrlTransform(url, "href", link),
			);
		}
		expect(remoteImagesUrlTransform("https://b.com/c.png", "src", image)).toBe(
			"https://b.com/c.png",
		);
	});
});
