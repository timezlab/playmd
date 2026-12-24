// The names a document gives to parameters and data blocks: one name space, one rule
// (data-model.md "Parameter"; contracts/expression-language.md `name`).
import { functions } from "../expression/functions.js";

const maxNameLength = 64;
const namePattern = /^[A-Za-z_][A-Za-z0-9_]*$/;
const reservedNames = new Set(["true", "false", "__proto__", "constructor", "prototype"]);

/** Why `name` cannot be a parameter or a data block, or undefined when it can. */
export function nameProblem(name: string): string | undefined {
	if (name.length > maxNameLength) return `a name can have at most ${maxNameLength} characters`;
	if (!namePattern.test(name)) {
		return `${JSON.stringify(name)} is not a name: use letters, digits and _, starting with a letter or _`;
	}
	if (functions.has(name)) {
		return `"${name}" is a function of the language: choose another name`;
	}
	if (reservedNames.has(name)) return `"${name}" is a reserved name: choose another name`;
	return undefined;
}
