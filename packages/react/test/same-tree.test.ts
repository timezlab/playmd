import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createBrowserHost, createServerHost, defaultDarkTheme, toHast } from "@playmd/core";
import { codePlugin } from "@playmd/plugin-code";
import { mathPlugin } from "@playmd/plugin-math";
import { describe, expect, it } from "vitest";

// SC-002, FR-011, FR-015 (US3 scenario 1): one document, one theme, the same block tree on both
// hosts, scopes and posters included. In the react package because it sees both plugins.

const allBlocks = readFileSync(
	join(import.meta.dirname, "../../core/test/fixtures/blocks/all-blocks.md"),
	"utf8",
);

describe("the server and the browser draw the same blocks", () => {
	it.each([
		["the default theme", undefined],
		["the dark theme", defaultDarkTheme],
	])("gives equal trees through both hosts with %s", async (_name, theme) => {
		const render = (host: ReturnType<typeof createServerHost>) =>
			toHast({
				children: allBlocks,
				plugins: [mathPlugin(), codePlugin()],
				...(theme ? { theme } : {}),
				host,
			});
		const server = await render(createServerHost(theme ? { theme } : {}));
		const browser = await render(createBrowserHost(theme ? { theme } : {}));
		expect(JSON.stringify(browser)).toBe(JSON.stringify(server));
		// Every block was drawn, so the comparison covers the posters.
		const posters = JSON.stringify(server).match(/"poster":/g) ?? [];
		expect(posters.length).toBe(5);
	});
});
