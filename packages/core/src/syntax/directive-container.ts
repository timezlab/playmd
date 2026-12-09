// Ported from micromark-extension-directive 4.0.0, dev/lib/directive-container.js
// (https://github.com/micromark/micromark-extension-directive). Changes, from ADR 0007 and its
// amendment (research R2): TypeScript and no `devlop`; the opener needs no name (`::: {.a}` or
// `::: a`, white space after the colons allowed) and takes no label; the opener and the closer
// start at column 1 with no prefix; any closer of three or more colons closes the innermost
// open container, so this construct tracks the code fences and the nested containers of its own
// content to find its closer.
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

import { parse, postprocess, preprocess } from "micromark";
import { factorySpace } from "micromark-factory-space";
import { markdownLineEnding } from "micromark-util-character";
import { codes, constants, types } from "micromark-util-symbol";
import type {
	Code,
	Construct,
	Effects,
	Extension,
	State,
	Token,
	TokenizeContext,
} from "micromark-util-types";
import {
	closesFence,
	containerCloserPattern,
	type Fence,
	fenceOpener,
} from "../split/line-scanner.js";
import { type AttributeTypes, factoryAttributes } from "./factory-attributes.js";
import { factoryName } from "./factory-name.js";
import "./token-types.js";

const attributeTypes: AttributeTypes = {
	attributes: "directiveContainerAttributes",
	attributesMarker: "directiveContainerAttributesMarker",
	attribute: "directiveContainerAttribute",
	attributeId: "directiveContainerAttributeId",
	attributeClass: "directiveContainerAttributeClass",
	attributeName: "directiveContainerAttributeName",
	attributeInitializer: "directiveContainerAttributeInitializerMarker",
	attributeValueLiteral: "directiveContainerAttributeValueLiteral",
	attributeValue: "directiveContainerAttributeValue",
	attributeValueMarker: "directiveContainerAttributeValueMarker",
	attributeValueData: "directiveContainerAttributeValueData",
};

const attributes: Construct = { tokenize: tokenizeAttributes, partial: true };
const nonLazyLine: Construct = { tokenize: tokenizeNonLazyLine, partial: true };

export const directiveContainer: Construct = {
	name: "directiveContainer",
	tokenize: tokenizeDirectiveContainer,
	concrete: true,
};

const openerExtension: Extension = { flow: { [codes.colon]: directiveContainer } };

/**
 * Whether a line, read at column 1, opens a container. The splitter and this construct's own
 * content tracking ask this, so both use the parser's answer (S0 question 10, rule 1).
 */
export function isContainerOpenerLine(line: string): boolean {
	if (!line.startsWith(":::")) return false;
	const events = postprocess(
		parse({ extensions: [openerExtension] })
			.document()
			.write(preprocess()(line, undefined, true)),
	);
	return events[0]?.[1].type === "directiveContainer";
}

function codeToText(code: Code): string {
	if (code === null || code === codes.virtualSpace) return "";
	if (code === codes.horizontalTab) return "\t";
	return code < 0 ? "" : String.fromCodePoint(code);
}

function tokenizeDirectiveContainer(
	this: TokenizeContext,
	effects: Effects,
	ok: State,
	nok: State,
): State {
	const self = this;
	let previous: Token | undefined;
	// The content line being read, and what the lines before it left open.
	let line = "";
	let fence: Fence | undefined;
	let nestedDepth = 0;

	return start;

	function start(code: Code): State | undefined {
		if (code !== codes.colon || self.now().column !== 1) return nok(code);
		effects.enter("directiveContainer");
		effects.enter("directiveContainerFence");
		effects.enter("directiveContainerSequence");
		return sequenceOpen(code);
	}

	function sequenceOpen(code: Code): State | undefined {
		if (code === codes.colon) {
			effects.consume(code);
			return sequenceOpen;
		}

		effects.exit("directiveContainerSequence");
		return factorySpace(effects, afterSequence, types.whitespace)(code);
	}

	// Attributes or a bare word; nothing at all is a closer, not an opener.
	function afterSequence(code: Code): State | undefined {
		if (code === codes.leftCurlyBrace) {
			return effects.attempt(attributes, afterOpening, nok)(code);
		}

		return factoryName.call(self, effects, afterOpening, nok, "directiveContainerName")(code);
	}

	function afterOpening(code: Code): State | undefined {
		return factorySpace(effects, openAfter, types.whitespace)(code);
	}

	function openAfter(code: Code): State | undefined {
		if (code !== codes.eof && !markdownLineEnding(code)) return nok(code);

		effects.exit("directiveContainerFence");

		if (code === codes.eof) {
			return after(code);
		}

		if (self.interrupt) {
			return ok(code);
		}

		return effects.attempt(nonLazyLine, contentStart, after)(code);
	}

	function contentStart(code: Code): State | undefined {
		if (code === codes.eof) {
			return after(code);
		}

		if (markdownLineEnding(code)) {
			return effects.check(nonLazyLine, emptyContentNonLazyLineAfter, after)(code);
		}

		effects.enter("directiveContainerContent");
		return lineStart(code);
	}

	// A closer counts only outside a code fence and outside a nested container.
	function lineStart(code: Code): State | undefined {
		if (fence || nestedDepth > 0) return chunkStart(code);
		return effects.attempt(
			{ tokenize: tokenizeClosingFence, partial: true },
			afterContent,
			chunkStart,
		)(code);
	}

	function chunkStart(code: Code): State | undefined {
		line = "";

		if (code === codes.eof) {
			return afterContent(code);
		}

		if (markdownLineEnding(code)) {
			return effects.check(nonLazyLine, chunkNonLazyStart, afterContent)(code);
		}

		return chunkNonLazyStart(code);
	}

	function contentContinue(code: Code): State | undefined {
		if (code === codes.eof) {
			const token = effects.exit(types.chunkDocument);
			self.parser.lazy[token.start.line] = false;
			return afterContent(code);
		}

		if (markdownLineEnding(code)) {
			classifyLine();
			return effects.check(nonLazyLine, nonLazyLineAfter, lineAfter)(code);
		}

		line += codeToText(code);
		effects.consume(code);
		return contentContinue;
	}

	// The same order as the splitter's line pass: a fence first, then the containers.
	function classifyLine(): void {
		if (fence) {
			if (closesFence(line, fence)) fence = undefined;
		} else if (line.startsWith(":::")) {
			if (containerCloserPattern.test(line)) {
				if (nestedDepth > 0) nestedDepth--;
			} else if (isContainerOpenerLine(line)) {
				nestedDepth++;
			}
		} else {
			fence = fenceOpener(line);
		}
	}

	function chunkNonLazyStart(code: Code): State | undefined {
		const token = effects.enter(types.chunkDocument, {
			contentType: constants.contentTypeDocument,
			previous,
		});
		if (previous) previous.next = token;
		previous = token;
		return contentContinue(code);
	}

	function emptyContentNonLazyLineAfter(code: Code): State | undefined {
		effects.enter("directiveContainerContent");
		return lineStart(code);
	}

	function nonLazyLineAfter(code: Code): State | undefined {
		effects.consume(code);
		const token = effects.exit(types.chunkDocument);
		self.parser.lazy[token.start.line] = false;
		return lineStart;
	}

	function lineAfter(code: Code): State | undefined {
		const token = effects.exit(types.chunkDocument);
		self.parser.lazy[token.start.line] = false;
		return afterContent(code);
	}

	function afterContent(code: Code): State | undefined {
		effects.exit("directiveContainerContent");
		return after(code);
	}

	function after(code: Code): State | undefined {
		effects.exit("directiveContainer");
		return ok(code);
	}

	function tokenizeClosingFence(effects: Effects, ok: State, nok: State): State {
		let size = 0;

		return start;

		function start(code: Code): State | undefined {
			if (code !== codes.colon) return nok(code);
			effects.enter("directiveContainerFence");
			effects.enter("directiveContainerSequence");
			return closingSequence(code);
		}

		function closingSequence(code: Code): State | undefined {
			if (code === codes.colon) {
				effects.consume(code);
				size++;
				return closingSequence;
			}

			if (size < constants.codeFencedSequenceSizeMin) return nok(code);
			effects.exit("directiveContainerSequence");
			return factorySpace(effects, closingSequenceEnd, types.whitespace)(code);
		}

		function closingSequenceEnd(code: Code): State | undefined {
			if (code === codes.eof || markdownLineEnding(code)) {
				effects.exit("directiveContainerFence");
				return ok(code);
			}

			return nok(code);
		}
	}
}

function tokenizeAttributes(effects: Effects, ok: State, nok: State): State {
	// Always a `{`.
	return factoryAttributes(effects, ok, nok, attributeTypes, true);
}

function tokenizeNonLazyLine(
	this: TokenizeContext,
	effects: Effects,
	ok: State,
	nok: State,
): State {
	const self = this;

	return start;

	function start(code: Code): State | undefined {
		effects.enter(types.lineEnding);
		effects.consume(code);
		effects.exit(types.lineEnding);
		return lineStart;
	}

	function lineStart(code: Code): State | undefined {
		return self.parser.lazy[self.now().line] ? nok(code) : ok(code);
	}
}
