import "katex/dist/katex.min.css";
import type { ReactNode } from "react";

export const metadata = { title: "playmd: every visual block" };

// biome-ignore lint/style/noDefaultExport: Next.js reads the root layout from the default export.
export default function RootLayout({ children }: { readonly children: ReactNode }) {
	return (
		<html lang="en">
			<body>{children}</body>
		</html>
	);
}
