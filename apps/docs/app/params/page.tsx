import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Markdown } from "@playmd/next";
import { echartsPlugin } from "@playmd/plugin-echarts";
import { ParamsUrlState, paramsPlugin } from "@playmd/plugin-params/react";
import type { ReactNode } from "react";
import { ClientHost } from "./client-host";

export const metadata = { title: "playmd: parameters" };

const plugins = [paramsPlugin(), echartsPlugin()];

/** A heading a link can point to: like react-markdown, playmd gives headings no id. */
function LinkedHeading({ children }: { readonly children?: ReactNode }) {
	const id = String(children).toLowerCase().replaceAll(" ", "-");
	return <h2 id={id}>{children}</h2>;
}

// biome-ignore lint/style/noDefaultExport: Next.js reads a page from the default export.
export default async function Page() {
	const text = await readFile(join(process.cwd(), "content/params.md"), "utf8");
	return (
		<main>
			<ClientHost>
				<ParamsUrlState>
					<Markdown components={{ h2: LinkedHeading }} plugins={plugins}>
						{text}
					</Markdown>
				</ParamsUrlState>
			</ClientHost>
		</main>
	);
}
