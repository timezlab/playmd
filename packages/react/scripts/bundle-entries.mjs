// Bundles one of the entries in ./entries with vite (spec 003, research R12), for
// measure-bundle.mjs (from each package's dist/) and test/bundle.test.ts (from source).
// React is external: the consumer already ships it.
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";

const packageRoot = fileURLToPath(new URL("..", import.meta.url));

export const entryNames = [
	"markdown-only",
	"math-only",
	"code-only",
	"all",
	"dot-only",
	"d2-only",
	"echarts-only",
	"mermaid-only",
	"params-only",
	"chart-only",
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
	"plugin-params",
];

/**
 * `@playmd/<name>` to each package's `src/index.ts` or `dist/index.js`. The second entry of
 * plugin-params comes first, because Vite also matches an alias as a path prefix.
 */
export function packageAliases(from) {
	const folder = from === "source" ? "src" : "dist";
	const extension = from === "source" ? "ts" : "js";
	const entries = [
		["@playmd/plugin-params/react", `plugin-params/${folder}/react/index.${extension}`],
		...packageNames.map((name) => [`@playmd/${name}`, `${name}/${folder}/index.${extension}`]),
	];
	return Object.fromEntries(
		entries.map(([name, file]) => [name, fileURLToPath(new URL(`../../${file}`, import.meta.url))]),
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
			rolldownOptions: {
				// The names in a bundle, and so its size, depend on the folder modules are named from.
				cwd: packageRoot,
				external: ["react", "react-dom", "react/jsx-runtime"],
			},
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
