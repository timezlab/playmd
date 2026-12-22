// Vite's `?raw` import: the file's text, which Vite always gives as the default export.
declare module "*.svg?raw" {
	const text: string;
	// biome-ignore lint/style/noDefaultExport: Vite defines `?raw` modules with a default export.
	export default text;
}

declare module "*.md?raw" {
	const text: string;
	// biome-ignore lint/style/noDefaultExport: Vite defines `?raw` modules with a default export.
	export default text;
}
