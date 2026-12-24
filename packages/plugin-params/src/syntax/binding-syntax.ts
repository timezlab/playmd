// {{ formula }} in prose as micromark syntax (research R4), so the text between the braces is
// taken as written: `{{ a*b*c }}` is not emphasis, and `\{{` never opens one.
import type { Literal } from "mdast";
import type { CompileContext, Extension as FromMarkdownExtension } from "mdast-util-from-markdown";
import { markdownLineEnding } from "micromark-util-character";
import { codes, types } from "micromark-util-symbol";
import type {
	Code,
	Construct,
	Effects,
	Extension,
	State,
	Token,
	TokenizeContext,
} from "micromark-util-types";

declare module "micromark-util-types" {
	interface TokenTypeMap {
		playmdBinding: "playmdBinding";
		playmdBindingData: "playmdBindingData";
	}
}

/** A binding in a sentence. `value` is the text as written, braces included. */
export interface PlaymdBinding extends Literal {
	type: "playmdBinding";
}

declare module "mdast" {
	interface RootContentMap {
		playmdBinding: PlaymdBinding;
	}
	interface PhrasingContentMap {
		playmdBinding: PlaymdBinding;
	}
}

/**
 * Texts in which a scan already reached the end with no `}}`: no later `{{` in them can close
 * either. Without this, a paragraph of n unclosed openers costs n scans to its end.
 */
const withoutCloser = new WeakSet<TokenizeContext>();

function tokenizeBinding(this: TokenizeContext, effects: Effects, ok: State, nok: State): State {
	const context = this;
	return start;

	function start(code: Code): State | undefined {
		if (withoutCloser.has(context)) return nok(code);
		effects.enter("playmdBinding");
		effects.enter("playmdBindingData");
		effects.consume(code);
		return second;
	}

	function second(code: Code): State | undefined {
		if (code !== codes.leftCurlyBrace) return nok(code);
		effects.consume(code);
		return inside;
	}

	function atEnd(code: Code): State | undefined {
		withoutCloser.add(context);
		return nok(code);
	}

	function inside(code: Code): State | undefined {
		if (code === codes.eof) return atEnd(code);
		if (markdownLineEnding(code)) {
			effects.exit("playmdBindingData");
			return lineEnding(code);
		}
		effects.consume(code);
		return code === codes.rightCurlyBrace ? close : inside;
	}

	function lineEnding(code: Code): State | undefined {
		effects.enter(types.lineEnding);
		effects.consume(code);
		effects.exit(types.lineEnding);
		return lineStart;
	}

	function lineStart(code: Code): State | undefined {
		if (code === codes.eof) return atEnd(code);
		if (markdownLineEnding(code)) return lineEnding(code);
		effects.enter("playmdBindingData");
		return inside(code);
	}

	function close(code: Code): State | undefined {
		if (code !== codes.rightCurlyBrace) return inside(code);
		effects.consume(code);
		effects.exit("playmdBindingData");
		effects.exit("playmdBinding");
		return ok;
	}
}

const binding: Construct = {
	name: "playmdBinding",
	tokenize: tokenizeBinding,
	// Asked before a `{` ends the text beside it: each failed attempt splits that text, and
	// micromark joins the pieces again in a time that grows with the square of their number.
	previous() {
		return !withoutCloser.has(this);
	},
};

export const bindingSyntax: Extension = { text: { [codes.leftCurlyBrace]: binding } };

export const bindingFromMarkdown: FromMarkdownExtension = {
	enter: {
		playmdBinding(this: CompileContext, token: Token) {
			this.enter({ type: "playmdBinding", value: this.sliceSerialize(token) }, token);
		},
	},
	exit: {
		playmdBinding(this: CompileContext, token: Token) {
			this.exit(token);
		},
	},
};
