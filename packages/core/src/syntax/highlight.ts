// Ported from micromark-extension-highlight-mark 1.2.0, src/syntax.ts
// (https://github.com/shlroland/remark-highlight-mark). Changes: no `uvu/assert` (ADR 0007,
// amendment), names in camelCase. The package is MIT per its package.json and ships no LICENSE
// file, so the license text below is the standard MIT text with the author it names.
//
// The MIT License (MIT)
//
// Copyright (c) shlroland <shlroland1995@gmail.com>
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

import { splice } from "micromark-util-chunked";
import { classifyCharacter } from "micromark-util-classify-character";
import { resolveAll } from "micromark-util-resolve-all";
import { codes, constants, types } from "micromark-util-symbol";
import type {
	Code,
	Construct,
	Effects,
	Event,
	Extension,
	State,
	Token,
	TokenizeContext,
} from "micromark-util-types";
import "./token-types.js";

const highlightConstruct: Construct = {
	name: "highlight",
	tokenize: tokenizeHighlight,
	resolveAll: resolveAllHighlight,
};

/** `==x==` as a `highlight` token (ADR 0007). */
export const highlightMark: Extension = {
	text: { [codes.equalsTo]: highlightConstruct },
	insideSpan: { null: [highlightConstruct] },
	attentionMarkers: { null: [codes.equalsTo] },
};

function resolveAllHighlight(events: Event[], context: TokenizeContext): Event[] {
	let index = -1;

	// Walk through all events.
	while (++index < events.length) {
		const closer = events[index];
		// Find a token that can close.
		if (
			closer &&
			closer[0] === "enter" &&
			closer[1].type === "highlightSequenceTemporary" &&
			closer[1]._close
		) {
			let open = index;

			// Now walk back to find an opener.
			while (open--) {
				const opener = events[open];
				// Find a token that can open the closer, of the same size.
				if (
					opener &&
					opener[0] === "exit" &&
					opener[1].type === "highlightSequenceTemporary" &&
					opener[1]._open &&
					closer[1].end.offset - closer[1].start.offset ===
						opener[1].end.offset - opener[1].start.offset
				) {
					closer[1].type = "highlightSequence";
					opener[1].type = "highlightSequence";

					const highlight: Token = {
						type: "highlight",
						start: { ...opener[1].start },
						end: { ...closer[1].end },
					};

					const text: Token = {
						type: "highlightText",
						start: { ...opener[1].end },
						end: { ...closer[1].start },
					};

					// Opening.
					const nextEvents: Event[] = [
						["enter", highlight, context],
						["enter", opener[1], context],
						["exit", opener[1], context],
						["enter", text, context],
					];

					const insideSpan = context.parser.constructs.insideSpan.null;

					if (insideSpan) {
						// Between.
						splice(
							nextEvents,
							nextEvents.length,
							0,
							resolveAll(insideSpan, events.slice(open + 1, index), context),
						);
					}

					// Closing.
					splice(nextEvents, nextEvents.length, 0, [
						["exit", text, context],
						["enter", closer[1], context],
						["exit", closer[1], context],
						["exit", highlight, context],
					]);

					splice(events, open - 1, index - open + 3, nextEvents);

					index = open + nextEvents.length - 2;
					break;
				}
			}
		}
	}

	index = -1;

	while (++index < events.length) {
		const event = events[index];
		if (event && event[1].type === "highlightSequenceTemporary") {
			event[1].type = types.data;
		}
	}

	return events;
}

function tokenizeHighlight(this: TokenizeContext, effects: Effects, ok: State, nok: State): State {
	const previous = this.previous;
	const events = this.events;
	let size = 0;

	return start;

	function start(code: Code): State | undefined {
		if (
			previous === codes.equalsTo &&
			events[events.length - 1]?.[1].type !== types.characterEscape
		) {
			return nok(code);
		}

		effects.enter("highlightSequenceTemporary");
		return more(code);
	}

	function more(code: Code): State | undefined {
		const before = classifyCharacter(previous);

		if (code === codes.equalsTo) {
			// If this is the third marker, exit.
			if (size > 1) return nok(code);
			effects.consume(code);
			size++;
			return more;
		}

		if (size < 2) return nok(code);
		const token = effects.exit("highlightSequenceTemporary");
		const after = classifyCharacter(code);
		token._open = !after || (after === constants.attentionSideAfter && Boolean(before));
		token._close = !before || (before === constants.attentionSideAfter && Boolean(after));
		return ok(code);
	}
}
