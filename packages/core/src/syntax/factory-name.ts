// Ported from micromark-extension-directive 4.0.0, dev/lib/factory-name.js
// (https://github.com/micromark/micromark-extension-directive). Changes: TypeScript, and a tab
// ends a name, as a space does (S0 question 10, rule 1: upstream lets `:::a<TAB>x` be a name).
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

import {
	markdownLineEnding,
	markdownSpace,
	unicodePunctuation,
	unicodeWhitespace,
} from "micromark-util-character";
import { codes } from "micromark-util-symbol";
import type { Code, Effects, State, TokenizeContext, TokenType } from "micromark-util-types";

// `unicodeWhitespace` does not know micromark's negative codes for a tab, so `markdownSpace`
// is checked too.
function endsName(code: Code): boolean {
	return (
		code === codes.eof || markdownLineEnding(code) || markdownSpace(code) || unicodeWhitespace(code)
	);
}

export function factoryName(
	this: TokenizeContext,
	effects: Effects,
	ok: State,
	nok: State,
	type: TokenType,
): State {
	const self = this;

	return start;

	function start(code: Code): State | undefined {
		if (endsName(code) || unicodePunctuation(code)) {
			return nok(code);
		}

		effects.enter(type);
		effects.consume(code);
		return name;
	}

	function name(code: Code): State | undefined {
		if (
			endsName(code) ||
			(unicodePunctuation(code) && code !== codes.dash && code !== codes.underscore)
		) {
			effects.exit(type);
			return self.previous === codes.dash || self.previous === codes.underscore
				? nok(code)
				: ok(code);
		}

		effects.consume(code);
		return name;
	}
}
