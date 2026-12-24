import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests run against the source of each package, not its dist/, so a test never sees a stale
// build and `pnpm verify` needs no build first.
const sourceEntry = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// `server-only` throws unless the "react-server" condition is set, which a Next.js server build
// sets and vitest does not; the tests take the empty module that condition picks.
const fromNext = createRequire(new URL("./packages/next/package.json", import.meta.url));
const serverOnlyEmpty = join(dirname(fromNext.resolve("server-only")), "empty.js");

export default defineConfig({
	resolve: {
		alias: {
			"@playmd/core": sourceEntry("./packages/core/src/index.ts"),
			"@playmd/react": sourceEntry("./packages/react/src/index.ts"),
			"@playmd/plugin-math": sourceEntry("./packages/plugin-math/src/index.ts"),
			"@playmd/plugin-code": sourceEntry("./packages/plugin-code/src/index.ts"),
			"@playmd/plugin-columns": sourceEntry("./packages/plugin-columns/src/index.ts"),
			"@playmd/plugin-ink": sourceEntry("./packages/plugin-ink/src/index.ts"),
			"@playmd/plugin-graphviz": sourceEntry("./packages/plugin-graphviz/src/index.ts"),
			"@playmd/plugin-d2": sourceEntry("./packages/plugin-d2/src/index.ts"),
			"@playmd/plugin-echarts": sourceEntry("./packages/plugin-echarts/src/index.ts"),
			"@playmd/plugin-mermaid": sourceEntry("./packages/plugin-mermaid/src/index.ts"),
			// Before "@playmd/plugin-params": an alias also matches as a path prefix.
			"@playmd/plugin-params/react": sourceEntry("./packages/plugin-params/src/react/index.ts"),
			"@playmd/plugin-params": sourceEntry("./packages/plugin-params/src/index.ts"),
			"@playmd/next": sourceEntry("./packages/next/src/index.ts"),
			"server-only": serverOnlyEmpty,
		},
	},
	test: {
		include: ["packages/*/{src,test}/**/*.test.{ts,tsx}"],
		// Several suites (every streaming prefix, the splitter fuzz, the gate probes that run tsc)
		// take 4 to 6 s alone and more while the bundle tests build in parallel. No test uses the
		// timeout to measure speed; render cost is measured by scripts/measure-render.mjs.
		testTimeout: 30_000,
	},
});
