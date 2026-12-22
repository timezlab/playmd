import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Markdown } from "@playmd/next";
import { codePlugin } from "@playmd/plugin-code";
import { columnsPlugin } from "@playmd/plugin-columns";
import { d2Plugin } from "@playmd/plugin-d2";
import { echartsPlugin } from "@playmd/plugin-echarts";
import { graphvizPlugin } from "@playmd/plugin-graphviz";
import { inkPlugin } from "@playmd/plugin-ink";
import { mathPlugin } from "@playmd/plugin-math";
import { mermaidPlugin } from "@playmd/plugin-mermaid";
import { ClientHost } from "./client-host";

const plugins = [
	mathPlugin(),
	codePlugin(),
	columnsPlugin(),
	inkPlugin(),
	d2Plugin(),
	graphvizPlugin(),
	echartsPlugin(),
	mermaidPlugin(),
];

// biome-ignore lint/style/noDefaultExport: Next.js reads a page from the default export.
export default async function Page() {
	const text = await readFile(join(process.cwd(), "content/every-block.md"), "utf8");
	return (
		<main>
			<ClientHost>
				<Markdown plugins={plugins}>{text}</Markdown>
			</ClientHost>
		</main>
	);
}
