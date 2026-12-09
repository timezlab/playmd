// A footnote reference `[^label]` or definition `[^label]:`. The label is word characters and
// `-`, at most 200 of them (data-model.md, SplitResult.hasDefinitions); the bound keeps the
// pattern linear.
const footnotePattern = /\[\^[\w-]{1,200}\]/;

/**
 * Whether the text holds a footnote. Link reference definitions come from `marked`'s lexer,
 * which knows where code is; a footnote in code only makes the text one block, which is still
 * correct output (FR-003a).
 */
export function hasFootnote(text: string): boolean {
	return footnotePattern.test(text);
}
