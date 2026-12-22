// Types of bundle-entries.mjs, for test/bundle.test.ts.
export interface BundleSizes {
	readonly raw: number;
	readonly gzip: number;
}

export interface BundleResult {
	/** Every module of every chunk, lazy ones included. */
	readonly moduleIds: readonly string[];
	readonly initialModuleIds: readonly string[];
	readonly initial: BundleSizes;
	readonly total: BundleSizes;
}

export declare const entryNames: readonly string[];
export declare function packageAliases(from: "source" | "dist"): Record<string, string>;
export declare function bundleEntry(
	name: string,
	alias: Record<string, string>,
): Promise<BundleResult>;
