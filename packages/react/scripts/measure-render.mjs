// The render cost of a streamed answer (spec 002, SC-007; docs/reference/render-cost.md).
// Renders <Markdown> into a jsdom root and appends 8 characters per update, 40 times; prints the
// median time of one update with `isStreaming` (split, memo, repair) and without it (one parse
// of the whole text, the S1 path). Uses the built dist/ of both packages: run `pnpm build` first.
import { existsSync, readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const reactDist = fileURLToPath(new URL("../dist/index.js", import.meta.url));
if (!existsSync(reactDist)) {
	throw new Error(`Missing ${reactDist}. Run \`pnpm build\` at the repo root first.`);
}

// React reads NODE_ENV and the DOM globals when it loads, so they are set before the dynamic
// imports. Production React, as a consumer ships it: the development build checks and warns on
// every element and costs several times more.
process.env.NODE_ENV ??= "production";
const dom = new JSDOM("<!doctype html><div id=root></div>");
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;

const { createElement } = await import("react");
const { createRoot } = await import("react-dom/client");
const { flushSync } = await import("react-dom");
const { Markdown } = await import("@playmd/react");
const { default: remarkGfm } = await import("remark-gfm");

const appends = 40;
const appendSize = 8;
const remarkPlugins = [remarkGfm];

function fixture(name) {
	const path = fileURLToPath(
		new URL(`../../core/test/fixtures/streaming/${name}`, import.meta.url),
	);
	return readFileSync(path, "utf8");
}

function repeat(unit, bytes) {
	let text = "";
	while (text.length < bytes) text += unit;
	return text.slice(0, bytes);
}

const list = Array.from({ length: 800 }, (_, index) => `- item ${index} with a few words\n`);
const cases = [
	["chat-20kb.md", fixture("chat-20kb.md")],
	["800-item list (last block)", list.join("")],
	[
		"25 KB paragraph (last block)",
		repeat("A sentence of plain words in one long paragraph. ", 25_000),
	],
	[
		"54 KB open fence (last block)",
		`\`\`\`python\n${repeat("value = compute(value) + 1\n", 54_000)}`,
	],
];

function median(values) {
	const sorted = values.toSorted((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)];
}

function measure(text, isStreaming) {
	const container = document.createElement("div");
	const root = createRoot(container);
	const start = text.length - appends * appendSize;
	const render = (end) =>
		flushSync(() => {
			root.render(createElement(Markdown, { isStreaming, remarkPlugins }, text.slice(0, end)));
		});
	render(start);
	const times = [];
	for (let tick = 1; tick <= appends; tick++) {
		const before = performance.now();
		render(start + tick * appendSize);
		times.push(performance.now() - before);
	}
	root.unmount();
	return median(times);
}

console.log(`node ${process.version}; median of ${appends} updates of ${appendSize} characters`);
for (const [name, text] of cases) {
	const streaming = measure(text, true);
	const whole = measure(text, false);
	console.log(
		`${name} (${text.length} B): isStreaming ${streaming.toFixed(2)} ms, whole text ${whole.toFixed(2)} ms`,
	);
}
