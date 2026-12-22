import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { createServerHost, toHast } from "@playmd/core";
import { d2Plugin } from "@playmd/plugin-d2";
import { echartsPlugin } from "@playmd/plugin-echarts";
import { graphvizPlugin } from "@playmd/plugin-graphviz";
import { mermaidPlugin } from "@playmd/plugin-mermaid";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { section } from "../../core/test/block-helpers.js";

// Spec 004 T041 (research R6, the D2 icon risk of R5): the hostile blocks of the four fixtures,
// drawn on a server host, make no request. Their outside images and icons point at a local
// server that counts every request it gets.

const fixtureHost = "127.0.0.1:18112";
const plugins = [graphvizPlugin(), d2Plugin(), echartsPlugin(), mermaidPlugin()];
// After the draws, time for a request an engine fired and did not await to arrive.
const settleMs = 300;

let server: Server;
let origin: string;
const hits: string[] = [];

beforeAll(async () => {
	server = createServer((request, response) => {
		hits.push(request.url ?? "");
		response.writeHead(204).end();
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	origin = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

function hostileBlocks(name: string, sectionName: string): string {
	const text = readFileSync(
		join(import.meta.dirname, `../../plugin-${name}/test/fixtures/diagrams.md`),
		"utf8",
	);
	return section(text, sectionName).replaceAll(fixtureHost, origin);
}

describe("hostile diagrams on a server host", () => {
	it("counts a request, so a quiet run means none was made", async () => {
		await fetch(`http://${origin}/hit?label=control`);
		expect(hits).toEqual(["/hit?label=control"]);
		hits.length = 0;
	});

	it.each([
		["graphviz", "hostile"],
		["d2", "hostile"],
		["echarts", "hostile"],
		["echarts", "refused"],
		["mermaid", "hostile"],
	])("%s %s blocks make no request", async (name, sectionName) => {
		const children = hostileBlocks(name, sectionName);
		expect(children).toContain("```");
		await toHast({ children, plugins, host: createServerHost() });
		await new Promise((resolve) => setTimeout(resolve, settleMs));
		expect(hits).toEqual([]);
	});
});
