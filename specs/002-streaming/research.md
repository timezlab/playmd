# Research: Streaming

Phase 0 of [plan.md](plan.md). Each item: the finding, the decision, the alternatives. Sources
were read on 2026-12-09 unless a date is given.

Sources:

- Streamdown 2.8.1, `vercel/streamdown` at `5b84342` (2026-12-08): `packages/streamdown/index.tsx`,
  `lib/parse-blocks.tsx`, `lib/stream-repair.ts`, `lib/block-incomplete-context.ts` [verified].
- react.dev pages `useDeferredValue`, `memo`, `Activity`, React Compiler introduction
  [verified]; `useTransition` [single source] (about 76% read verbatim).
- npm registry metadata and tarballs of `marked` 18.4.0, `remend` 1.5.1,
  `mdast-util-directive` 3.2.1, `micromark-extension-directive` 4.0.0,
  `micromark-extension-highlight-mark` 1.2.0 [verified].
- [spike S0](../../docs/reference/spike-s0.md), questions 6 and 10 [verified]. The question 10
  prototype is not in this repo, so this slice writes the splitter and the relaxed constructs
  again from the rules recorded there and in ADR 0007's amendment.
- Measurements on this machine (Node 24.23.0, jsdom 31, React 19.3.1), recorded in the spec's
  Assumptions.

## R1. Dependencies

**Finding.**

| Package | Version | Published | License | Runtime deps | Install script | OSV |
|---|---|---|---|---|---|---|
| `marked` | 18.4.0 | 2026-11-30 | MIT | none | none | none |
| `remend` | 1.5.1 | 2026-11-24 | Apache-2.0 | none | none | none |
| `mdast-util-directive` | 3.2.1 | 2026-11-20 | MIT | 9, of which `parse-entities`, `stringify-entities`, `ccount` are new to the lockfile | none | none |

`marked` 18.4.1 was published 2026-12-08, 28 hours before this check: past the 24-hour floor,
but S0 tested 18.4.0 and 18.4.1 brings nothing this slice needs. `marked`'s `lib/marked.d.ts`
names no DOM type and `lib/marked.esm.js` does not use `document` or `window` [verified], so
it builds under core's `lib: ["es2024"]` (rule 1). `marked.esm.js` is 56,581 bytes; its
lexer is a class and will not tree-shake much.

The two copied extensions (R2) import `micromark-factory-space`, `micromark-factory-whitespace`,
`micromark-util-character`, `micromark-util-symbol`, `micromark-util-types`,
`micromark-util-chunked`, `micromark-util-classify-character` and `micromark-util-resolve-all`.
All are already in the lockfile through `remark-parse` and `remark-gfm`; OSV has no advisory for
the locked versions.

**Decision.** `marked` 18.4.0, `remend` 1.5.1 and `mdast-util-directive` 3.2.1 become runtime
dependencies of `@playmd/core`, pinned exactly, as are the eight `micromark-*` packages at their
lockfile versions. Every new lockfile entry is checked against OSV after the install, as in S1.

**Alternatives.** Port `remend`: not needed, S0 question 6 found its API fit. Write our own
block lexer instead of `marked`: rejected by ADR 0002; `marked` is what Streamdown uses and what
S0 tested.

## R2. The syntax extension: copied, not depended on

**Finding.** `micromark-extension-directive` 4.0.0 ships `dev/lib/*.js` with readable
`micromark-util-symbol` names and `devlop` assertions, and `lib/*.js` with both compiled away.
Its container tokenizer requires a name, matches the closer to the opener's length, and allows a
line prefix (indent). `micromark-extension-highlight-mark` 1.2.0 imports `uvu/assert` at run
time (ADR 0007 amendment) [verified].

**Decision.** Port to TypeScript in `packages/core/src/syntax/`, each file with its MIT header:
from the directive extension's `dev/lib`, the container construct, the text construct (as the
span), `factory-attributes`, `factory-label` and `factory-name`; from highlight-mark, its
`lib/index.js` without the `uvu/assert` import. `devlop` assertions are dropped. The changes,
from ADR 0007 and its amendment:

- The opener needs no name: `::: {.a}` and `::: a` both open; whitespace after the colons is
  allowed.
- Any closer of three or more colons closes the innermost open container.
- **Column 0 only.** The opener and the closer start at column 1 of the line with no line
  prefix and no container prefix, so `> ::: x` and `- ::: x` are text. This is the strict
  reading of "fences start in column 0", and it means every container is a top-level region the
  splitter sees, which closes the nesting cost of S0 item 4 inside lists and quotes too.
- `factory-name` treats a tab as white space (S0 item 1).
- No leaf (`::name`) and no `:name[x]` text directive is registered (S8 decides).

`mdast-util-directive` 3.2.1 is used as it is: its `directiveFromMarkdown()` builds
`containerDirective` and `textDirective` nodes from the token names the ported constructs keep.
The `==` mdast handler is ours (ADR 0007 amendment): a `highlight` node.

**Alternatives.** Depend on both packages and patch with a wrapper: rejected, the relaxed rules
change the tokenizer itself, and highlight-mark ships a test library.

## R3. How a plugin switches the syntax on

**Finding.** ADR 0002 gives `<Markdown>` a `plugins` prop for the playmd `Plugin` list. S1
kept react-markdown's removed-prop error for `plugins` ("use `remarkPlugins` instead") and
planned to free the name in S3 (S1 research R3). The S1 parity suite has no case on that error.

**Decision.** S2 adds the prop, because S2 is the first slice where a plugin does something.
`Plugin` gains `syntax?: boolean`; the syntax is on when any plugin in `plugins` sets it. One
switch for all three forms (containers, spans, `==`), as ADR 0007 describes one extension. The
`plugins` entry leaves the removed-prop list; an entry that is not a `Plugin` object (a function
or a `[plugin, options]` tuple, as react-markdown 5 accepted) throws "`plugins` takes playmd
plugins; pass remark plugins in `remarkPlugins`". Recorded on the differences page.

**Alternatives.** A separate prop (`syntax`): rejected, ADR 0007 says plugins switch it on.
One switch per form: deferred until a plugin needs only part of it.

## R4. The splitter

**Finding.** Streamdown lexes with `new Lexer({ gfm: true }).blockTokens(text)`, which skips
inline tokenizing, and folds `space` tokens into the block before them (marked 18 emits them
separately) [verified]. It keeps blocks together across blank lines inside raw HTML and `$$`
math. A block is final only when it ends with a blank line and another block follows; the last
two blocks stay mutable, because `#` after a paragraph ends it while `#x` continues it
[verified]. Splitting cost in our measurement is small next to parsing (0.09 ms for 80 KB with a
naive splitter).

**Decision.** `splitBlocks(text, { syntax })` in core, in two passes:

1. A line scanner walks the normalized text. It tracks fenced code at column 0 to 3 (CommonMark
   rules: three or more backticks or tildes, a closer of the same character at least as long)
   and, when the syntax is on, containers: a line that starts with `:::` at column 0 is passed
   to the ported container tokenizer (R2), and only its answer opens a container (S0 rule 1). A
   line with no line ending is not classified (S0 rule 3). It emits top-level regions: a
   container from opener to closer, or a run of other text. A container deeper than 8 levels
   is flagged `tooDeep`.
2. Each run of other text goes through `marked`'s `blockTokens`, with `space` tokens folded
   into the block before. Each container region is one block.

The scanner also reports whether the text holds a link reference definition (`marked`'s
`lexer.tokens.links` is not empty) or a footnote (`[^label]`), for R6. The whole text is split
again on each update; reuse of the stable prefix (Streamdown's cache) is added only if SC-007
fails without it. Raw HTML blocks are not merged across blank lines: raw HTML renders as text
unless the consumer adds `rehype-raw`, and that case is listed as a known difference.

A block is `closed` when it is not the last block, or when it is the last, ends with a blank
line, and holds no open fence or container. While streaming, the last block is the one repaired
(R5).

**Alternatives.** Run only the line scanner and cut at blank lines: rejected, it would cut a
list or a table between items. Cache and lex only the tail: deferred to measurement.

## R5. Repair with `remend`

**Finding.** `remend(text, options)`; options include `linkMode`, `images`, `katex`,
`inlineKatex`, `htmlTags`, `setextHeadings`, `comparisonOperators`, `singleTilde`, and
`handlers: { name, handle(text), priority }[]` [verified]. `images` completes `![alt](url` to
the URL `streamdown:incomplete-image`; `links` with `linkMode: "protocol"` to
`streamdown:incomplete-link`. `katex` closes `$$` and is on by default.

**Decision.** `repairBlock(text, { syntax })` in core calls `remend` with
`linkMode: "text-only"`, `katex: false` and `inlineKatex: false` (no math until S3), and, when
the syntax is on, one handler that appends `==` when the count of `==` outside code is odd. It
runs on the last block only, only while streaming, and never on the consumer's string (FR-011).
The `streamdown:` image URL is not a safe protocol, so `defaultUrlTransform` and
`remoteImagesUrlTransform` already drop it; a test pins that. Streamdown repairs the text
before it splits, partly so that a half-typed list item is not read as a setext underline;
here the split comes first (ADR 0008 stage 2) and `remend`'s `setextHeadings` handles that case
inside the last block. A test streams the fixtures and checks that a list never shows a
heading on any prefix.

## R6. When the text is one block (FR-003a, FR-016)

**Decision.** In both modes, a `tooDeep` container is cut out of the text and rendered with the
syntax off for that block, so its `:::` lines show as text and its inner markdown still renders.
The rest of the text is then:

- not streaming: parsed whole, as in S1 (FR-001). With no `tooDeep` container, this is one
  parse of the whole text, exactly S1's path plus the syntax when it is on.
- streaming, with a definition or footnote found by the splitter: parsed whole, one block.
- streaming otherwise: one block per split block.

**Alternatives.** Option B of the clarification (collect definitions across blocks): rejected
by the user for option D. Refusing the 9th level inside the tokenizer: rejected, the inner
closers would then close outer containers early and change the tree.

## R7. Carrying the incomplete signal (FR-019, FR-020)

**Finding.** With the `react-server` condition, React 19.3.1 exports `memo`, `useMemo` and
`cache`, but `createContext` and `useContext` are `undefined` (checked). Streamdown uses a
context and a hook (`useIsCodeFenceIncomplete`), which works because its whole entry is
`"use client"` [verified]. `memo` does not stop a re-render caused by a context the component
reads (react.dev `memo`) [verified].

**Decision.** A `"use client"` module `block-context.ts` creates the context and exports
`useIsIncomplete(): boolean`, default `false`. The streaming renderer is also a `"use client"`
module (`streaming-markdown.tsx`) that wraps each block in a provider whose value is that
block's boolean. `Markdown` itself stays server-safe: with `isStreaming` it renders the
streaming component, a client reference in a server build. A server component that passes
`isStreaming` gets React's error for function props crossing to the client; streaming is a
client-side use (spec Assumptions) and this is documented. The value is a boolean per block, so
a provider change re-renders only that block. Default elements never receive it (FR-020).

**Alternatives.** Mark the hast nodes and read them from `node`: rejected, the flag changes without
the text, and the block memo compares text and flag, not nodes. Wrap each custom component to add a prop:
rejected, a flag flip would change the component type and remount the subtree.

## R8. Memo and equal props (FR-022, FR-023, FR-027)

**Finding.** `memo` compares props with `Object.is` unless given `arePropsEqual`, which "must
compare every prop, including functions" and should avoid deep comparison of unknown depth;
`memo` is "completely useless" if props are always new objects (react.dev `memo`) [verified].
Streamdown's `Block` comparator checks `content`, `index`, `isIncomplete`, `components`
(through `sameComponents`) and plugin arrays by reference; `Streamdown` itself is wrapped in
`memo` [verified]. The React Compiler memoizes components and hooks only, not a parse function
called in render (react.dev, Compiler introduction) [verified].

**Decision.** One function, `sameOptions(previous, next)` in `packages/react/src/same-options.ts`:

- `children`, `skipHtml`, `unwrapDisallowed`, `isStreaming`, `allowElement`, `urlTransform`:
  `Object.is`.
- `components`, `remarkRehypeOptions`: same keys, each value `Object.is`.
- `remarkPlugins`, `rehypePlugins`, `plugins`, `allowedElements`, `disallowedElements`: same
  length; each entry `Object.is`, or, for a `[plugin, options]` tuple, the plugin `Object.is`
  and the options object one level deep with `Object.is` values.

Used three times: `Markdown` renders `MarkdownMemo = memo(MarkdownView, sameOptions)` so
`Markdown` stays a plain function (FR-027); each block is `memo(BlockView, sameBlockProps)` with
the block's text, its boolean, and the shared options compared by `sameOptions`; `MarkdownHooks`
keeps the last equal options (state set during render) and reuses its processor and skips its
effect when `sameOptions` holds. Inline `allowElement` or `urlTransform` arrows still re-render: documented.

No parse cache is kept (amended during implementation, T019): a block re-renders only when its
text, its flag or the shared options change. The flag flips once per block, when the stream
ends, so each block is parsed once more then; that cost is one whole-document parse at the end
of a stream, which S1 pays on every update.

**Alternatives.** `useDeferredValue` or `useTransition`: rejected (spec Assumptions; Streamdown
removed its transition path for starvation). A module-level cache: rejected, two `<Markdown>`
with different plugins would share entries unless the key held the plugins.

## R9. Tests

**Decision.**

- **Every prefix** (SC-001): a fixture with a code fence, a `:::` container and a table; for each
  prefix, `splitBlocks` joined equals the prefix, `repairBlock` and the render do not throw.
- **Render counting** (SC-002): a custom `p` component counts renders by text; 20+ blocks.
- **Parse counting** (SC-009): a remark plugin in `remarkPlugins` counts transformer calls.
- **Draw and execute** (SC-003): a test plugin with `syntax: true` and a component for `pre` that
  calls `draw()` and `execute()` in an effect only when `useIsIncomplete()` is false.
- **Fuzz** (SC-005): a seeded generator (mulberry32) of 6,000 documents from S0's ingredients
  (divs, bad openers, fences holding `:::`, 4-space code, stray closers); the splitter's
  top-level containers against the parser's top-level `containerDirective` nodes, by start
  line; documents with a raw HTML block line are skipped and counted.
- **Plain markdown unchanged** (SC-004): the fixture rendered with no plugin equals S1's output;
  the 87 parity cases run unchanged.
- **Timing** (SC-007): a script, `pnpm --filter @playmd/react measure:render`, prints the
  per-update median for the 20 KB fixture and the long-block cases; its numbers go to
  `docs/reference/`. Not a CI assertion, since timing varies by machine.

## R10. Size

**Decision.** The existing `measure:bundle` entry adds `isStreaming` and a syntax plugin so the
new code is reachable; the growth over 165,238 B minified and 41,071 B gzip is recorded in
`docs/reference/bundle-baseline.md` (FR-026, SC-008).

## Open items carried to later slices

- Merging raw HTML blocks across blank lines while streaming (Streamdown does) if a consumer
  with `rehype-raw` needs it.
- Reusing the stable prefix of the split, grouping finished blocks, parsing in a worker: only on
  measured need (spec Assumptions).
- `isStreaming` on `MarkdownAsync` and `MarkdownHooks`: async plugins and streaming have no
  consumer yet.
