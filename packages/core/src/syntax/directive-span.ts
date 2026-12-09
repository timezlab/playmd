// Ported from micromark-extension-directive 4.0.0, dev/lib/directive-text.js
// (https://github.com/micromark/micromark-extension-directive). Changes: TypeScript and no
// `devlop`; it reads Pandoc's bracketed span `[text]{attributes}` (ADR 0007), so there is no
// leading colon and no name, and the attributes are required. The tokens keep upstream's
// `directiveText*` names, so `mdast-util-directive` builds a `textDirective` with an empty name.
//
// The MIT License (MIT)
//
// Copyright (c) Titus Wormer <tituswormer@gmail.com>
//
// Permission is hereby granted, free of charge, to any person obtaining
// a copy of this software and associated documentation files (the
// 'Software'), to deal in the Software without restriction, including
// without limitation the rights to use, copy, modify, merge, publish,
// distribute, sublicense, and/or sell copies of the Software, and to
// permit persons to whom the Software is furnished to do so, subject to
// the following conditions:
//
// The above copyright notice and this permission notice shall be
// included in all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED 'AS IS', WITHOUT WARRANTY OF ANY KIND,
// EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
// MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
// IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
// CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
// TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
// SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

import { codes } from "micromark-util-symbol";
import type { Code, Construct, Effects, State } from "micromark-util-types";
import { type AttributeTypes, factoryAttributes } from "./factory-attributes.js";
import { factoryLabel } from "./factory-label.js";
import "./token-types.js";

const attributeTypes: AttributeTypes = {
	attributes: "directiveTextAttributes",
	attributesMarker: "directiveTextAttributesMarker",
	attribute: "directiveTextAttribute",
	attributeId: "directiveTextAttributeId",
	attributeClass: "directiveTextAttributeClass",
	attributeName: "directiveTextAttributeName",
	attributeInitializer: "directiveTextAttributeInitializerMarker",
	attributeValueLiteral: "directiveTextAttributeValueLiteral",
	attributeValue: "directiveTextAttributeValue",
	attributeValueMarker: "directiveTextAttributeValueMarker",
	attributeValueData: "directiveTextAttributeValueData",
};

const label: Construct = { tokenize: tokenizeLabel, partial: true };
const attributes: Construct = { tokenize: tokenizeAttributes, partial: true };

export const directiveSpan: Construct = { name: "directiveSpan", tokenize: tokenizeDirectiveSpan };

function tokenizeDirectiveSpan(effects: Effects, ok: State, nok: State): State {
	return start;

	function start(code: Code): State | undefined {
		if (code !== codes.leftSquareBracket) return nok(code);
		effects.enter("directiveText");
		return effects.attempt(label, afterLabel, nok)(code);
	}

	function afterLabel(code: Code): State | undefined {
		if (code !== codes.leftCurlyBrace) return nok(code);
		return effects.attempt(attributes, afterAttributes, nok)(code);
	}

	function afterAttributes(code: Code): State | undefined {
		effects.exit("directiveText");
		return ok(code);
	}
}

function tokenizeLabel(effects: Effects, ok: State, nok: State): State {
	// Always a `[`.
	return factoryLabel(
		effects,
		ok,
		nok,
		"directiveTextLabel",
		"directiveTextLabelMarker",
		"directiveTextLabelString",
	);
}

function tokenizeAttributes(effects: Effects, ok: State, nok: State): State {
	// Always a `{`.
	return factoryAttributes(effects, ok, nok, attributeTypes);
}
