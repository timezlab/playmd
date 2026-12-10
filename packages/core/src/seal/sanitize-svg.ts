import type { Element, ElementContent, Properties, Root } from "hast";
import { fromHtml } from "hast-util-from-html";
import { find, svg as svgSchema } from "property-information";
import {
	type CssScope,
	declaredNames,
	sanitizeStyleAttribute,
	sanitizeStylesheet,
	scopeAttributeUrls,
} from "./sanitize-css.js";
import { markSealed, type SealedTree } from "./sealed.js";
import {
	allowedAttributes,
	allowedElements,
	maxSvgDepth,
	maxSvgLength,
	paintReferenceAttributes,
} from "./svg-allowlists.js";

/** What `sanitizeSvg` returns (research R6, data-model.md SealedTree). */
export type SanitizeResult =
	| {
			readonly ok: true;
			readonly tree: SealedTree;
			/** What was removed, sorted and without repeats, for the corpus test (FR-017). */
			readonly dropped: readonly string[];
	  }
	| { readonly ok: false; readonly reason: string };

export interface SanitizeOptions {
	/** The block's scope (`scopeOf`): the prefix of every id, name and selector. */
	readonly scope: string;
}

/** The WHATWG URL parser, present in Node and in browsers; typed here, as core has no DOM lib. */
type WhatwgUrl = new (input: string) => { readonly protocol: string; readonly href: string };
const WhatwgUrl = (globalThis as unknown as { readonly URL: WhatwgUrl }).URL;

const linkProtocols = new Set(["http:", "https:", "mailto:"]);
const imageDataUrl = /^data:image\/(png|jpeg|gif|webp)[;,]/i;
const localReference = /^#[^\s#]+$/;
const cssIdentifier = /^-?[_a-zA-Z][_a-zA-Z0-9-]*$/;
/** The attributes that carry a link target, as hast names them. */
const hrefProperties = new Set(["href", "xLinkHref"]);

class Rejected extends Error {}

/**
 * Stage 6 for an engine's SVG text (ADR 0009 rules 1 to 8): parse it as a browser does, keep
 * only what the allowlists name, scope every id, name and selector, and seal the result. A
 * rejection is never drawn: the caller shows the kind's fallback. Never throws.
 */
export function sanitizeSvg(text: string, options: SanitizeOptions): SanitizeResult {
	try {
		return sanitize(text, options.scope);
	} catch (error) {
		const reason =
			error instanceof Rejected ? error.message : `the SVG could not be read: ${error}`;
		return { ok: false, reason };
	}
}

function sanitize(text: string, scope: string): SanitizeResult {
	if (text.length > maxSvgLength) throw new Rejected(`the SVG is over ${maxSvgLength} characters`);

	// Rule 1: the HTML5 parser a browser uses, so the tree is what a page would build.
	const parsed = fromHtml(text, { fragment: true });
	const dropped = new Set<string>();
	const roots: Element[] = [];
	for (const child of parsed.children) {
		if (child.type === "element") roots.push(child);
		else if (child.type === "text" && child.value.trim() !== "") {
			throw new Rejected("the SVG has text outside its root");
		} else if (child.type === "comment") dropped.add("comment");
	}
	const [root] = roots;
	if (roots.length !== 1 || root?.tagName !== "svg") {
		throw new Rejected("the picture must be exactly one svg element");
	}

	const names = declaredNames(styleTexts(root));
	const css: CssScope = { scope, ...names, drop: (entry) => dropped.add(entry) };
	const svg = sanitizeElement(root, css, 1);
	if (!svg) throw new Rejected("the root svg was dropped");
	const className = svg.properties.className;
	svg.properties.className = [scope, ...(Array.isArray(className) ? className : [])];

	const tree: Root = { type: "root", children: [svg] };
	return { ok: true, tree: markSealed(tree), dropped: [...dropped].sort() };
}

function styleTexts(element: Element): string[] {
	const texts: string[] = [];
	if (element.tagName === "style") texts.push(textOf(element));
	for (const child of element.children) {
		if (child.type === "element") texts.push(...styleTexts(child));
	}
	return texts;
}

function textOf(element: Element): string {
	return element.children.map((child) => (child.type === "text" ? child.value : "")).join("");
}

function sanitizeElement(element: Element, css: CssScope, depth: number): Element | undefined {
	if (depth > maxSvgDepth) throw new Rejected(`the SVG is nested more than ${maxSvgDepth} levels`);
	const { tagName } = element;
	if (!allowedElements.has(tagName)) {
		css.drop(`element ${tagName}`);
		return undefined;
	}

	if (tagName === "style") {
		const sheet = sanitizeStylesheet(textOf(element), css);
		if (!sheet) return undefined;
		return { type: "element", tagName, properties: {}, children: [{ type: "text", value: sheet }] };
	}

	const properties = sanitizeProperties(element, css);
	if (!properties) return undefined;

	const children: ElementContent[] = [];
	for (const child of element.children) {
		if (child.type === "text") children.push({ type: "text", value: child.value });
		else if (child.type === "element") {
			const kept = sanitizeElement(child, css, depth + 1);
			if (kept) children.push(kept);
		} else if (child.type === "comment") css.drop("comment");
	}
	return { type: "element", tagName, properties, children };
}

/** The element's attributes per rules 3 to 5; `undefined` drops the element (an outside image). */
function sanitizeProperties(element: Element, css: CssScope): Properties | undefined {
	const { tagName } = element;
	const properties: Properties = {};
	const drop = (attribute: string, why = "") =>
		css.drop(`attribute ${attribute} on ${tagName}${why ? ` (${why})` : ""}`);

	for (const [name, value] of Object.entries(element.properties)) {
		if (value === null || value === undefined || value === false) continue;
		const attribute = find(svgSchema, name).attribute;

		if (hrefProperties.has(name)) continue; // rule 4, below
		if (name === "id") {
			properties.id = `${css.scope}-${String(value)}`;
		} else if (name === "className") {
			const tokens = (Array.isArray(value) ? value : String(value).split(/\s+/)).map(String);
			const kept = tokens.filter((token) => token !== "" && cssIdentifier.test(token));
			if (kept.length < tokens.filter((token) => token !== "").length) {
				css.drop(`class name (not an identifier) on ${tagName}`);
			}
			if (kept.length > 0) properties.className = kept;
		} else if (name === "style") {
			const style = sanitizeStyleAttribute(String(value), css, tagName);
			if (style) properties.style = style;
		} else if (!allowedAttributes.has(attribute)) {
			drop(attribute);
		} else {
			const text = Array.isArray(value) ? value.join(" ") : value;
			if (typeof text !== "string" || !/url\(/i.test(text)) {
				properties[name] = Array.isArray(value) ? [...value] : value;
			} else {
				const scoped = paintReferenceAttributes.has(attribute)
					? scopeAttributeUrls(text, css.scope)
					: undefined;
				if (scoped === undefined) drop(attribute, "outside URL");
				else properties[name] = scoped;
			}
		}
	}

	const href = linkTarget(element);
	if (href === undefined) return properties;
	if (tagName === "a") {
		const url = safeLink(href);
		if (url) {
			properties.href = url;
			properties.rel = ["noopener", "noreferrer", "nofollow"];
		} else drop("href", "unsafe URL");
	} else if (tagName === "use" || tagName === "textPath") {
		if (localReference.test(href)) properties.href = `#${css.scope}-${href.slice(1)}`;
		else drop("href", "outside URL");
	} else if (tagName === "image") {
		if (!imageDataUrl.test(href.trim())) {
			css.drop("element image (outside URL)");
			return undefined;
		}
		properties.href = href.trim();
	} else {
		drop("href");
	}
	return properties;
}

/** `href`, or the older `xlink:href`; Graphviz writes the second. */
function linkTarget(element: Element): string | undefined {
	for (const name of ["href", "xLinkHref"]) {
		const value = element.properties[name];
		if (typeof value === "string") return value;
	}
	return undefined;
}

/** An absolute http, https or mailto URL in the WHATWG parser's normalized form (rule 4). */
function safeLink(href: string): string | undefined {
	try {
		const url = new WhatwgUrl(href);
		return linkProtocols.has(url.protocol) ? url.href : undefined;
	} catch {
		// Not an absolute URL: a relative link has no meaning inside a drawing, so it is dropped.
		return undefined;
	}
}
