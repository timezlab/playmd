// @vitest-environment jsdom
import { Markdown } from "@playmd/react";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ParamsUrlState, paramsPlugin } from "../../src/react/index.js";
import { control, fence, move, release } from "./page.js";

// US4; FR-025 to FR-027; contract, "ParamsUrlState".

const plugins = [paramsPlugin()];
const parameters = fence("params", {
	speed: { type: "range", min: 0, max: 120, step: 5, default: 60 },
	mass: { type: "number", default: 10 },
});
const page = (text = `${parameters}{{ speed }}/{{ mass }}`) => (
	<Markdown plugins={plugins}>{text}</Markdown>
);
const sentence = (container: ParentNode) => container.querySelector("p")?.textContent;

/** Opens an address as a click on a link does: `hashchange` follows, as in a browser. */
async function follow(hash: string): Promise<void> {
	await act(async () => {
		const changed = new Promise((resolve) =>
			window.addEventListener("hashchange", resolve, { once: true }),
		);
		window.location.hash = hash;
		await changed;
	});
}

const scrolled: string[] = [];

beforeEach(() => {
	window.history.replaceState(null, "", "/page?tab=1");
	scrolled.length = 0;
	// jsdom has no layout, so it has no `scrollIntoView`.
	Element.prototype.scrollIntoView = function scrollIntoView() {
		scrolled.push(this.id);
	};
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.useRealTimers();
});

describe("without ParamsUrlState", () => {
	it("reads and writes nothing", () => {
		window.history.replaceState(null, "", "/page#p.speed=90");
		const { container } = render(page());
		expect(sentence(container)).toBe("60/10");
		move(control(container, "speed"), "30");
		release(control(container, "speed"));
		expect(sentence(container)).toBe("30/10");
		expect(window.location.hash).toBe("#p.speed=90");
	});
});

describe("ParamsUrlState", () => {
	it("opens a page at the address's values, after a hydration without a message", () => {
		window.history.replaceState(null, "", "/page#p.speed=90&p.mass=nine");
		const element = <ParamsUrlState>{page()}</ParamsUrlState>;
		const container = document.createElement("div");
		container.innerHTML = renderToString(element);
		expect(sentence(container)).toContain("60");
		document.body.append(container);
		const problems: unknown[] = [];
		vi.spyOn(console, "error").mockImplementation((...problem) => problems.push(problem));
		render(element, {
			container,
			hydrate: true,
			onRecoverableError: (error) => problems.push(error),
		});
		expect(sentence(container)).toBe("90/10");
		expect(control(container, "speed").value).toBe("90");
		expect(problems).toEqual([]);
		// Opening a page is no change of the reader's: the address stays as it was sent.
		expect(window.location.hash).toBe("#p.speed=90&p.mass=nine");
	});

	it("writes on release only, keeps the rest of the address, and adds no history entry", () => {
		window.history.replaceState({ kept: 1 }, "", "/page?tab=1#results");
		const entries = window.history.length;
		const { container } = render(<ParamsUrlState>{page()}</ParamsUrlState>);
		const speed = control(container, "speed");
		for (const value of ["65", "70", "90"]) move(speed, value);
		expect(window.location.hash).toBe("#results");
		release(speed);
		expect(window.location.href).toBe("http://localhost:3000/page?tab=1#results&p.speed=90");
		expect(window.history.length).toBe(entries);
		expect(window.history.state).toEqual({ kept: 1 });
	});

	it("writes on a page whose path starts with two slashes, which alone would name another site", () => {
		window.history.replaceState(null, "", "http://localhost:3000//evil.example/doc?tab=1#a");
		const { container } = render(<ParamsUrlState>{page()}</ParamsUrlState>);
		move(control(container, "speed"), "90");
		release(control(container, "speed"));
		expect(window.location.href).toBe("http://localhost:3000//evil.example/doc?tab=1#a&p.speed=90");
	});

	it("drops a value from the address once it is the default again", async () => {
		window.history.replaceState(null, "", "/page?tab=1#p.speed=90");
		const { container } = render(<ParamsUrlState>{page()}</ParamsUrlState>);
		move(control(container, "speed"), "60");
		release(control(container, "speed"));
		expect(window.location.href).toBe("http://localhost:3000/page?tab=1");
	});

	it("writes at most a few times a second, and ends on the last value", () => {
		vi.useFakeTimers();
		const { container } = render(<ParamsUrlState>{page()}</ParamsUrlState>);
		const write = vi.spyOn(window.history, "replaceState");
		// An arrow key held down for 3 seconds: Safari throws after 100 calls in 30 seconds.
		for (let press = 0; press < 90; press++) {
			move(control(container, "speed"), String((press % 24) * 5));
			release(control(container, "speed"));
			act(() => vi.advanceTimersByTime(33));
		}
		move(control(container, "speed"), "95");
		release(control(container, "speed"));
		act(() => vi.advanceTimersByTime(1_000));
		expect(window.location.hash).toBe("#p.speed=95");
		expect(write.mock.calls.length).toBeLessThanOrEqual(10);
	});

	it("leaves the mark of a router out of the state, so that the router sees the address", () => {
		// Next.js skips its own update for a state that holds `__NA`, and puts the mark back itself.
		window.history.replaceState({ __NA: true, kept: 1 }, "", "/page");
		const { container } = render(<ParamsUrlState>{page()}</ParamsUrlState>);
		const write = vi.spyOn(window.history, "replaceState");
		move(control(container, "speed"), "90");
		release(control(container, "speed"));
		expect(write.mock.calls).toEqual([[{ kept: 1 }, "", "http://localhost:3000/page#p.speed=90"]]);
	});

	it("follows a link to other values, and keeps its own on a link to a heading", async () => {
		const { container } = render(
			<ParamsUrlState>
				<h2 id="résumé">R</h2>
				<h2 id="decay">D</h2>
				{page()}
			</ParamsUrlState>,
		);
		await follow("#decay&p.speed=90&p.mass=3");
		expect(sentence(container)).toBe("90/3");
		// A name the link leaves out is at its default.
		await follow("#r%C3%A9sum%C3%A9&p.speed=30");
		expect(sentence(container)).toBe("30/10");
		// The browser finds no element for the whole hash, so the page scrolls to the heading.
		expect(scrolled).toEqual(["decay", "résumé"]);
		await follow("#decay");
		expect(sentence(container)).toBe("30/10");
		expect(window.location.hash).toBe("#decay&p.speed=30");
		expect(scrolled).toHaveLength(2);
	});

	it("scrolls to the heading of an address it opens", () => {
		window.history.replaceState(null, "", "/page#decay&p.speed=90");
		render(
			<ParamsUrlState>
				<h2 id="decay">D</h2>
				{page()}
			</ParamsUrlState>,
		);
		expect(scrolled).toEqual(["decay"]);
	});

	it("keeps two documents apart by their prefixes", async () => {
		window.history.replaceState(null, "", "/page#a.speed=90&b.speed=30");
		const { container } = render(
			<>
				<section id="a">
					<ParamsUrlState prefix="a">{page()}</ParamsUrlState>
				</section>
				<section id="b">
					<ParamsUrlState prefix="b">{page()}</ParamsUrlState>
				</section>
			</>,
		);
		const [a, b] = ["#a", "#b"].map((id) => container.querySelector(id) as HTMLElement);
		expect([a, b].map((section) => section && sentence(section))).toEqual(["90/10", "30/10"]);
		if (!b) throw new Error("no second document");
		move(control(b, "mass"), "4");
		release(control(b, "mass"));
		expect(window.location.hash).toBe("#a.speed=90&b.speed=30&b.mass=4");
	});

	it("gives the address to the first of two documents, and says so once", () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		window.history.replaceState(null, "", "/page#p.speed=90");
		const { container } = render(
			<StrictMode>
				<ParamsUrlState>
					<section id="a">{page()}</section>
					<section id="b">{page()}</section>
				</ParamsUrlState>
			</StrictMode>,
		);
		const section = (id: string) => container.querySelector(id) as HTMLElement;
		expect([sentence(section("#a")), sentence(section("#b"))]).toEqual(["90/10", "60/10"]);
		move(control(section("#b"), "speed"), "30");
		release(control(section("#b"), "speed"));
		expect(sentence(section("#b"))).toBe("30/10");
		expect(window.location.hash).toBe("#p.speed=90");
		expect(error).toHaveBeenCalledTimes(1);
		expect(error.mock.calls[0]?.[0]).toContain('ParamsUrlState "p" holds more than one document');
	});

	it.each(["", "1p", "a.b", "p&q", "p="])("refuses the prefix %j", (prefix) => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		const wrong = (children: ReactNode) => (
			<ParamsUrlState prefix={prefix}>{children}</ParamsUrlState>
		);
		expect(() => render(wrong(null))).toThrow(`the prefix ${JSON.stringify(prefix)}`);
	});

	it("keeps the reader's values when the text changes, also when the address is behind", async () => {
		const element = (text: string) => <ParamsUrlState>{page(text)}</ParamsUrlState>;
		const { container, rerender } = render(element(`${parameters}{{ speed }}/{{ mass }}`));
		const speed = control(container, "speed");
		for (const value of ["65", "70"]) {
			move(speed, value);
			release(speed);
		}
		// Two releases in one moment: the second one is not written yet.
		expect(window.location.hash).toBe("#p.speed=65");
		rerender(element(`${parameters}{{ speed }} + {{ mass }}`));
		expect(sentence(container)).toBe("70 + 10");
		await waitFor(() => expect(window.location.hash).toBe("#p.speed=70"));
	});

	it("writes nothing after the document left the page", () => {
		vi.useFakeTimers();
		const { container, unmount } = render(<ParamsUrlState>{page()}</ParamsUrlState>);
		for (const value of ["65", "70"]) {
			move(control(container, "speed"), value);
			release(control(container, "speed"));
		}
		unmount();
		window.history.replaceState(null, "", "/other");
		vi.advanceTimersByTime(5_000);
		window.dispatchEvent(new HashChangeEvent("hashchange"));
		expect(window.location.href).toBe("http://localhost:3000/other");
	});
});
