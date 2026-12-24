// `pnpm test:browser` (spec 003 T033, research R10; spec 004 T042): builds the test page, serves it with a
// hit counter on 127.0.0.1:18112, and runs the hostile suite in a real Chromium. It fails closed:
// a run in which the suite could not start is a failure, never a pass.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { build } from "vite";
import { benignChecks, payloads } from "../../core/test/fixtures/sanitize-svg/payloads.mjs";
import { runDiagramSuite } from "./diagrams.spec.mjs";
import { runHostileSuite } from "./hostile.spec.mjs";
import { runParamsSuite } from "./params.spec.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const outDir = join(here, "dist");
const source = (path) => fileURLToPath(new URL(path, import.meta.url));
const port = 18112;
const origin = `http://127.0.0.1:${port}`;
const noBrowser = "Install Chrome or Edge, or set PLAYMD_BROWSER to a Chromium executable";

await build({
	configFile: false,
	// "error": the build warns that "use client" is not kept, which is expected for a test page.
	logLevel: "error",
	root: join(here, "page"),
	base: "./",
	resolve: {
		alias: {
			"@playmd/core": source("../../core/src/index.ts"),
			"@playmd/plugin-d2": source("../../plugin-d2/src/index.ts"),
			"@playmd/plugin-echarts": source("../../plugin-echarts/src/index.ts"),
			"@playmd/plugin-graphviz": source("../../plugin-graphviz/src/index.ts"),
			"@playmd/plugin-mermaid": source("../../plugin-mermaid/src/index.ts"),
			// Before "@playmd/plugin-params": Vite also matches an alias as a path prefix.
			"@playmd/plugin-params/react": source("../../plugin-params/src/react/index.ts"),
			"@playmd/plugin-params": source("../../plugin-params/src/index.ts"),
			"@playmd/react": source("../src/index.ts"),
		},
	},
	build: { outDir, emptyOutDir: true, minify: false },
});

/** Labels the payloads sent to /hit, in the order they arrived. */
const hits = [];
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = createServer(async (request, response) => {
	const url = new URL(request.url ?? "/", origin);
	if (url.pathname === "/hit") {
		hits.push(decodeURIComponent(url.search.slice(1)));
		response.writeHead(204).end();
		return;
	}
	if (url.pathname === "/raw.html") {
		// The control: the payload written into the page's HTML, the raw sink a page that trusted
		// the engine would be. Only this test server ever serves it.
		const list = url.searchParams.get("set") === "benign" ? benignChecks : payloads;
		const payload = list[Number(url.searchParams.get("i"))]?.[1] ?? "";
		const page = await readFile(join(outDir, "index.html"), "utf8");
		response.writeHead(200, { "content-type": "text/html" });
		response.end(page.replace('<div id="stage"></div>', `<div id="stage">${payload}</div>`));
		return;
	}
	// Serve the built page only; any other path (an `<img src=x>` of a payload) is a 404.
	const path = normalize(join(outDir, url.pathname === "/" ? "index.html" : url.pathname));
	if (!path.startsWith(outDir)) {
		response.writeHead(404).end();
		return;
	}
	try {
		const body = await readFile(path);
		response.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" });
		response.end(body);
	} catch {
		response.writeHead(404).end();
	}
});
await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));

async function launch() {
	const attempts = [{ channel: "chrome" }, { channel: "msedge" }];
	if (process.env.PLAYMD_BROWSER) attempts.push({ executablePath: process.env.PLAYMD_BROWSER });
	for (const attempt of attempts) {
		try {
			return await chromium.launch({ ...attempt, headless: true });
		} catch {
			// Not installed: try the next one; none at all is reported below.
		}
	}
	return undefined;
}

let failed = true;
const browser = await launch();
try {
	if (!browser) {
		console.error(noBrowser);
	} else {
		console.log(`browser: ${browser.version()}`);
		const suites = { hostile: runHostileSuite, params: runParamsSuite, diagrams: runDiagramSuite };
		// PLAYMD_SUITE=params runs one part, while working on it; `pnpm verify` runs them all.
		const timingsOnly = process.env.PLAYMD_MEASURE_MERMAID === "only";
		const only = timingsOnly ? "diagrams" : process.env.PLAYMD_SUITE;
		if (only) console.log(`only the ${only} suite`);
		const failures = [];
		for (const name of only ? [only] : Object.keys(suites)) {
			if (!suites[name]) throw new Error(`no suite "${name}"`);
			failures.push(...(await suites[name]({ browser, origin, hits })));
		}
		for (const failure of failures) console.error(`FAIL ${failure}`);
		failed = failures.length > 0;
		console.log(failed ? `${failures.length} check(s) failed` : "browser suite: all checks passed");
	}
} finally {
	await browser?.close();
	server.close();
}
process.exit(failed ? 1 : 0);
