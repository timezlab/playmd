// Bundles one of the entries in ./entries with vite (spec 003, research R12), for
// measure-bundle.mjs (from each package's dist/) and test/bundle.test.ts (from source).
// React is external: the consumer already ships it.
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";

export const entryNames = [
	"markdown-only",
	"math-only",
	"code-only",
	"all",
	"dot-only",
	"d2-only",
	"echarts-only",
	"mermaid-only",
];

const packageNames = [
	"core",
	"react",
	"plugin-math",
	"plugin-code",
	"plugin-columns",
	"plugin-ink",
	"plugin-graphviz",
	"plugin-d2",
	"plugin-echarts",
	"plugin-mermaid",
];

/** `@playmd/<name>` to each package's `src/index.ts` or `dist/index.js`. */
export function packageAliases(from) {
	const file = from === "source" ? "src/index.ts" : "dist/index.js";
	return Object.fromEntries(
		packageNames.map((name) => [
			`@playmd/${name}`,
			fileURLToPath(new URL(`../../${name}/${file}`, import.meta.url)),
		]),
	);
}

function sizes(code) {
	return { raw: Buffer.byteLength(code), gzip: gzipSync(code, { level: 9 }).byteLength };
}

/**
 * The initial chunk is the entry chunk and every chunk it imports statically: what a page
 * loads before any dynamic import runs.
 */
export async function bundleEntry(name, alias) {
	const entry = fileURLToPath(new URL(`./entries/${name}.js`, import.meta.url));
	const result = await build({
		configFile: false,
		logLevel: "silent",
		resolve: { alias },
		build: {
			write: false,
			minify: true,
			lib: { entry, formats: ["es"], fileName: name },
			rolldownOptions: { external: ["react", "react-dom", "react/jsx-runtime"] },
		},
	});
	const outputs = Array.isArray(result) ? result : [result];
	const chunks = outputs
		.flatMap((output) => ("output" in output ? output.output : []))
		.filter((chunk) => chunk.type === "chunk");
	const byFile = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
	const initial = new Set();
	const visit = (chunk) => {
		if (!chunk || initial.has(chunk)) return;
		initial.add(chunk);
		for (const file of chunk.imports) visit(byFile.get(file));
	};
	visit(chunks.find((chunk) => chunk.isEntry));
	const initialChunks = [...initial];
	return {
		moduleIds: chunks.flatMap((chunk) => chunk.moduleIds),
		initialModuleIds: initialChunks.flatMap((chunk) => chunk.moduleIds),
		initial: sizes(initialChunks.map((chunk) => chunk.code).join("")),
		total: sizes(chunks.map((chunk) => chunk.code).join("")),
	};
}
