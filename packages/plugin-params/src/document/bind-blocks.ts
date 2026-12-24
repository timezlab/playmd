// The binder (spec 005 research R5): what a document's blocks declare and read, together.
import type { BoundContent, DocumentBinding, ReadyBlock, ResolvedBlock } from "@playmd/core";
import type { DataSet } from "../declarations/data-set.js";
import { topLevelKeys } from "../declarations/json-body.js";
import type { Parameter } from "../declarations/parameter.js";
import { controls } from "../views/controls.js";
import { readBindAttributes } from "./block-attributes.js";
import { type BoundBlock, BoundDocument, defaultValues } from "./bound-document.js";
import { findBodyProblem } from "./resolve-body.js";

/** One name a block declares; `line` is a line of its body. */
interface DeclaredName {
	readonly name: string;
	readonly line?: number | undefined;
}

const nothing: BoundContent = { state: "content", children: [] };

export function bindBlocks(blocks: readonly ResolvedBlock[]): DocumentBinding {
	const contents = new Map<ReadyBlock, BoundContent>();
	const parameters: Parameter[] = [];
	const data: DataSet[] = [];
	const bound: BoundBlock[] = [];
	const evaluated = new Map<number, ReadyBlock>();
	/** Every name with the line of the block that declared it: the first one keeps it (FR-005). */
	const lines = new Map<string, number>();
	// A wrong `params` block counts: its bindings are then errors, not text (FR-014).
	const hasParams = blocks.some((block) => block.kind === "params");

	blocks.forEach((block, id) => {
		if (block.state !== "ready") return;
		if (block.kind === "params" || block.kind === "data") {
			const names = namesDeclaredBy(block);
			const twice = names.find(({ name }) => lines.has(name));
			if (twice) {
				const reason = `"${twice.name}" is declared twice; the first is in the block on line ${lines.get(twice.name)}`;
				contents.set(block, { state: "error", reason, line: twice.line });
				return;
			}
			for (const { name } of names) lines.set(name, block.input.line);
			if (block.kind === "data") {
				data.push(block.spec as DataSet);
				contents.set(block, nothing);
				return;
			}
			const own = block.spec as readonly Parameter[];
			parameters.push(...own);
			bound.push({
				id,
				kind: "params",
				spec: own.map(({ name }) => name),
				live: true,
				compare: false,
			});
			contents.set(block, {
				state: "content",
				children: [controls(own, defaultValues(own), true)],
			});
			return;
		}
		if (block.kind === "binding") {
			if (!hasParams) contents.set(block, { state: "literal" });
			else {
				bound.push({ id, kind: "binding", spec: block.spec, live: true, compare: false });
				evaluated.set(id, block);
			}
			return;
		}
		if (block.kind !== "metric" && block.kind !== "table" && !block.bindable) return;
		const attributes = readBindAttributes(block.kind, block.input);
		const reason = attributes.ok ? findBodyProblem(block.spec) : attributes.reason;
		if (!attributes.ok || reason !== undefined) {
			contents.set(block, { state: "error", reason: String(reason) });
			return;
		}
		const { live, compare } = attributes;
		bound.push({ id, kind: block.kind, spec: block.spec, live, compare });
		evaluated.set(id, block);
	});

	const json = { parameters, data, blocks: bound };
	const document = new BoundDocument(json);
	const opening = document.open();
	for (const [id, block] of evaluated) {
		const content = document.contentOf(id, opening);
		if (content) contents.set(block, content);
	}
	return { blocks: contents, ...(parameters.length > 0 ? { document: json } : {}) };
}

function namesDeclaredBy(block: ReadyBlock): readonly DeclaredName[] {
	if (block.kind === "data") return [{ name: (block.spec as DataSet).name }];
	return topLevelKeys(block.input.source).map(({ key, line }) => ({ name: key, line }));
}
