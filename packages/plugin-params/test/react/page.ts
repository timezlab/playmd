import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent } from "@testing-library/react";

// Shared by the React tests: the fixture, and a reader's hand on a control.

export const fixture = (name: string) =>
	readFileSync(join(import.meta.dirname, "..", "fixtures", name), "utf8");

export const fence = (info: string, body: unknown) =>
	`\`\`\`${info}\n${typeof body === "string" ? body : JSON.stringify(body)}\n\`\`\`\n\n`;

export function control(container: ParentNode, name: string): HTMLInputElement {
	const found = container.querySelector<HTMLInputElement>(`[name="${name}"]`);
	if (!found) throw new Error(`no control "${name}"`);
	return found;
}

/** What a browser sends while a slider moves or a reader types. */
export function move(element: HTMLElement, value: string): void {
	fireEvent.input(element, { target: { value } });
}

/** What a browser sends when the slider is let go, or a field is left. */
export function release(element: HTMLElement): void {
	fireEvent(element, new Event("change", { bubbles: true }));
}
