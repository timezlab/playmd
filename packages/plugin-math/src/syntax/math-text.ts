// Ported from micromark-extension-math 3.1.0, dev/lib/math-text.js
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
// Changes for playmd (spec 003, research R2):
// - Pandoc's dollar rule: an opener needs a non-space character right after it; a closer needs
//   a non-space character right before it and no digit right after it. A `$` that cannot close
//   is text inside the formula. So "$5 and $10" stays text.
// - Only runs of one or two `$` open; a `$$` run is display math inside the paragraph.
// - The `singleDollarTextMath` option and the `devlop` assertions are removed.

import {
	asciiDigit,
	markdownLineEnding,
	markdownLineEndingOrSpace,
} from "micromark-util-character";
import { codes, types } from "micromark-util-symbol";
import type {
	Code,
	Construct,
	Effects,
	Event,
	Previous,
	Resolver,
	State,
	Token,
	TokenizeContext,
} from "micromark-util-types";

/** The longest `$` run that opens math in a paragraph: `$` inline, `$$` display. */
const maxSequence = 2;

export const mathText: Construct = {
	tokenize: tokenizeMathText,
	resolve: resolveMathText,
	previous,
	name: "mathText",
};

function tokenizeMathText(this: TokenizeContext, effects: Effects, ok: State, nok: State): State {
	let sizeOpen = 0;
	let size = 0;
	let token: Token | undefined;
	/** The last code consumed inside the formula: a closer needs a non-space one. */
	let last: Code = null;

	return start;

	function start(code: Code): State | undefined {
		effects.enter("mathText");
		effects.enter("mathTextSequence");
		return sequenceOpen(code);
	}

	function sequenceOpen(code: Code): State | undefined {
		if (code === codes.dollarSign) {
			effects.consume(code);
			sizeOpen++;
			return sequenceOpen;
		}
		// Pandoc: `$ 5` is not an opener. Runs of three or more are text.
		if (sizeOpen > maxSequence || code === codes.eof || markdownLineEndingOrSpace(code)) {
			return nok(code);
		}
		effects.exit("mathTextSequence");
		return between(code);
	}

	function between(code: Code): State | undefined {
		if (code === codes.eof) return nok(code);

		if (code === codes.dollarSign) {
			// Pandoc: a closer needs a non-space character before it; this run is text.
			if (markdownLineEndingOrSpace(last)) {
				effects.enter("mathTextData");
				return dollarsAsData(code);
			}
			token = effects.enter("mathTextSequence");
			size = 0;
			return sequenceClose(code);
		}

		// Tabs don’t work, and virtual spaces don’t make sense.
		if (code === codes.space) {
			effects.enter("space");
			effects.consume(code);
			effects.exit("space");
			last = code;
			return between;
		}

		if (markdownLineEnding(code)) {
			effects.enter(types.lineEnding);
			effects.consume(code);
			effects.exit(types.lineEnding);
			last = code;
			return between;
		}

		effects.enter("mathTextData");
		return data(code);
	}

	function dollarsAsData(code: Code): State | undefined {
		if (code === codes.dollarSign) {
			effects.consume(code);
			last = code;
			return dollarsAsData;
		}
		effects.exit("mathTextData");
		return between(code);
	}

	function data(code: Code): State | undefined {
		if (
			code === codes.eof ||
			code === codes.space ||
			code === codes.dollarSign ||
			markdownLineEnding(code)
		) {
			effects.exit("mathTextData");
			return between(code);
		}
		effects.consume(code);
		last = code;
		return data;
	}

	function sequenceClose(code: Code): State | undefined {
		if (code === codes.dollarSign) {
			effects.consume(code);
			size++;
			last = code;
			return sequenceClose;
		}

		// Pandoc: `$` followed by a digit does not close ("$5 and $10").
		if (size === sizeOpen && !asciiDigit(code)) {
			effects.exit("mathTextSequence");
			effects.exit("mathText");
			return ok(code);
		}

		// More or fewer markers, or a digit after them: mark as data.
		if (token) token.type = "mathTextData";
		return data(code);
	}
}

function resolveMathText(events: Parameters<Resolver>[0]): ReturnType<Resolver> {
	let tailExitIndex = events.length - 4;
	let headEnterIndex = 3;
	let index: number;
	let enter: number | undefined;

	// If we start and end with an EOL or a space.
	if (isLineEndingOrSpace(events[headEnterIndex]) && isLineEndingOrSpace(events[tailExitIndex])) {
		index = headEnterIndex;
		// And we have data.
		while (++index < tailExitIndex) {
			if (eventType(events[index]) === "mathTextData") {
				// Then we have padding.
				setType(events[tailExitIndex], "mathTextPadding");
				setType(events[headEnterIndex], "mathTextPadding");
				headEnterIndex += 2;
				tailExitIndex -= 2;
				break;
			}
		}
	}

	// Merge adjacent spaces and data.
	index = headEnterIndex - 1;
	tailExitIndex++;

	while (++index <= tailExitIndex) {
		if (enter === undefined) {
			if (index !== tailExitIndex && eventType(events[index]) !== types.lineEnding) {
				enter = index;
			}
		} else if (index === tailExitIndex || eventType(events[index]) === types.lineEnding) {
			const entered = events[enter]?.[1];
			const lastToken = events[index - 1]?.[1];
			if (entered && lastToken) {
				entered.type = "mathTextData";
				if (index !== enter + 2) {
					entered.end = lastToken.end;
					events.splice(enter + 2, index - enter - 2);
					tailExitIndex -= index - enter - 2;
					index = enter + 2;
				}
			}
			enter = undefined;
		}
	}

	return events;
}

function eventType(event: Event | undefined): string | undefined {
	return event?.[1].type;
}

function setType(event: Event | undefined, type: Token["type"]): void {
	if (event) event[1].type = type;
}

function isLineEndingOrSpace(event: Event | undefined): boolean {
	const type = eventType(event);
	return type === types.lineEnding || type === "space";
}

function previous(this: TokenizeContext, code: Code): ReturnType<Previous> {
	// If there is a previous code, there will always be a tail.
	return (
		code !== codes.dollarSign ||
		this.events[this.events.length - 1]?.[1].type === types.characterEscape
	);
}
