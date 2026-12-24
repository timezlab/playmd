import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type CoreOptions, toHastSync } from "@playmd/core";
import { toHtml } from "hast-util-to-html";
import { staticParamsPlugin } from "../src/index.js";

// Shared by the tests without React: a document at its defaults, as HTML.

export const fixture = (name: string) =>
	readFileSync(join(import.meta.dirname, "fixtures", name), "utf8");

const plugins = [staticParamsPlugin()];

export function html(children: string, options: Partial<CoreOptions> = {}): string {
	return toHtml(toHastSync({ plugins, ...options, children }));
}

export const fence = (info: string, body: unknown) =>
	`\`\`\`${info}\n${typeof body === "string" ? body : JSON.stringify(body)}\n\`\`\`\n\n`;

/** Two numbers, a text, a switch and a choice, for formulas to use. */
export const parameters = fence("params", {
	a: { type: "number", default: 2 },
	b: { type: "number", default: 3 },
	c: { type: "number", default: 4 },
	name: { type: "text", default: "x-y" },
	on: { type: "toggle", default: true },
	metal: { type: "select", options: ["iron", "gold"], default: "gold" },
});

/** The HTML after the controls: what a test about the other blocks looks at. */
export function afterControls(children: string, options: Partial<CoreOptions> = {}): string {
	const whole = html(parameters + children, options);
	const end = "</div></div></playmd-block>";
	return whole.slice(whole.indexOf(end) + end.length).trim();
}

/** The markup of a prose binding with this content. */
export const bound = (value: string) =>
	`<playmd-inline><span class="playmd-value">${value}</span></playmd-inline>`;

export const failed = (reason: string) =>
	`<span class="playmd-value-error" role="note">error: ${reason}</span>`;
