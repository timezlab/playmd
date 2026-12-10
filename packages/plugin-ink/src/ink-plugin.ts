import { type EngineTheme, type PaletteColor, type Plugin, paletteColors } from "@playmd/core";
import type { Element, ElementContent } from "hast";

const palette: ReadonlySet<string> = new Set(paletteColors);

function isPaletteColor(name: string): name is PaletteColor {
	return palette.has(name);
}

/** The palette class names core kept on a span: at most one colour and one `bg-` colour. */
function classesOf(element: Readonly<Element>): string[] {
	const value = element.properties.className;
	if (!Array.isArray(value)) return [];
	return value
		.map(String)
		.filter((name) => isPaletteColor(name) || isPaletteColor(name.replace(/^bg-/, "")));
}

/** `color` and `background-color` from the theme only; a colour it lacks is left out. */
function styleOf(classes: readonly string[], theme: EngineTheme): string | undefined {
	const parts: string[] = [];
	for (const name of classes) {
		const background = name.startsWith("bg-");
		const color = background ? name.slice(3) : name;
		if (!isPaletteColor(color)) continue;
		const entry = theme.palette[color];
		if (!entry) continue;
		parts.push(background ? `background-color: ${entry.background}` : `color: ${entry.text}`);
	}
	return parts.length > 0 ? parts.join("; ") : undefined;
}

function styled(
	tagName: string,
	className: readonly string[],
	style: string | undefined,
	children: ElementContent[],
): Element {
	const properties: Element["properties"] = {};
	if (className.length > 0) properties.className = [...className];
	if (style !== undefined) properties.style = style;
	return { type: "element", tagName, properties, children };
}

/**
 * Palette spans (`[x]{.red}`, `[x]{.bg-green}`) and `==x==` (FR-021). Every colour comes from
 * the consumer's theme (FR-022); nothing the document writes reaches `style`, and core has
 * already dropped every class outside the palette and every other attribute. A highlight takes
 * the palette's yellow background.
 */
export function inkPlugin(): Plugin {
	return {
		name: "ink",
		syntax: true,
		blockKinds: [
			{
				name: "ink",
				match: { node: ["textDirective"] },
				parse: () => ({ ok: true, spec: undefined }),
				layout: (_spec, children, { element, theme }) => {
					const classes = classesOf(element);
					return styled("span", classes, styleOf(classes, theme), children);
				},
			},
			{
				name: "ink-highlight",
				match: { node: ["highlight"] },
				parse: () => ({ ok: true, spec: undefined }),
				layout: (_spec, children, { theme }) =>
					styled("mark", [], styleOf(["bg-yellow"], theme), children),
			},
		],
	};
}
