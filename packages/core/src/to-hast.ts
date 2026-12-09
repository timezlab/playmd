import type { Root } from "hast";
import { createFile } from "./create-file.js";
import { createProcessor } from "./create-processor.js";
import { filterTree } from "./filter-tree.js";
import type { CoreOptions } from "./types.js";

/** Markdown to a filtered hast tree, with synchronous plugins only. */
export function toHastSync(options: Readonly<CoreOptions>): Root {
	const processor = createProcessor(options);
	const file = createFile(options);
	return filterTree(processor.runSync(processor.parse(file), file), options);
}

/** Markdown to a filtered hast tree; plugins may be async. */
export async function toHast(options: Readonly<CoreOptions>): Promise<Root> {
	const processor = createProcessor(options);
	const file = createFile(options);
	const tree = await processor.run(processor.parse(file), file);
	return filterTree(tree, options);
}
