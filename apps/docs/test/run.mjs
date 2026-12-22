// `pnpm test:docs` (spec 004 T046, research R8): builds the packages and the docs app, starts
// `next start` on 127.0.0.1:18113, and checks the page as a reader gets it:
// - the HTML, with no script run: math, coloured code, columns, ink, one sealed svg per D2,
//   Graphviz and ECharts block, and Mermaid's source in its box (SC-002);
// - in Chromium: a Mermaid svg replaces the box, and no console message about hydration (SC-007);
// - the app's client chunks hold no D2, Viz or ECharts code (SC-005, second half).
// It fails closed: a run in which a step could not start is a failure, never a pass.
import { spawn, spawnSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const app = fileURLToPath(new URL("..", import.meta.url));
const root = fileURLToPath(new URL("../../..", import.meta.url));
const port = 18113;
const origin = `http://127.0.0.1:${port}`;
const startTimeoutMs = 60_000;
const mermaidTimeoutMs = 30_000;
const noBrowser = "Install Chrome or Edge, or set PLAYMD_BROWSER to a Chromium executable";
// Windows runs pnpm through its .cmd shim, which needs a shell; every argument here is fixed.
const shell = process.platform === "win32";

// A literal that only each server engine's code holds, read from the installed packages:
// D2's error text, a getter of Viz's instance, and the ECharts method the plugin calls.
const serverEngineSignatures = {
	"@d2lang/d2": "D2 instance has been disposed",
	"@viz-js/viz": "graphvizVersion",
	echarts: "renderToSVGString",
};

function run(command, args, cwd) {
	const result = spawnSync(command, args, { cwd, stdio: "inherit", shell });
	if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed in ${cwd}`);
}

/** Every file under `dir`. */
function filesUnder(dir) {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? filesUnder(path) : [path];
	});
}

async function waitForServer() {
	const deadline = Date.now() + startTimeoutMs;
	while (Date.now() < deadline) {
		const ready = await fetch(origin).then(
			(response) => response.ok,
			() => false,
		);
		if (ready) return;
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	throw new Error(`next start did not answer on ${origin} within ${startTimeoutMs} ms`);
}

async function launch() {
	const attempts = [{ channel: "chrome" }, { channel: "msedge" }];
	if (process.env.PLAYMD_BROWSER) attempts.push({ executablePath: process.env.PLAYMD_BROWSER });
	for (const attempt of attempts) {
		try {
			return await chromium.launch({ ...attempt, headless: true });
		} catch {
			// Not installed: try the next one; none at all is reported by the caller.
		}
	}
	return undefined;
}

/** What one picture wrapper of `kind` holds first, for each block of that kind. */
function blocksOf(html, kind) {
	return html.split(`<div class="playmd-block" data-kind="${kind}">`).slice(1);
}

function checkHtml(html) {
	const failures = [];
	const expect = (condition, message) => {
		if (!condition) failures.push(`HTML: ${message}`);
	};
	expect(html.includes('class="katex"'), "no typeset math (.katex)");
	expect(/data-kind="code"><pre[^>]*>[\s\S]*?style="color:#/.test(html), "no coloured code");
	expect(html.includes('class="playmd-columns"'), "no columns");
	expect(/<span class="green" style="[^"]*color:/.test(html), "no ink colour");
	expect(/<mark style="[^"]*background/.test(html), "no ink highlight");
	for (const kind of ["d2", "dot", "echarts"]) {
		const found = blocksOf(html, kind);
		expect(found.length === 1, `${found.length} ${kind} blocks, expected 1`);
		expect(
			found.every((block) => block.startsWith("<svg")),
			`the ${kind} block is not an svg`,
		);
	}
	const mermaid = blocksOf(html, "mermaid");
	expect(
		mermaid.length === 1 &&
			/^<pre class="playmd-fallback"><code>flowchart LR/.test(mermaid[0] ?? ""),
		"Mermaid's source is not in its box",
	);
	return failures;
}

async function checkBrowser(browser) {
	const failures = [];
	const page = await browser.newPage();
	const messages = [];
	page.on("console", (message) => messages.push(message.text()));
	page.on("pageerror", (error) => messages.push(String(error)));
	await page.goto(origin);
	const drawn = await page
		.waitForSelector('[data-kind="mermaid"] svg', { timeout: mermaidTimeoutMs })
		.then(
			() => true,
			() => false,
		);
	if (!drawn) failures.push(`browser: no Mermaid svg within ${mermaidTimeoutMs} ms`);
	const boxes = await page.locator('[data-kind="mermaid"] .playmd-fallback').count();
	if (drawn && boxes > 0) failures.push("browser: Mermaid's box is still shown beside its svg");
	const hydration = messages.filter((message) => /hydrat/i.test(message));
	if (hydration.length > 0)
		failures.push(`browser: hydration messages ${JSON.stringify(hydration)}`);
	await page.close();
	return failures;
}

function checkClientChunks() {
	const chunks = filesUnder(join(app, ".next/static")).filter((path) => path.endsWith(".js"));
	if (chunks.length === 0) return ["chunks: no client chunk found under .next/static"];
	const failures = [];
	for (const path of chunks) {
		const text = readFileSync(path, "utf8");
		for (const [engine, signature] of Object.entries(serverEngineSignatures)) {
			if (text.includes(signature)) failures.push(`chunks: ${engine} code in ${path}`);
		}
	}
	console.log(`client chunks: ${chunks.length} files scanned`);
	return failures;
}

let failures = ["the run did not finish"];
let server;
let browser;
try {
	run("pnpm", ["build"], root);
	run("pnpm", ["build:app"], app);
	server = spawn("pnpm", ["start:app", "--hostname", "127.0.0.1", "--port", String(port)], {
		cwd: app,
		stdio: "inherit",
		shell,
	});
	await waitForServer();
	const html = await (await fetch(origin)).text();
	failures = [...checkHtml(html), ...checkClientChunks()];
	browser = await launch();
	if (!browser) failures.push(noBrowser);
	else failures.push(...(await checkBrowser(browser)));
} catch (error) {
	failures.push(String(error));
} finally {
	await browser?.close();
	// The shell on Windows starts next as a child: end the whole tree.
	if (server?.pid !== undefined) {
		if (shell) spawnSync("taskkill", ["/pid", String(server.pid), "/t", "/f"], { stdio: "ignore" });
		else server.kill();
	}
}
for (const failure of failures) console.error(`FAIL ${failure}`);
console.log(
	failures.length > 0 ? `${failures.length} check(s) failed` : "docs page: all checks passed",
);
process.exit(failures.length > 0 ? 1 : 0);
