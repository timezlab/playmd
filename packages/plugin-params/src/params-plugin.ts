// The kinds and the binder, without React (contracts/public-api.md, "@playmd/plugin-params").
import type { BlockKind, ParseResult, Plugin } from "@playmd/core";
import { parseMetric, parseTable } from "./declarations/body.js";
import { type DataSet, parseDataSet } from "./declarations/data-set.js";
import { type Parameter, parseParameters } from "./declarations/parameter.js";
import { bindBlocks } from "./document/bind-blocks.js";
import { attributeProblem } from "./document/block-attributes.js";
import { bindingFromMarkdown, bindingSyntax } from "./syntax/binding-syntax.js";

const paramsKind: BlockKind<readonly Parameter[]> = {
	name: "params",
	match: { fence: ["params"] },
	bound: true,
	limits: { maxSourceLength: 20_000 },
	parse(input): ParseResult<readonly Parameter[]> {
		const reason = attributeProblem("params", input, []);
		if (reason !== undefined) return { ok: false, reason };
		const parsed = parseParameters(input.source);
		return parsed.ok ? { ok: true, spec: parsed.parameters } : parsed;
	},
};

const metricKind: BlockKind = {
	name: "metric",
	match: { fence: ["metric"] },
	bound: true,
	limits: { maxSourceLength: 5_000 },
	parse: (input) => parseMetric(input.source),
};

const tableKind: BlockKind = {
	name: "table",
	match: { fence: ["table"] },
	bound: true,
	limits: { maxSourceLength: 100_000 },
	parse: (input) => parseTable(input.source),
};

/** Shows nothing unless it is wrong; formulas and tables read it by its name. */
const dataKind: BlockKind<DataSet> = {
	name: "data",
	match: { fence: ["data"] },
	bound: true,
	limits: { maxSourceLength: 100_000 },
	parse: parseDataSet,
};

const braces = 2;

const bindingKind: BlockKind<string> = {
	name: "binding",
	match: { node: ["playmdBinding"] },
	bound: true,
	parse: (input) => ({ ok: true, spec: input.source.slice(braces, -braces) }),
};

/** The plugin with controls that show the defaults and do nothing: for a page without scripts. */
export function staticParamsPlugin(): Plugin {
	return {
		name: "params",
		blockKinds: [paramsKind, dataKind, metricKind, tableKind, bindingKind],
		binder: { bind: bindBlocks },
		markdown: {
			micromarkExtensions: [bindingSyntax],
			fromMarkdownExtensions: [bindingFromMarkdown],
		},
	};
}
