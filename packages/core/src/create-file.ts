// Ported from react-markdown 10.1.0, lib/index.js at commit f9ca66e
// (https://github.com/remarkjs/react-markdown): `createFile`. Changes: stage 0 line-ending
// normalization (ADR 0008), and a plain `Error` in place of `devlop`'s `unreachable`.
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

import { VFile } from "vfile";
import type { CoreOptions } from "./types.js";

/**
 * Stage 0, then a file for unified. `null` and `undefined` mean no text; any other value that
 * is not a string is a programming error in the caller, so it throws (ADR 0008, amendment of
 * 2026-12-09).
 */
export function createFile(options: Readonly<CoreOptions>): VFile {
	const children: unknown = options.children ?? "";
	if (typeof children !== "string") {
		throw new Error(
			`Unexpected value \`${String(children)}\` for \`children\` prop, expected \`string\``,
		);
	}
	// Assigned, not passed to the constructor: `new VFile("")` leaves `value` undefined.
	const file = new VFile();
	file.value = normalizeLineEndings(children);
	return file;
}

/** Stage 0: `\r\n` and a lone `\r` become `\n`. */
export function normalizeLineEndings(text: string): string {
	return text.replace(/\r\n?/g, "\n");
}
