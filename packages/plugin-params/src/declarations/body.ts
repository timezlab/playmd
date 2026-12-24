// The bodies of `metric` and `table` as written: which fields they have, and where a formula may
// stand (data-model.md "Block bodies"). Values are checked here, formulas when they are evaluated.
import type { ParseResult } from "@playmd/core";
import * as z from "zod/mini";
import { type FormulaObject, findBodyProblem } from "../document/resolve-body.js";
import { isJsonObject, readJson } from "./json-body.js";

/** The message of a field, which differs when the field is not there at all. */
function rule(message: string) {
	return {
		error: (issue: { readonly input?: unknown }) =>
			issue.input === undefined ? "is missing" : message,
	};
}

const formula = z.strictObject({ $: z.string() });
const textRule = "must be text or a formula";
const columnsRule = "must be a list of at least one name";
const dataRule = "must be the name of a data block";
const tableShapes = 'a table needs "columns" with "rows", "columns" with "values", or "data"';
const textOrFormula = z.union([z.string(), formula], rule(textRule));

const metricSchema = z.strictObject({
	label: textOrFormula,
	value: z.union(
		[z.number(), z.string(), z.boolean(), formula],
		rule("must be a number, text, true, false or a formula"),
	),
	unit: z.optional(z.union([z.string(), formula], textRule)),
});

const cellRule = "must be a number, text, true, false, null or a formula";
const cell = z.union([z.number(), z.string(), z.boolean(), z.null(), formula], cellRule);

const rowsSchema = z.strictObject({
	columns: z.array(textOrFormula, columnsRule).check(z.minLength(1, columnsRule)),
	rows: z.array(z.array(cell, "must be a list of cells"), rule("must be a list of rows")),
});
const valuesSchema = z.strictObject({
	columns: z
		.array(
			z.strictObject({
				label: textOrFormula,
				values: z.union([z.array(cell), formula], rule("must be a list or a formula")),
			}),
			columnsRule,
		)
		.check(z.minLength(1, columnsRule)),
});
const dataSchema = z.strictObject({ data: z.string(dataRule) });

export type TextField = string | FormulaObject;
export type MetricBody = z.infer<typeof metricSchema>;
export type RowsBody = z.infer<typeof rowsSchema>;
export type ValuesBody = z.infer<typeof valuesSchema>;
export type DataBody = z.infer<typeof dataSchema>;
export type TableBody = RowsBody | ValuesBody | DataBody;

export function parseMetric(source: string): ParseResult<MetricBody> {
	return parseBody("a metric", source, () => metricSchema);
}

export function parseTable(source: string): ParseResult<TableBody> {
	return parseBody("a table", source, tableSchemaFor);
}

/** The schema of the body its author most likely meant, so an error is about that one. */
function tableSchemaFor(
	body: Readonly<Record<string, unknown>>,
): z.ZodMiniType<TableBody> | string {
	if (Object.hasOwn(body, "data")) {
		const other = Object.keys(body).find((name) => name !== "data");
		return other === undefined ? dataSchema : `a table has no field "${other}" beside "data"`;
	}
	if (Object.hasOwn(body, "rows")) return rowsSchema;
	const columns = body.columns;
	const hasNames = Array.isArray(columns) && columns.some((column) => typeof column === "string");
	return columns === undefined || hasNames ? tableShapes : valuesSchema;
}

function parseBody<Body>(
	what: string,
	source: string,
	schemaFor: (body: Readonly<Record<string, unknown>>) => z.ZodMiniType<Body> | string,
): ParseResult<Body> {
	const json = readJson(source);
	if (!json.ok) return json;
	if (!isJsonObject(json.value)) return { ok: false, reason: "the body must be a JSON object" };
	const problem = findBodyProblem(json.value);
	if (problem) return { ok: false, reason: problem };
	const schema = schemaFor(json.value);
	if (typeof schema === "string") return { ok: false, reason: schema };
	const parsed = schema.safeParse(json.value);
	if (parsed.success) return { ok: true, spec: parsed.data };
	const issue = parsed.error.issues[0];
	if (issue?.code === "unrecognized_keys") {
		return { ok: false, reason: `${what} has no field "${issue.keys[0]}"` };
	}
	return { ok: false, reason: `"${issue?.path.join(".")}" ${issue?.message}` };
}
