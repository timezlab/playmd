import type { Plugin } from "@playmd/core";
import type { Element, ElementContent } from "hast";
import * as z from "zod/mini";

/** The consumer's limits (data-model.md ColumnsOptions). */
export interface ColumnsPluginOptions {
	/** Columns past it wrap to a new row. Default 4. */
	readonly maxColumns?: number | undefined;
	/** The narrowest column, in percent; a `width` below it is raised to it. Default 20. */
	readonly minColumnWidth?: number | undefined;
}

const optionsSchema = z.object({
	maxColumns: z.optional(z.int().check(z.gte(1))),
	minColumnWidth: z.optional(z.number().check(z.gt(0), z.lte(100))),
});

// data-model.md's pattern, narrowed so that no width above 100% passes ("100.5%").
const widthSchema = z.string().check(z.regex(/^(?:100(?:\.0+)?|[1-9][0-9]?(?:\.[0-9]+)?)%$/));

/** A width in percent from a column's `width` attribute, or undefined when it is not one. */
function widthOf(value: string | true | undefined): number | undefined {
	const parsed = widthSchema.safeParse(value);
	return parsed.success ? Number.parseFloat(parsed.data) : undefined;
}

/**
 * The `columns` container (FR-020): a wrapping flex row of its `column` children. A column with
 * a valid `width` keeps it; any other column shares the row and is at least
 * `1 / maxColumns` of it wide, so columns past the limit wrap (research R10). A `column`
 * outside `columns` is left as S2's plain `div`.
 */
export function columnsPlugin(options: ColumnsPluginOptions = {}): Plugin {
	const checked = optionsSchema.safeParse(options);
	if (!checked.success) {
		throw new Error(`columnsPlugin: invalid options: ${z.prettifyError(checked.error)}`);
	}
	const maxColumns = checked.data.maxColumns ?? 4;
	const minColumnWidth = checked.data.minColumnWidth ?? 20;
	// Rounded down, so that maxColumns columns always fit in one row.
	const shareOfRow = Math.floor((100 / maxColumns) * 1000) / 1000;

	function layoutColumn(child: ElementContent): ElementContent {
		if (child.type !== "element" || child.data?.playmd?.kind !== "column") return child;
		const width = widthOf(child.data.playmd.attributes.width);
		const style =
			width === undefined
				? `flex: 1 1 0; min-width: ${shareOfRow}%`
				: `flex: 0 0 ${Math.max(width, minColumnWidth)}%`;
		return {
			type: "element",
			tagName: "div",
			properties: { className: ["playmd-column"], style },
			children: child.children,
		};
	}

	return {
		name: "columns",
		syntax: true,
		blockKinds: [
			{
				name: "columns",
				match: { container: ["columns"] },
				parse: () => ({ ok: true, spec: undefined }),
				layout: (_spec, children): Element => ({
					type: "element",
					tagName: "div",
					properties: { className: ["playmd-columns"], style: "display: flex; flex-wrap: wrap" },
					children: children.map(layoutColumn),
				}),
			},
		],
	};
}
