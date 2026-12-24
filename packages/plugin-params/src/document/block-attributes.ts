// The attributes of a block that holds formulas: `bind` and `compare`, and no other (FR-022,
// FR-024). One place, so `metric`, `table` and every drawn kind have the same rule.
import type { BlockInput } from "@playmd/core";

type Attributes = BlockInput["attributes"];

/** Why the attributes of a block are wrong, or undefined. `allowed` names the ones it takes. */
export function attributeProblem(
	kind: string,
	input: Pick<BlockInput, "attributes" | "malformed">,
	allowed: readonly string[],
): string | undefined {
	if (input.malformed !== undefined) return `the attribute list is malformed: ${input.malformed}`;
	const unknown = Object.keys(input.attributes).find((name) => !allowed.includes(name));
	return unknown === undefined ? undefined : `${kind} takes no attribute "${unknown}"`;
}

/** Why `attributes[name]` is not one of `values`, or undefined; an absent one is fine. */
export function valueProblem(
	attributes: Attributes,
	name: string,
	values: readonly string[],
): string | undefined {
	const value = attributes[name];
	if (value === undefined || (value !== true && values.includes(value))) return undefined;
	const wanted = values.map((entry) => `"${entry}"`).join(" or ");
	return `${name} must be ${wanted}${value === true ? "" : `, not "${value}"`}`;
}

export type BindAttributes =
	| { readonly ok: true; readonly live: boolean; readonly compare: boolean }
	| { readonly ok: false; readonly reason: string };

export function readBindAttributes(kind: string, input: BlockInput): BindAttributes {
	const { attributes } = input;
	const reason =
		attributeProblem(kind, input, ["bind", "compare"]) ??
		valueProblem(attributes, "bind", ["live", "commit"]) ??
		valueProblem(attributes, "compare", ["baseline"]);
	if (reason !== undefined) return { ok: false, reason };
	return {
		ok: true,
		live: attributes.bind !== "commit",
		compare: attributes.compare === "baseline",
	};
}
