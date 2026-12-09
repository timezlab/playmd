// Ported from micromark-extension-directive 4.0.0, dev/lib/factory-label.js
// (https://github.com/micromark/micromark-extension-directive). Changes: TypeScript, and no
// `devlop` assertions.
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

// This is a fork of:
// <https://github.com/micromark/micromark/tree/main/packages/micromark-factory-label>
// to allow empty labels, balanced brackets (such as for nested directives),
// text instead of strings, and optionally disallows EOLs.

import { markdownLineEnding } from "micromark-util-character";
import { codes, constants, types } from "micromark-util-symbol";
import type { Code, Effects, State, Token, TokenType } from "micromark-util-types";

export function factoryLabel(
	effects: Effects,
	ok: State,
	nok: State,
	type: TokenType,
	markerType: TokenType,
	stringType: TokenType,
	disallowEol?: boolean | undefined,
): State {
	let size = 0;
	let balance = 0;
	let previous: Token | undefined;

	return start;

	function start(code: Code): State | undefined {
		effects.enter(type);
		effects.enter(markerType);
		effects.consume(code);
		effects.exit(markerType);
		return afterStart;
	}

	function afterStart(code: Code): State | undefined {
		if (code === codes.rightSquareBracket) {
			effects.enter(markerType);
			effects.consume(code);
			effects.exit(markerType);
			effects.exit(type);
			return ok;
		}

		effects.enter(stringType);
		return lineStart(code);
	}

	function lineStart(code: Code): State | undefined {
		if (code === codes.rightSquareBracket && !balance) {
			return atClosingBrace(code);
		}

		const token = effects.enter(types.chunkText, {
			_contentTypeTextTrailing: true,
			contentType: constants.contentTypeText,
			previous,
		});
		if (previous) previous.next = token;
		previous = token;
		return data(code);
	}

	function data(code: Code): State | undefined {
		if (code === codes.eof || size > constants.linkReferenceSizeMax) {
			return nok(code);
		}

		if (
			code === codes.leftSquareBracket &&
			++balance > constants.linkResourceDestinationBalanceMax
		) {
			return nok(code);
		}

		if (code === codes.rightSquareBracket && !balance--) {
			effects.exit(types.chunkText);
			return atClosingBrace(code);
		}

		if (markdownLineEnding(code)) {
			if (disallowEol) {
				return nok(code);
			}

			effects.consume(code);
			effects.exit(types.chunkText);
			return lineStart;
		}

		effects.consume(code);
		return code === codes.backslash ? dataEscape : data;
	}

	function dataEscape(code: Code): State | undefined {
		if (
			code === codes.leftSquareBracket ||
			code === codes.backslash ||
			code === codes.rightSquareBracket
		) {
			effects.consume(code);
			size++;
			return data;
		}

		return data(code);
	}

	function atClosingBrace(code: Code): State | undefined {
		effects.exit(stringType);
		effects.enter(markerType);
		effects.consume(code);
		effects.exit(markerType);
		effects.exit(type);
		return ok;
	}
}
