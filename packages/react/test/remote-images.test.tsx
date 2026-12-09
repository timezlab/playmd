import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Markdown, remoteImagesUrlTransform } from "../src/index.js";

// FR-008a to FR-008c: remote images are off by default, and one setting turns them on.
// React adds a `<link rel="preload">` before an image that has a `src`.

afterEach(() => {
	vi.restoreAllMocks();
});

describe("default URL rewriter: remote images", () => {
	it.each(["https://b.com/c.png", "http://b.com/c.png", "HTTPS://B.COM/c.png", "//b.com/c.png"])(
		"removes the src of the remote image %s",
		(url) => {
			expect(renderToStaticMarkup(<Markdown>{`![a](${url})`}</Markdown>)).toBe(
				'<p><img alt="a"/></p>',
			);
		},
	);

	it("logs no React error for a removed src", () => {
		const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
		renderToStaticMarkup(<Markdown>{"![a](https://b.com/c.png)"}</Markdown>);
		expect(consoleError).not.toHaveBeenCalled();
	});

	it.each(["/c.png", "c.png", "./c.png"])("keeps the relative image %s", (url) => {
		expect(renderToStaticMarkup(<Markdown>{`![a](${url})`}</Markdown>)).toBe(
			`<link rel="preload" as="image" href="${url}"/><p><img src="${url}" alt="a"/></p>`,
		);
	});

	it("keeps a remote link", () => {
		expect(renderToStaticMarkup(<Markdown>{"[a](https://b.com)"}</Markdown>)).toBe(
			'<p><a href="https://b.com">a</a></p>',
		);
	});
});

describe("remoteImagesUrlTransform", () => {
	it("keeps the remote image", () => {
		const html = renderToStaticMarkup(
			<Markdown urlTransform={remoteImagesUrlTransform}>{"![a](https://b.com/c.png)"}</Markdown>,
		);
		expect(html).toBe(
			'<link rel="preload" as="image" href="https://b.com/c.png"/><p><img src="https://b.com/c.png" alt="a"/></p>',
		);
	});

	it("still empties an unsafe protocol", () => {
		expect(
			renderToStaticMarkup(
				<Markdown urlTransform={remoteImagesUrlTransform}>{"[a](javascript:alert(1))"}</Markdown>,
			),
		).toBe('<p><a href="">a</a></p>');
	});
});

describe("a custom urlTransform", () => {
	it("replaces the default entirely and sees the remote URL", () => {
		const seen: string[] = [];
		const html = renderToStaticMarkup(
			<Markdown
				urlTransform={(url) => {
					seen.push(url);
					return url;
				}}
			>
				{"![a](https://b.com/c.png)"}
			</Markdown>,
		);
		expect(seen).toEqual(["https://b.com/c.png"]);
		expect(html).toContain('src="https://b.com/c.png"');
	});
});
