// The size baseline of @playmd/core + @playmd/react (FR-015, docs/reference/bundle-baseline.md).
// Bundles bundle-entry.js, which imports only `Markdown`, from the built dist/ of both packages,
// with React external (a peer the consumer already ships), minified; prints raw and gzip bytes.
// Run `pnpm build` first.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build, version as viteVersion } from "vite";
import { bundleEntry, entryNames, packageAliases } from "./bundle-entries.mjs";

const entry = fileURLToPath(new URL("./bundle-entry.js", import.meta.url));
const reactDist = fileURLToPath(new URL("../dist/index.js", import.meta.url));
const coreDist = fileURLToPath(new URL("../../core/dist/index.js", import.meta.url));

for (const dist of [reactDist, coreDist]) {
	if (!existsSync(dist)) {
		throw new Error(`Missing ${dist}. Run \`pnpm build\` at the repo root first.`);
	}
}

const result = await build({
	configFile: false,
	logLevel: "silent",
	build: {
		write: false,
		minify: true,
		lib: { entry, formats: ["es"], fileName: "bundle" },
		rolldownOptions: { external: ["react", "react-dom", "react/jsx-runtime"] },
	},
});

const outputs = Array.isArray(result) ? result : [result];
const chunks = outputs.flatMap((output) => ("output" in output ? output.output : []));
const code = chunks
	.filter((chunk) => chunk.type === "chunk")
	.map((chunk) => chunk.code)
	.join("");

const raw = Buffer.byteLength(code);
const gzip = gzipSync(code, { level: 9 }).byteLength;
console.log(`vite ${viteVersion}, node ${process.version}`);
console.log(`core + react (Markdown only), React external, minified: ${raw} bytes`);
console.log(`same, gzip -9: ${gzip} bytes`);

// Spec 003 (research R12): one entry per page shape, each with its plugins, from dist/.
const aliases = packageAliases("dist");
for (const dist of Object.values(aliases)) {
	if (!existsSync(dist)) {
		throw new Error(`Missing ${dist}. Run \`pnpm build\` at the repo root first.`);
	}
}
for (const name of entryNames) {
	const { initial, total } = await bundleEntry(name, aliases);
	console.log(
		`${name}: initial ${initial.raw} bytes (gzip -9: ${initial.gzip}); ` +
			`with lazy chunks ${total.raw} bytes (gzip -9: ${total.gzip})`,
	);
}
