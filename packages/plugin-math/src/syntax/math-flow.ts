// Ported from micromark-extension-math 3.1.0, dev/lib/math-flow.js
// (https://github.com/micromark/micromark-extension-math).
//
// (The MIT License)
//
// Copyright (c) 2020 Titus Wormer <tituswormer@gmail.com>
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
//
// Changes for playmd (spec 003): typed for TypeScript; the `devlop` assertions are removed.
// The construct is otherwise unchanged: a `$$` fence works like a code fence.

import { factorySpace } from "micromark-factory-space";
import { markdownLineEnding } from "micromark-util-character";
import { codes, constants, types } from "micromark-util-symbol";
import type { Code, Construct, Effects, State, TokenizeContext } from "micromark-util-types";

export const mathFlow: Construct = {
	tokenize: tokenizeMathFenced,
	concrete: true,
	name: "mathFlow",
};

const nonLazyContinuation: Construct = {
	tokenize: tokenizeNonLazyContinuation,
	partial: true,
};

function tokenizeMathFenced(this: TokenizeContext, effects: Effects, ok: State, nok: State): State {
	const self = this;
	const tail = self.events[self.events.length - 1];
	const initialSize =
		tail && tail[1].type === types.linePrefix ? tail[2].sliceSerialize(tail[1], true).length : 0;
	let sizeOpen = 0;

	return start;

	function start(code: Code): State | undefined {
		effects.enter("mathFlow");
		effects.enter("mathFlowFence");
		effects.enter("mathFlowFenceSequence");
		return sequenceOpen(code);
	}

	function sequenceOpen(code: Code): State | undefined {
		if (code === codes.dollarSign) {
			effects.consume(code);
			sizeOpen++;
			return sequenceOpen;
		}
		if (sizeOpen < 2) return nok(code);
		effects.exit("mathFlowFenceSequence");
		return factorySpace(effects, metaBefore, types.whitespace)(code);
	}

	function metaBefore(code: Code): State | undefined {
		if (code === codes.eof || markdownLineEnding(code)) return metaAfter(code);
		effects.enter("mathFlowFenceMeta");
		effects.enter(types.chunkString, { contentType: constants.contentTypeString });
		return meta(code);
	}

	function meta(code: Code): State | undefined {
		if (code === codes.eof || markdownLineEnding(code)) {
			effects.exit(types.chunkString);
			effects.exit("mathFlowFenceMeta");
			return metaAfter(code);
		}
		if (code === codes.dollarSign) return nok(code);
		effects.consume(code);
		return meta;
	}

	function metaAfter(code: Code): State | undefined {
		// Guaranteed to be eol/eof.
		effects.exit("mathFlowFence");
		if (self.interrupt) return ok(code);
		return effects.attempt(nonLazyContinuation, beforeNonLazyContinuation, after)(code);
	}

	function beforeNonLazyContinuation(code: Code): State | undefined {
		return effects.attempt(
			{ tokenize: tokenizeClosingFence, partial: true },
			after,
			contentStart,
		)(code);
	}

	function contentStart(code: Code): State | undefined {
		return (
			initialSize
				? factorySpace(effects, beforeContentChunk, types.linePrefix, initialSize + 1)
				: beforeContentChunk
		)(code);
	}

	function beforeContentChunk(code: Code): State | undefined {
		if (code === codes.eof) return after(code);
		if (markdownLineEnding(code)) {
			return effects.attempt(nonLazyContinuation, beforeNonLazyContinuation, after)(code);
		}
		effects.enter("mathFlowValue");
		return contentChunk(code);
	}

	function contentChunk(code: Code): State | undefined {
		if (code === codes.eof || markdownLineEnding(code)) {
			effects.exit("mathFlowValue");
			return beforeContentChunk(code);
		}
		effects.consume(code);
		return contentChunk;
	}

	function after(code: Code): State | undefined {
		effects.exit("mathFlow");
		return ok(code);
	}

	function tokenizeClosingFence(
		this: TokenizeContext,
		effects: Effects,
		ok: State,
		nok: State,
	): State {
		let size = 0;
		const indented = self.parser.constructs.disable.null?.includes("codeIndented") ?? false;

		return factorySpace(
			effects,
			beforeSequenceClose,
			types.linePrefix,
			indented ? undefined : constants.tabSize,
		);

		function beforeSequenceClose(code: Code): State | undefined {
			effects.enter("mathFlowFence");
			effects.enter("mathFlowFenceSequence");
			return sequenceClose(code);
		}

		function sequenceClose(code: Code): State | undefined {
			if (code === codes.dollarSign) {
				size++;
				effects.consume(code);
				return sequenceClose;
			}
			if (size < sizeOpen) return nok(code);
			effects.exit("mathFlowFenceSequence");
			return factorySpace(effects, afterSequenceClose, types.whitespace)(code);
		}

		function afterSequenceClose(code: Code): State | undefined {
			if (code === codes.eof || markdownLineEnding(code)) {
				effects.exit("mathFlowFence");
				return ok(code);
			}
			return nok(code);
		}
	}
}

function tokenizeNonLazyContinuation(
	this: TokenizeContext,
	effects: Effects,
	ok: State,
	nok: State,
): State {
	const self = this;
	return start;

	function start(code: Code): State | undefined {
		if (code === codes.eof) return ok(code);
		effects.enter(types.lineEnding);
		effects.consume(code);
		effects.exit(types.lineEnding);
		return lineStart;
	}

	function lineStart(code: Code): State | undefined {
		return self.parser.lazy[self.now().line] ? nok(code) : ok(code);
	}
}
