import {
	type AtrulePlain,
	type CssNodePlain,
	type DeclarationPlain,
	fromPlainObject,
	generate,
	parse,
	type RulePlain,
	type SelectorPlain,
	toPlainObject,
} from "css-tree";
import {
	allowedCssFunctions,
	allowedCssProperties,
	allowedFontFaceProperties,
	allowedMediaFeatures,
	allowedMediaTypes,
	allowedPseudoClasses,
} from "./svg-allowlists.js";

// ADR 0009 rule 6, with css-tree: a stylesheet or a `style` attribute is parsed, every node is
// checked against an allowlist, every selector gets the scope class, and the names the SVG
// declares (keyframes, fonts) get the scope prefix (rule 5).

/** A whole `<style>` is dropped when its text holds any of these. */
const forbiddenText = /\\|<|@import|expression\(/i;

export interface CssScope {
	readonly scope: string;
	/** Keyframe and font-family names the SVG declares, renamed with the scope. */
	readonly keyframes: ReadonlySet<string>;
	readonly fonts: ReadonlySet<string>;
	/** Records what was removed (data-model.md SealedTree.dropped). */
	readonly drop: (entry: string) => void;
}

export function hasForbiddenCss(text: string): boolean {
	return forbiddenText.test(text);
}

/** Parse, or `undefined` when css-tree reports an error: a stylesheet it misreads is dropped. */
function parsePlain(text: string, context?: string): CssNodePlain | undefined {
	let failed = false;
	const ast = parse(text, {
		...(context ? { context } : {}),
		onParseError: () => {
			failed = true;
		},
	});
	return failed ? undefined : toPlainObject(ast);
}

/** The keyframe and font-family names the stylesheets declare, before any is rewritten. */
export function declaredNames(styles: readonly string[]): {
	keyframes: Set<string>;
	fonts: Set<string>;
} {
	const keyframes = new Set<string>();
	const fonts = new Set<string>();
	for (const text of styles) {
		if (hasForbiddenCss(text)) continue;
		const sheet = parsePlain(text);
		if (sheet?.type !== "StyleSheet") continue;
		for (const node of sheet.children) {
			if (node.type !== "Atrule") continue;
			const name = node.name.toLowerCase();
			if (name === "keyframes") {
				const first = node.prelude?.type === "AtrulePrelude" ? node.prelude.children[0] : undefined;
				if (first?.type === "Identifier") keyframes.add(first.name);
				if (first?.type === "String") keyframes.add(first.value);
			} else if (name === "font-face" && node.block) {
				for (const declaration of node.block.children) {
					if (declaration.type !== "Declaration") continue;
					if (declaration.property.toLowerCase() !== "font-family") continue;
					if (declaration.value.type !== "Value") continue;
					const value = declaration.value.children[0];
					if (value?.type === "Identifier") fonts.add(value.name);
					if (value?.type === "String") fonts.add(value.value);
				}
			}
		}
	}
	return { keyframes, fonts };
}

/** A `<style>` element's text, sanitized, or `undefined` when it is dropped whole. */
export function sanitizeStylesheet(text: string, css: CssScope): string | undefined {
	if (hasForbiddenCss(text)) {
		css.drop("element style (forbidden text)");
		return undefined;
	}
	const sheet = parsePlain(text);
	if (sheet?.type !== "StyleSheet") {
		css.drop("element style (unreadable CSS)");
		return undefined;
	}
	const children = sheet.children.flatMap((node) => topLevel(node, css));
	return generate(fromPlainObject({ type: "StyleSheet", children }));
}

/** A `style` attribute's value, sanitized, or `undefined` when nothing of it is kept. */
export function sanitizeStyleAttribute(
	text: string,
	css: CssScope,
	tagName: string,
): string | undefined {
	const where = `on ${tagName}`;
	if (hasForbiddenCss(text)) {
		css.drop(`attribute style ${where} (forbidden text)`);
		return undefined;
	}
	const list = parsePlain(text, "declarationList");
	if (list?.type !== "DeclarationList") {
		css.drop(`attribute style ${where} (unreadable CSS)`);
		return undefined;
	}
	const kept = list.children.flatMap((node) =>
		node.type === "Declaration"
			? declaration(node, css, "rule", (property) => `style declaration ${property} ${where}`)
			: [],
	);
	if (kept.length === 0) return undefined;
	return generate(fromPlainObject({ type: "DeclarationList", children: kept }));
}

function topLevel(node: CssNodePlain, css: CssScope): CssNodePlain[] {
	if (node.type === "Rule") return rule(node, css);
	if (node.type === "Atrule") return atrule(node, css);
	return [];
}

function rule(node: RulePlain, css: CssScope): RulePlain[] {
	if (node.prelude.type !== "SelectorList") {
		css.drop("css rule (unreadable selector)");
		return [];
	}
	const selectors = node.prelude.children.flatMap((selector) =>
		selector.type === "Selector" ? scopedSelector(selector, css) : [],
	);
	const declarations = ruleDeclarations(node, css, "rule");
	if (selectors.length === 0 || declarations.length === 0) return [];
	return [
		{
			type: "Rule",
			prelude: { type: "SelectorList", children: selectors },
			block: { type: "Block", children: declarations },
		},
	];
}

/** The selector with the scope class in front, or none when it uses something not allowed. */
function scopedSelector(selector: SelectorPlain, css: CssScope): SelectorPlain[] {
	const children: CssNodePlain[] = [];
	for (const part of selector.children) {
		if (part.type === "TypeSelector" || part.type === "ClassSelector") {
			children.push(part);
		} else if (part.type === "IdSelector") {
			children.push({ type: "IdSelector", name: `${css.scope}-${part.name}` });
		} else if (part.type === "Combinator") {
			children.push(part);
		} else if (
			part.type === "PseudoClassSelector" &&
			part.children === null &&
			allowedPseudoClasses.has(part.name.toLowerCase())
		) {
			children.push(part);
		} else {
			css.drop(`css selector ${generate(fromPlainObject(selector))}`);
			return [];
		}
	}
	return [
		{
			type: "Selector",
			children: [
				{ type: "ClassSelector", name: css.scope },
				{ type: "Combinator", name: " " },
				...children,
			],
		},
	];
}

function atrule(node: AtrulePlain, css: CssScope): CssNodePlain[] {
	const name = node.name.toLowerCase();
	if (name === "media" && node.block && mediaAllowed(node)) {
		const children = node.block.children.flatMap((child) =>
			child.type === "Rule" ? rule(child, css) : [],
		);
		if (children.length === 0) return [];
		return [{ ...node, block: { type: "Block", children } }];
	}
	if (name === "keyframes" && node.block && node.prelude?.type === "AtrulePrelude") {
		return keyframes(node, css);
	}
	if (name === "font-face" && node.block) return fontFace(node, css);
	css.drop(`css at-rule @${name}`);
	return [];
}

/** Only `prefers-color-scheme` and `prefers-reduced-motion`, on `screen` or `all`. */
function mediaAllowed(node: AtrulePlain): boolean {
	if (node.prelude?.type !== "AtrulePrelude") return false;
	const [list] = node.prelude.children;
	if (list?.type !== "MediaQueryList" || node.prelude.children.length !== 1) return false;
	return list.children.every((query) => {
		if (query.type !== "MediaQuery" || query.modifier !== null) return false;
		if (query.mediaType !== null && !allowedMediaTypes.has(query.mediaType.toLowerCase())) {
			return false;
		}
		if (query.condition === null) return query.mediaType !== null;
		return query.condition.children.every(
			(part) =>
				(part.type === "Feature" &&
					allowedMediaFeatures.has(part.name.toLowerCase()) &&
					part.value?.type === "Identifier") ||
				(part.type === "Identifier" && part.name.toLowerCase() === "and"),
		);
	});
}

function keyframes(node: AtrulePlain, css: CssScope): CssNodePlain[] {
	const prelude = node.prelude?.type === "AtrulePrelude" ? node.prelude.children : [];
	const [first] = prelude;
	const name = first?.type === "Identifier" ? first.name : undefined;
	if (!name || prelude.length !== 1 || !node.block) {
		css.drop("css at-rule @keyframes (unreadable name)");
		return [];
	}
	const frames = node.block.children.flatMap((child): RulePlain[] => {
		if (child.type !== "Rule" || child.prelude.type !== "SelectorList") return [];
		const offsets = child.prelude.children.every(
			(selector) =>
				selector.type === "Selector" &&
				selector.children.length === 1 &&
				(selector.children[0]?.type === "Percentage" ||
					(selector.children[0]?.type === "TypeSelector" &&
						["from", "to"].includes(selector.children[0].name.toLowerCase()))),
		);
		if (!offsets) {
			css.drop("css keyframe selector");
			return [];
		}
		const kept = ruleDeclarations(child, css, "rule");
		return kept.length === 0 ? [] : [{ ...child, block: { type: "Block", children: kept } }];
	});
	return [
		{
			type: "Atrule",
			name: "keyframes",
			prelude: {
				type: "AtrulePrelude",
				children: [{ type: "Identifier", name: `${css.scope}-${name}` }],
			},
			block: { type: "Block", children: frames },
		},
	];
}

function fontFace(node: AtrulePlain, css: CssScope): CssNodePlain[] {
	const block = node.block?.children ?? [];
	const kept = block.flatMap((child) =>
		child.type === "Declaration"
			? declaration(
					child,
					css,
					"font-face",
					(property) => `css declaration ${property} in @font-face`,
				)
			: [],
	);
	// A face with no source left, or none at all, would load nothing: drop it whole.
	if (!kept.some((child) => child.property.toLowerCase() === "src")) {
		css.drop("css at-rule @font-face (no data:font/woff2 source)");
		return [];
	}
	return [{ ...node, block: { type: "Block", children: kept } }];
}

function ruleDeclarations(
	node: RulePlain,
	css: CssScope,
	where: "rule" | "font-face",
): DeclarationPlain[] {
	return node.block.children.flatMap((child) =>
		child.type === "Declaration"
			? declaration(child, css, where, (property) => `css declaration ${property}`)
			: [],
	);
}

/** One declaration, with its names scoped and its URLs checked, or none when it is dropped. */
function declaration(
	node: DeclarationPlain,
	css: CssScope,
	where: "rule" | "font-face",
	label: (property: string) => string,
): DeclarationPlain[] {
	const property = node.property.toLowerCase();
	const allowed = where === "font-face" ? allowedFontFaceProperties : allowedCssProperties;
	if (!allowed.has(property) || node.value.type !== "Value") {
		css.drop(label(property));
		return [];
	}
	const children = values(node.value.children, property, css, where);
	if (!children) {
		css.drop(label(property));
		return [];
	}
	return [{ ...node, property, value: { type: "Value", children } }];
}

/** The value's nodes, renamed where they name a declared keyframe or font; `undefined` if any is refused. */
function values(
	nodes: readonly CssNodePlain[],
	property: string,
	css: CssScope,
	where: "rule" | "font-face",
): CssNodePlain[] | undefined {
	const out: CssNodePlain[] = [];
	for (const node of nodes) {
		switch (node.type) {
			case "Number":
			case "Percentage":
			case "Dimension":
			case "Hash":
			case "Operator":
			case "WhiteSpace":
				out.push(node);
				break;
			case "Identifier":
				out.push({ ...node, name: renamed(node.name, property, css) });
				break;
			case "String":
				out.push({ ...node, value: renamed(node.value, property, css) });
				break;
			case "UnicodeRange":
				if (property !== "unicode-range") return undefined;
				out.push(node);
				break;
			case "Url": {
				const url = scopedUrl(node.value, css, where === "font-face" && property === "src");
				if (url === undefined) return undefined;
				out.push({ type: "Url", value: url });
				break;
			}
			case "Function": {
				if (!allowedCssFunctions.has(node.name.toLowerCase())) return undefined;
				const inner = values(node.children, property, css, where);
				if (!inner) return undefined;
				out.push({ ...node, children: inner });
				break;
			}
			default:
				return undefined;
		}
	}
	return out;
}

const fontProperties = new Set(["font-family"]);
const animationProperties = new Set(["animation", "animation-name"]);

function renamed(name: string, property: string, css: CssScope): string {
	if (fontProperties.has(property) && css.fonts.has(name)) return `${css.scope}-${name}`;
	if (animationProperties.has(property) && css.keyframes.has(name)) return `${css.scope}-${name}`;
	return name;
}

/** Rule 4 and 5 for CSS: `url(#id)` is scoped; a font source may be `data:font/woff2`. */
function scopedUrl(value: string, css: CssScope, isFontSource: boolean): string | undefined {
	if (/^#[^\s#]+$/.test(value)) return `#${css.scope}-${value.slice(1)}`;
	if (isFontSource && /^data:font\/woff2[;,]/i.test(value)) return value;
	return undefined;
}

/** A presentation attribute's `url(#id)`, scoped; `undefined` for any other `url(`. */
export function scopeAttributeUrls(value: string, scope: string): string | undefined {
	if (!/url\(/i.test(value)) return value;
	let refused = false;
	const scoped = value.replace(/url\(\s*(['"]?)([^'")\s]*)\1\s*\)/gi, (_match, _quote, url) => {
		if (!/^#[^\s#]+$/.test(url)) {
			refused = true;
			return "";
		}
		return `url(#${scope}-${url.slice(1)})`;
	});
	return refused || /url\(/i.test(scoped.replace(/url\(#[^)]*\)/g, "")) ? undefined : scoped;
}
