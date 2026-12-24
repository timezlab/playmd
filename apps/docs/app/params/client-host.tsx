"use client";
// Charts are drawn on the server for the defaults, and in the browser once a value changes, so the
// browser needs the plugin too. ECharts itself loads with the first redraw.
import { echartsPlugin } from "@playmd/plugin-echarts";
import { PlaymdHostProvider } from "@playmd/react";
import type { ReactNode } from "react";

const browserPlugins = [echartsPlugin()];

export function ClientHost({ children }: { readonly children: ReactNode }) {
	return <PlaymdHostProvider plugins={browserPlugins}>{children}</PlaymdHostProvider>;
}
