import type { Root, RootContent } from "hast";
import { visit } from "unist-util-visit";
import type { VFile } from "vfile";
import { createFile } from "./create-file.js";
import { createProcessor } from "./create-processor.js";
import { filterTree } from "./filter-tree.js";
import { isSyntaxOn, resolvePlugins } from "./plugins.js";
import { bindDocument } from "./resolve/bind-document.js";
import { drawBlocks, resolveBlocks } from "./resolve/resolve-blocks.js";
import { scanLines } from "./split/line-scanner.js";
import { MAX_CONTAINER_DEPTH } from "./split/split-blocks.js";
import { isContainerOpenerLine } from "./syntax/directive-container.js";
import type { CoreOptions } from "./types.js";

/**
 * Markdown to a filtered hast tree, with synchronous plugins only. Matched blocks are resolved
 * and bound (stages 4 and 4b) but not drawn: a `host` is ignored here.
 */
export function toHastSync(options: Readonly<CoreOptions>): Root {
	const file = createFile(options);
	const parts = deepContainerParts(file, options);
	let tree: Root;
	if (!parts) {
		const processor = createProcessor(options);
		tree = processor.runSync(processor.parse(file), file);
	} else {
		const trees = parts.map((part) => {
			const processor = createProcessor(part.options);
			return processor.runSync(processor.parse(part.file), part.file);
		});
		tree = joinTrees(parts, trees);
	}
	return filterTree(resolveTree(tree, options), options);
}

/**
 * Markdown to a filtered hast tree; plugins may be async. With a `host`, every ready block is
 * drawn and sealed (stages 5 and 6), so the tree holds the posters.
 */
export async function toHast(options: Readonly<CoreOptions>): Promise<Root> {
	const file = createFile(options);
	const parts = deepContainerParts(file, options);
	let tree: Root;
	if (!parts) {
		const processor = createProcessor(options);
		tree = await processor.run(processor.parse(file), file);
	} else {
		const trees = await Promise.all(
			parts.map((part) => {
				const processor = createProcessor(part.options);
				return processor.run(processor.parse(part.file), part.file);
			}),
		);
		tree = joinTrees(parts, trees);
	}
	resolveTree(tree, options);
	if (options.host) await drawBlocks(tree, resolvePlugins(options), options.host, options);
	return filterTree(tree, options);
}

interface Part {
	readonly file: VFile;
	readonly options: Readonly<CoreOptions>;
	/** Where the part starts in the normalized text. Parts start at a line start. */
	readonly offset: number;
	readonly line: number;
}

/**
 * A container nested deeper than `MAX_CONTAINER_DEPTH` is cut out and parsed with the syntax
 * off, so its `:::` lines show as text (FR-016, research R6). The text around it is parsed with
 * the syntax on. Returns `undefined` when nothing is cut, which is the usual case: one parse of
 * the whole text.
 */
function deepContainerParts(
	file: VFile,
	options: Readonly<CoreOptions>,
): readonly Part[] | undefined {
	if (!isSyntaxOn(options)) return undefined;
	const text = String(file.value);
	const { regions } = scanLines(text, {
		isContainerOpener: isContainerOpenerLine,
		maxDepth: MAX_CONTAINER_DEPTH,
	});
	if (!regions.some((region) => region.tooDeep)) return undefined;

	const withoutSyntax: Readonly<CoreOptions> = {
		...options,
		plugins: options.plugins?.map((plugin) => ({ ...plugin, syntax: false })),
	};
	const parts: Part[] = [];
	let start = 0;
	const push = (end: number, partOptions: Readonly<CoreOptions>) => {
		if (end <= start) return;
		const before = text.slice(0, start);
		parts.push({
			file: createFile({ ...partOptions, children: text.slice(start, end) }),
			options: partOptions,
			offset: start,
			line: before.split("\n").length,
		});
		start = end;
	};
	for (const region of regions) {
		if (!region.tooDeep) continue;
		push(region.start, options);
		push(region.end, withoutSyntax);
	}
	push(text.length, options);
	return parts;
}

/** One root from the parts' roots, with positions moved to where each part sits in the text. */
function joinTrees(parts: readonly Part[], trees: readonly Root[]): Root {
	const children: RootContent[] = [];
	trees.forEach((tree, index) => {
		const part = parts[index];
		if (!part) return;
		visit(tree, (node) => {
			if (node.type === "root" || !node.position) return;
			for (const point of [node.position.start, node.position.end]) {
				point.line += part.line - 1;
				if (point.offset !== undefined) point.offset += part.offset;
			}
		});
		if (children.length > 0 && tree.children.length > 0) {
			children.push({ type: "text", value: "\n" });
		}
		children.push(...tree.children);
	});
	return { type: "root", children };
}

/**
 * Stages 4 and 4b on a tree a caller made with `createProcessor` (as `MarkdownHooks` does):
 * resolve every matched block and bind the document, as `toHast` and `toHastSync` do before
 * filtering. A second call on one tree changes nothing.
 */
export function resolveTree(tree: Root, options: Readonly<CoreOptions>): Root {
	const resolved = resolvePlugins(options);
	return bindDocument(resolveBlocks(tree, resolved, options), resolved, options);
}
