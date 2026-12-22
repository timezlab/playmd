import type { NextConfig } from "next";

const config: NextConfig = {
	// Node loads these engines as they ship, so D2's worker file and the wasm files stay beside
	// their modules (specs/004-diagram-plugins/research.md R8).
	serverExternalPackages: ["@d2lang/d2", "@viz-js/viz", "echarts"],
	// `pnpm typecheck` checks this app with the workspace's TypeScript; Next's own check is off
	// so the build does not depend on its TypeScript API.
	typescript: { ignoreBuildErrors: true },
};

export default config;
