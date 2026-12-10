import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests run against the source of each package, not its dist/, so a test never sees a stale
// build and `pnpm verify` needs no build first.
const sourceEntry = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
	resolve: {
		alias: {
			"@playmd/core": sourceEntry("./packages/core/src/index.ts"),
			"@playmd/react": sourceEntry("./packages/react/src/index.ts"),
			"@playmd/plugin-math": sourceEntry("./packages/plugin-math/src/index.ts"),
			"@playmd/plugin-code": sourceEntry("./packages/plugin-code/src/index.ts"),
			"@playmd/plugin-columns": sourceEntry("./packages/plugin-columns/src/index.ts"),
			"@playmd/plugin-ink": sourceEntry("./packages/plugin-ink/src/index.ts"),
		},
	},
	test: {
		include: ["packages/*/{src,test}/**/*.test.{ts,tsx}"],
	},
});
