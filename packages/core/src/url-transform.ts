// Ported from react-markdown 10.1.0, lib/index.js at commit f9ca66e
// (https://github.com/remarkjs/react-markdown): `defaultUrlTransform` and `safeProtocol`, here
// `remoteImagesUrlTransform`. Changes: the protocol test is split out so playmd's
// `defaultUrlTransform` can add its remote-image rule.
//
// The MIT License (MIT)
//
// Copyright (c) Espen Hovlandsdal
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.

import type { Element } from "hast";

const safeProtocol = /^(?:https?|ircs?|mailto|xmpp)$/i;
const remoteProtocol = /^https?$/i;

/**
 * react-markdown's default, unchanged: keep the protocols `http`, `https`, `irc`, `ircs`,
 * `mailto` and `xmpp`, and URLs relative to the current one; empty the rest. Pass it as
 * `urlTransform` to allow remote images.
 */
export function remoteImagesUrlTransform(
	value: string,
	_key: string,
	_node: Readonly<Element>,
): string {
	const protocol = protocolOf(value);
	return protocol === undefined || safeProtocol.test(protocol) ? value : "";
}

/**
 * playmd's default: `remoteImagesUrlTransform`, and an image whose `src` points to another
 * origin (`http:`, `https:` or `//`) loses its `src`, so rendering a document does not
 * fetch from a host the document chose (FR-008a). `undefined` removes the attribute; React 19
 * would drop `src=""` anyway, with a console error.
 */
export function defaultUrlTransform(
	value: string,
	key: string,
	node: Readonly<Element>,
): string | undefined {
	if (key === "src" && node.tagName === "img" && isRemote(value)) {
		return undefined;
	}
	return remoteImagesUrlTransform(value, key, node);
}

function isRemote(value: string): boolean {
	if (value.startsWith("//")) return true;
	const protocol = protocolOf(value);
	return protocol !== undefined && remoteProtocol.test(protocol);
}

/** The protocol of `value`, or `undefined` when the URL is relative. */
function protocolOf(value: string): string | undefined {
	// Same as micromark-util-sanitize-uri at 929275e, without the `encode` part.
	const colon = value.indexOf(":");
	const questionMark = value.indexOf("?");
	const numberSign = value.indexOf("#");
	const slash = value.indexOf("/");

	if (
		// If there is no protocol, it is relative.
		colon === -1 ||
		// If the first colon is after a `?`, `#`, or `/`, it is not a protocol.
		(slash !== -1 && colon > slash) ||
		(questionMark !== -1 && colon > questionMark) ||
		(numberSign !== -1 && colon > numberSign)
	) {
		return undefined;
	}
	return value.slice(0, colon);
}
