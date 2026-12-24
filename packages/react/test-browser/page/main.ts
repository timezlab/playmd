// The test page of the hostile suite (spec 003 T033, ADR 0009). It renders one SVG the way
// playmd does (sanitizeSvg, then emitSealed, through react-dom/client), or, for the control,
// through a raw sink. Served only by run.mjs to a headless browser; never exported.
import { sanitizeSvg, scopeOf } from "@playmd/core";
import { emitSealed } from "@playmd/react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import gradient from "../../../core/test/fixtures/sanitize-svg/corpus/ec-gradient.svg?raw";
import { benignChecks, payloads } from "../../../core/test/fixtures/sanitize-svg/payloads.mjs";
import { runDiagramMode } from "./diagrams.js";
import { runParamsCharts, runParamsCost, runParamsMode, runParamsRedraw } from "./params.js";

interface Snapshot {
	readonly css: string;
	readonly bodyChildren: readonly string[];
}

declare global {
	interface Window {
		__ready?: boolean;
		__error?: string;
		snapshot: () => Snapshot;
	}
}

const watched = ["display", "visibility", "opacity", "background-color", "color", "font-size"];

/**
 * The computed style of the page's own elements and the list of the body's children, compared
 * with a clean page. The canary is found by its place, not by `getElementById`, which a
 * payload's `id="canary"` would answer first.
 */
window.snapshot = () => {
	const read = (element: Element | null) => {
		if (!element) return "missing";
		const style = getComputedStyle(element);
		return watched.map((name) => `${name}:${style.getPropertyValue(name)}`).join(";");
	};
	return {
		css: `body{${read(document.body)}} canary{${read(document.querySelector("body > div#canary"))}}`,
		bodyChildren: [...document.body.children].map((child) => `${child.tagName}#${child.id}`),
	};
};

const params = new URLSearchParams(location.search);
const stage = document.querySelector("body > div#stage") as HTMLElement;

function drawSealed(text: string, position: number, into: HTMLElement = stage): void {
	const result = sanitizeSvg(text, { scope: scopeOf({ source: text, themeId: "test", position }) });
	if (!result.ok) return; // a rejection is never drawn (rule 8)
	const root = createRoot(into);
	flushSync(() => root.render(emitSealed(result.tree)));
}

async function run(): Promise<void> {
	const mode = params.get("mode");
	const index = Number(params.get("i") ?? "0");
	const list = params.get("set") === "benign" ? benignChecks : payloads;
	const text = list[index]?.[1] ?? "";
	// The control (mode raw) needs nothing here: run.mjs wrote the payload into the HTML.
	if (mode === "sealed") drawSealed(text, index);
	else if (mode === "pair") {
		// US2 scenario 4: the same engine ids twice on one page, with different gradients.
		const other = gradient.replaceAll("#f00", "#0f0").replaceAll("#00f", "#ff0");
		const first = document.createElement("div");
		const second = document.createElement("div");
		stage.append(first, second);
		drawSealed(gradient, 1, first);
		drawSealed(other, 2, second);
	} else if (mode === "params") {
		runParamsMode(params, stage);
	} else if (mode === "params-cost") {
		runParamsCost(params, stage);
	} else if (mode === "params-charts") {
		await runParamsCharts(params, stage);
	} else if (mode === "params-redraw") {
		await runParamsRedraw(params, stage);
	} else if (mode !== null && mode !== "none") {
		// Spec 004: the diagram modes draw with the engines, which takes a while.
		await runDiagramMode(mode, params, stage);
	}
}

run()
	.catch((error: unknown) => {
		window.__error = String(error);
	})
	.finally(() => {
		window.__ready = true;
	});
