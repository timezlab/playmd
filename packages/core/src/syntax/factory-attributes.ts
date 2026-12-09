// Ported from micromark-extension-directive 4.0.0, dev/lib/factory-attributes.js
// (https://github.com/micromark/micromark-extension-directive). Changes: TypeScript, no
// `devlop` assertions, and the token types grouped in one object.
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

import { factorySpace } from "micromark-factory-space";
import { factoryWhitespace } from "micromark-factory-whitespace";
import {
	markdownLineEnding,
	markdownLineEndingOrSpace,
	markdownSpace,
	unicodePunctuation,
	unicodeWhitespace,
} from "micromark-util-character";
import { codes, types } from "micromark-util-symbol";
import type { Code, Effects, State, TokenType } from "micromark-util-types";

/** The token types one directive kind uses for its attribute list. */
export interface AttributeTypes {
	readonly attributes: TokenType;
	readonly attributesMarker: TokenType;
	readonly attribute: TokenType;
	readonly attributeId: TokenType;
	readonly attributeClass: TokenType;
	readonly attributeName: TokenType;
	readonly attributeInitializer: TokenType;
	readonly attributeValueLiteral: TokenType;
	readonly attributeValue: TokenType;
	readonly attributeValueMarker: TokenType;
	readonly attributeValueData: TokenType;
}

export function factoryAttributes(
	effects: Effects,
	ok: State,
	nok: State,
	tokens: AttributeTypes,
	disallowEol?: boolean | undefined,
): State {
	let type: TokenType = tokens.attributeId;
	let marker: Code | undefined;

	return start;

	function start(code: Code): State | undefined {
		effects.enter(tokens.attributes);
		effects.enter(tokens.attributesMarker);
		effects.consume(code);
		effects.exit(tokens.attributesMarker);
		return between;
	}

	function between(code: Code): State | undefined {
		if (code === codes.numberSign) {
			type = tokens.attributeId;
			return shortcutStart(code);
		}

		if (code === codes.dot) {
			type = tokens.attributeClass;
			return shortcutStart(code);
		}

		if (disallowEol && markdownSpace(code)) {
			return factorySpace(effects, between, types.whitespace)(code);
		}

		if (!disallowEol && markdownLineEndingOrSpace(code)) {
			return factoryWhitespace(effects, between)(code);
		}

		if (
			code === codes.eof ||
			markdownLineEnding(code) ||
			unicodeWhitespace(code) ||
			(unicodePunctuation(code) && code !== codes.dash && code !== codes.underscore)
		) {
			return end(code);
		}

		effects.enter(tokens.attribute);
		effects.enter(tokens.attributeName);
		effects.consume(code);
		return name;
	}

	function shortcutStart(code: Code): State | undefined {
		// Registered in token-types.ts, as upstream assumes.
		const markerType = `${type}Marker` as TokenType;
		effects.enter(tokens.attribute);
		effects.enter(type);
		effects.enter(markerType);
		effects.consume(code);
		effects.exit(markerType);
		return shortcutStartAfter;
	}

	function shortcutStartAfter(code: Code): State | undefined {
		if (
			code === codes.eof ||
			code === codes.quotationMark ||
			code === codes.numberSign ||
			code === codes.apostrophe ||
			code === codes.dot ||
			code === codes.lessThan ||
			code === codes.equalsTo ||
			code === codes.greaterThan ||
			code === codes.graveAccent ||
			code === codes.rightCurlyBrace ||
			markdownLineEndingOrSpace(code)
		) {
			return nok(code);
		}

		const valueType = `${type}Value` as TokenType;
		effects.enter(valueType);
		effects.consume(code);
		return shortcut;
	}

	function shortcut(code: Code): State | undefined {
		if (
			code === codes.eof ||
			code === codes.quotationMark ||
			code === codes.apostrophe ||
			code === codes.lessThan ||
			code === codes.equalsTo ||
			code === codes.greaterThan ||
			code === codes.graveAccent
		) {
			return nok(code);
		}

		if (
			code === codes.numberSign ||
			code === codes.dot ||
			code === codes.rightCurlyBrace ||
			markdownLineEndingOrSpace(code)
		) {
			const valueType = `${type}Value` as TokenType;
			effects.exit(valueType);
			effects.exit(type);
			effects.exit(tokens.attribute);
			return between(code);
		}

		effects.consume(code);
		return shortcut;
	}

	function name(code: Code): State | undefined {
		if (
			code === codes.eof ||
			markdownLineEnding(code) ||
			unicodeWhitespace(code) ||
			(unicodePunctuation(code) &&
				code !== codes.dash &&
				code !== codes.dot &&
				code !== codes.colon &&
				code !== codes.underscore)
		) {
			effects.exit(tokens.attributeName);

			if (disallowEol && markdownSpace(code)) {
				return factorySpace(effects, nameAfter, types.whitespace)(code);
			}

			if (!disallowEol && markdownLineEndingOrSpace(code)) {
				return factoryWhitespace(effects, nameAfter)(code);
			}

			return nameAfter(code);
		}

		effects.consume(code);
		return name;
	}

	function nameAfter(code: Code): State | undefined {
		if (code === codes.equalsTo) {
			effects.enter(tokens.attributeInitializer);
			effects.consume(code);
			effects.exit(tokens.attributeInitializer);
			return valueBefore;
		}

		// Attribute w/o value.
		effects.exit(tokens.attribute);
		return between(code);
	}

	function valueBefore(code: Code): State | undefined {
		if (
			code === codes.eof ||
			code === codes.lessThan ||
			code === codes.equalsTo ||
			code === codes.greaterThan ||
			code === codes.graveAccent ||
			code === codes.rightCurlyBrace ||
			(disallowEol && markdownLineEnding(code))
		) {
			return nok(code);
		}

		if (code === codes.quotationMark || code === codes.apostrophe) {
			effects.enter(tokens.attributeValueLiteral);
			effects.enter(tokens.attributeValueMarker);
			effects.consume(code);
			effects.exit(tokens.attributeValueMarker);
			marker = code;
			return valueQuotedStart;
		}

		if (disallowEol && markdownSpace(code)) {
			return factorySpace(effects, valueBefore, types.whitespace)(code);
		}

		if (!disallowEol && markdownLineEndingOrSpace(code)) {
			return factoryWhitespace(effects, valueBefore)(code);
		}

		effects.enter(tokens.attributeValue);
		effects.enter(tokens.attributeValueData);
		effects.consume(code);
		marker = undefined;
		return valueUnquoted;
	}

	function valueUnquoted(code: Code): State | undefined {
		if (
			code === codes.eof ||
			code === codes.quotationMark ||
			code === codes.apostrophe ||
			code === codes.lessThan ||
			code === codes.equalsTo ||
			code === codes.greaterThan ||
			code === codes.graveAccent
		) {
			return nok(code);
		}

		if (code === codes.rightCurlyBrace || markdownLineEndingOrSpace(code)) {
			effects.exit(tokens.attributeValueData);
			effects.exit(tokens.attributeValue);
			effects.exit(tokens.attribute);
			return between(code);
		}

		effects.consume(code);
		return valueUnquoted;
	}

	function valueQuotedStart(code: Code): State | undefined {
		if (code === marker) {
			effects.enter(tokens.attributeValueMarker);
			effects.consume(code);
			effects.exit(tokens.attributeValueMarker);
			effects.exit(tokens.attributeValueLiteral);
			effects.exit(tokens.attribute);
			return valueQuotedAfter;
		}

		effects.enter(tokens.attributeValue);
		return valueQuotedBetween(code);
	}

	function valueQuotedBetween(code: Code): State | undefined {
		if (code === marker) {
			effects.exit(tokens.attributeValue);
			return valueQuotedStart(code);
		}

		if (code === codes.eof) {
			return nok(code);
		}

		// Note: blank lines can’t exist in content.
		if (markdownLineEnding(code)) {
			return disallowEol ? nok(code) : factoryWhitespace(effects, valueQuotedBetween)(code);
		}

		effects.enter(tokens.attributeValueData);
		effects.consume(code);
		return valueQuoted;
	}

	function valueQuoted(code: Code): State | undefined {
		if (code === marker || code === codes.eof || markdownLineEnding(code)) {
			effects.exit(tokens.attributeValueData);
			return valueQuotedBetween(code);
		}

		effects.consume(code);
		return valueQuoted;
	}

	function valueQuotedAfter(code: Code): State | undefined {
		return code === codes.rightCurlyBrace || markdownLineEndingOrSpace(code)
			? between(code)
			: end(code);
	}

	function end(code: Code): State | undefined {
		if (code === codes.rightCurlyBrace) {
			effects.enter(tokens.attributesMarker);
			effects.consume(code);
			effects.exit(tokens.attributesMarker);
			effects.exit(tokens.attributes);
			return ok;
		}

		return nok(code);
	}
}
