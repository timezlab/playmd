# Feature Specification: Streaming

**Feature Branch**: `002-streaming` (work happens on `main`, per `AGENTS.md`)

**Created**: 2026-12-09

**Status**: Draft

**Input**: User description: "S2 streaming: roadmap slice S2 in docs/product/roadmap.md. Scope:
(1) the micromark extension for Pandoc fenced divs and bracketed spans in packages/core (ADR 0007
and its 2026-12-08 amendment: fences in column 0, the splitter asks the tokenizer what an opener
is, a fence line counts only when its line has ended, divs deeper than 8 levels flagged tooDeep
and not parsed), started from micromark-extension-directive 4.0.0 with license headers kept, plus
the copied micromark-extension-highlight-mark 1.2.0 for ==text== drawn as <mark>; off by default
so plain markdown with ::: lines, [x]{.y} and ==x== renders unchanged; (2) a block splitter on
marked's lexer that knows fenced divs, after line endings are normalized; (3) remend on the open
block only (linkMode text-only, a handler for ==; it does not close fences); (4) per-block memo in
@playmd/react so appending text re-renders only the last block; (5) an isStreaming prop and an
isIncomplete signal per block, so nothing executes or draws an engine while a block is incomplete
(AGENTS.md rule 3). Spike S0 questions 6 and 10 hold the measured behaviour. Out of scope: visual
plugins, posters, sanitizeSvg (S3); execution (S5+). Done when: the roadmap S2 Done-when lines
hold."

## Context

S1 made `<Markdown>` a drop-in for react-markdown on finished text. A chat answer is not
finished text: it arrives a few characters at a time, and at almost every moment it ends in the
middle of something: a bold run, a link, a code fence, a container. Re-parsing the whole answer
on every update costs time that grows with its length, and a half-typed construct can show as
broken markup or, worse, start work (draw a diagram, run a cell) from a block that is not done.

This slice gives the consumers of S1 (developers rendering markdown in React) a way to say "this
text is still arriving", and gives the authors of later plugins (S3 diagrams, S5 code cells) a
signal they can trust: "this block is not finished; do not draw or run it". It also adds the
container, span and highlight syntax of [ADR 0007](../../docs/decisions/0007-pandoc-attribute-syntax-for-containers-spans-highlight.md),
because the splitter must know where a container ends, and that syntax stays off unless a plugin
asks for it.

The measured behaviour this spec relies on comes from the S0 spike, questions 6 (`remend`) and 10
(the parser and the splitter) ([spike S0](../../docs/reference/spike-s0.md)) [verified].

## Clarifications

### Session 2026-12-09

- Q: When the text is not streaming, is it rendered block by block or as one document? → A:
  option D. While streaming, the text is cut into blocks, except that a text holding a link
  reference definition or a footnote is kept as one block, so references always resolve (the
  approach of Streamdown 2.8.1, `lib/parse-blocks.tsx` [verified]). Without the streaming mark,
  the whole document is parsed as one, as in S1.
- Q: Which render optimizations are in scope? → A: per-block memo that survives props passed as
  new but equal objects (FR-023), no re-parse when `Markdown` or `MarkdownHooks` re-renders with
  equal props (FR-027, SC-009), and a per-update budget (SC-007). Not in scope: deferring with
  `useDeferredValue` or `useTransition`, grouping finished blocks, parsing in a worker. The
  measurements behind this are under Assumptions.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A streamed answer renders without breaking (Priority: P1)

A developer passes a chat answer to `<Markdown>` as it arrives and marks it as streaming. At every
moment the page shows readable output: a half-typed `**bold` shows as bold, a half-typed link
shows as its text, an open code fence shows as a code block that grows, and nothing throws. When
the stream ends, the developer clears the streaming mark and the page shows the final answer.

**Why this priority**: This is the reason the slice exists ([playmd](../../docs/product/playmd.md)
goal 6, "a half-streamed chat answer never executes and never throws"). Without it a consumer
cannot use playmd for chat at all.

**Independent Test**: Render every prefix of a fixture document (one prefix per character) with
the streaming mark on, then the full text with it off. No render throws, and the last render
equals the render of the same text with no streaming at all.

**Acceptance Scenarios**:

1. **Given** a document holding a code fence, a `:::` container and a table, **When** it is split
   and rendered at every character, **Then** no prefix throws, and the blocks of each prefix
   joined together equal that prefix exactly.
2. **Given** streaming text that ends in `**bo`, **When** it renders, **Then** `bo` shows in bold,
   and the source text is not changed.
3. **Given** streaming text that ends in `[wor`, **When** it renders, **Then** `wor` shows as plain
   text, with no link and no made-up link target.
4. **Given** streaming text that ends inside an open code fence, **When** it renders, **Then** the
   code shown so far is in a code block, and the block is marked incomplete.
5. **Given** a finished stream, **When** the streaming mark is cleared, **Then** the output equals
   the output of the same text rendered without streaming.

---

### User Story 2 - Appending text re-renders only the end (Priority: P1)

A developer streams a long answer of many paragraphs. Each update appends a few characters.
Earlier paragraphs are not parsed again and their components do not render again; only the block
that is still growing does.

**Why this priority**: Without it the cost of each update grows with the length of the answer, so
a long answer slows down as it arrives ([ADR 0002](../../docs/decisions/0002-unified-core-react-markdown-compatible.md),
"a long streamed answer re-renders one block per update").

**Independent Test**: A render-counting test streams a document of at least 20 blocks one
character at a time and counts renders per block.

**Acceptance Scenarios**:

1. **Given** a streamed document of 20 finished blocks and one open block, **When** a character is
   appended to the open block, **Then** only the open block renders again.
2. **Given** a streamed document, **When** the appended text starts a new block, **Then** at most
   the block that just closed and the new block render; no earlier block renders.

---

### User Story 3 - Nothing draws or runs from an incomplete block (Priority: P1)

A plugin author (S3 diagrams, S5 code cells) writes a component for a block kind. The component
learns, for its block, whether the block is incomplete, and draws or runs nothing while it is.
A block is incomplete while its fence or container is still open, and while the stream that
carries it is still running.

**Why this priority**: This is `AGENTS.md` rule 3 and the safety promise of goal 6. Later slices
build on this signal, so it must exist and be proven before any engine or kernel does.

**Independent Test**: A test plugin whose component calls a counting `draw` and a counting
`execute` when its block is complete. Streaming a document one character at a time leaves both
counts at zero until the streaming mark is cleared.

**Acceptance Scenarios**:

1. **Given** a block whose fence is open, **When** it renders, **Then** it is marked incomplete.
2. **Given** a block whose fence closed but the stream is still running, **When** it renders,
   **Then** it is marked incomplete.
3. **Given** a closing fence line that has not ended yet (no line ending after it), **When** it
   renders, **Then** the block is still incomplete.
4. **Given** the stream ends and the block is closed, **When** it renders, **Then** it is complete,
   and the test plugin's `draw` and `execute` are each called once.
5. **Given** the whole streamed fixture, **When** it is streamed one character at a time, **Then**
   no call to `draw` or `execute` happens while the streaming mark is on.

---

### User Story 4 - Containers, spans and highlight, on request (Priority: P2)

A plugin author whose plugin needs containers (S3 columns, S7 notebooks) or spans (S3 ink)
switches the syntax on. The document can then hold `::: {.kind}` ... `:::` containers that nest,
`[text]{.red}` spans and `==text==` highlight. A consumer who switches nothing on sees no change
from S1: those lines stay literal text, exactly as react-markdown shows them.

**Why this priority**: The splitter needs to know where a container ends, so the syntax must exist
in this slice. Its visible use comes with S3's plugins, so it ranks below the streaming stories.

**Independent Test**: Render a fixture of containers, spans and highlight with a test plugin that
switches the syntax on, and the same fixture with nothing switched on; compare each with the
expected output.

**Acceptance Scenarios**:

1. **Given** no plugin switches the syntax on, **When** a document with `:::` lines, `[x]{.y}` and
   `==x==` renders, **Then** the output equals S1's output for it, character for character.
2. **Given** the syntax is on, **When** `::: {.box}` ... `:::` renders, **Then** it is one
   container holding the blocks between the fences, and its block kind is `box`.
3. **Given** the syntax is on, **When** `::: box` renders, **Then** it is the same container as
   `::: {.box}`.
4. **Given** the syntax is on, **When** `:::: outer` holds `::: inner` ... `:::` and then `::::`,
   **Then** the inner container nests inside the outer one.
5. **Given** the syntax is on, **When** a `:::` line is indented by one to three spaces, **Then**
   it is text, not a fence.
6. **Given** the syntax is on, **When** a `:::` line is inside a code fence, **Then** it is code.
7. **Given** the syntax is on, **When** `==marked==` renders, **Then** it is a `mark` element.
8. **Given** the syntax is on, **When** `[word]{.red .bg-green .zzz #id style="x" onclick="y"}`
   renders, **Then** it is a span that keeps only the classes `red` and `bg-green`; the other
   class, the id, the style and the event attribute are dropped.
9. **Given** the syntax is on, **When** containers nest deeper than 8 levels, **Then** the
   outermost such container is flagged too deep, is not parsed, and shows as text.

---

### User Story 5 - The splitter and the parser agree (Priority: P2)

A maintainer changes the splitter or the parser. A fuzz test generates random documents and
checks that the splitter finds the same top-level containers as the parser, so a disagreement
cannot make a container swallow the rest of a document.

**Why this priority**: The S0 prototype found that a hand-written opener pattern disagreed with
the parser on 473 of 30,000 random lines, and a disagreement makes one container swallow the rest
of the document ([ADR 0007](../../docs/decisions/0007-pandoc-attribute-syntax-for-containers-spans-highlight.md),
amendment). The test keeps the two in step from now on.

**Independent Test**: The fuzz test itself, run in the normal test suite with a fixed seed.

**Acceptance Scenarios**:

1. **Given** 6,000 random documents with containers, bad openers, code fences, indented code and
   stray closers, **When** each is split and parsed, **Then** the top-level containers match in
   every document that holds no raw HTML block line.
2. **Given** a document with `\r\n` or `\r` line endings, **When** it is split, **Then** line
   endings are normalized to `\n` first, and the blocks joined equal the normalized text.

### Edge Cases

- **Empty text, or only white space**: no block, no error.
- **Text that ends in the middle of a fence opener** (`` ``` `` or `:::` with no line ending):
  the last line is not classified yet; it stays part of the open block and may still become an
  opener.
- **A closing fence still being typed** (`:::` with no line ending): the container stays open
  and incomplete.
- **A container never closed when the stream ends**: it closes at the end of the document, the
  way a block quote does and as Djot does (ADR 0007) [verified]; it is then complete.
- **A stray closer** (`:::` with no open container): text, as the parser reads it.
- **A raw HTML block line (`<div>`) before `:::` lines**: a whole-document parse reads the `:::`
  lines as text, the splitter opens a container; the splitter's reading wins while streaming.
  This is a known difference, listed in `docs/reference/` (S0 question 10, item 5).
- **`remend` closing a half-typed attribute list** (`[a _b]{.red` becomes `[a _b]{.red_`): the
  text shows literally until the real `}` arrives; the tree is never broken.
- **4,000 unclosed `[` in one paragraph**: renders without blow-up (S0 measured 17 to 22 ms).
- **The streaming mark flips from on to off with no new text**: every block becomes complete and
  renders once more; nothing else changes.
- **Text replaced, not appended** (a consumer edits earlier text): blocks whose text changed
  render again; the result equals a fresh render.
- **A link reference definition or footnote anywhere in the text**: the text is one block while
  streaming (FR-003a), so the reference resolves as in a whole-document parse; such a text gets
  no per-block memo.
- **A line that changes the block before it**: a lone `#` after a paragraph is a heading that ends
  it, while `#x` continues it; `2` after a list continues an item, while `2.` is a new one. Such a
  block is not finished yet (FR-006).
- **One very long open block** (a list of hundreds of items, a paragraph of tens of KB): memo
  cannot help, since that block is parsed again on every update; its cost is measured and
  recorded (SC-007), not bounded.

## Requirements *(mandatory)*

### Functional Requirements

**Streaming input**

- **FR-001**: `<Markdown>` MUST accept a streaming mark (`isStreaming`, per ADR 0002). Without
  it, or with it false, the result MUST equal S1's result for the same text and props, so the
  ported react-markdown suite still passes unchanged.
- **FR-002**: Before splitting, line endings MUST be normalized to `\n` (stage 0, as S1 does).
- **FR-003**: While streaming, the text MUST be cut into blocks such that the blocks joined
  together equal the normalized text exactly, for every prefix of every document.
- **FR-003a**: While streaming, a text that holds a link reference definition or a footnote
  (reference or definition) MUST be kept as one block, so its output equals a whole-document
  parse.
- **FR-004**: A top-level fenced code block MUST be one block however many blank lines it holds.
  When the syntax of FR-012 is on, a top-level container MUST also be one block however many blank
  lines and nested blocks it holds.
- **FR-005**: A block MUST be marked closed or open. The last line of the text, if it has no line
  ending, MUST NOT be classified as a fence opener or closer yet.
- **FR-006**: A block MUST count as finished only when no text appended later can change it
  (see the edge case on lines that change the block before them). A finished block MUST keep the
  same text, and so the same output, as more text arrives after it.
- **FR-007**: Splitting MUST never throw, on any input.

**Repair**

- **FR-008**: While streaming, only the open block MUST be repaired: dangling emphasis, strong,
  strikethrough, inline code and `==` closed so they render as intended. Closed blocks MUST NOT be
  repaired.
- **FR-009**: Repair MUST turn a half-typed link into its text, with no link target that the
  author did not write.
- **FR-010**: Repair MUST NOT close a code fence and MUST NOT change `:::` lines or attribute
  lists. An open fence is reported by the block's open mark (FR-005), not by repair.
- **FR-011**: Repair MUST never throw, and MUST NOT change the text the consumer passed in; it
  changes only what is parsed for the open block.

**Containers, spans and highlight (ADR 0007)**

- **FR-012**: The syntax MUST be off by default. A playmd plugin passed to `<Markdown>` MUST be
  able to switch it on. With it off, `:::` lines, `[x]{.y}` and `==x==` MUST render exactly as in
  S1.
- **FR-013**: With the syntax on, a container MUST open with three or more colons in column 0
  followed by attributes (`{#id .class key=value}`) or by one bare word that counts as a class,
  and MUST close with a line of three or more colons and nothing else, of any length; the closer
  closes the innermost open container. Containers nest. An indented `:::` line is text.
- **FR-014**: A container's block kind MUST be its first class. Its attributes MUST be kept on
  the tree for plugins to read, and MUST NOT be copied onto the page as attributes of the
  element (no id, class, style or event attribute from the document) unless a plugin for that
  kind does so.
- **FR-015**: The splitter MUST decide whether a line opens a container by asking the same
  tokenizer the parser uses, so the two cannot disagree on an opener.
- **FR-016**: A container nested deeper than 8 levels MUST be flagged too deep, MUST NOT be
  parsed, and MUST show as text, whether streaming or not.
- **FR-017**: With the syntax on, `[text]{attributes}` MUST become a span that keeps only palette
  classes (`red`, `orange`, `yellow`, `green`, `blue`, `purple`, `gray`, and the same names with
  `bg-`), at most one colour and one background; every other class, the id, `style` and every
  other attribute MUST be dropped. `[text]` with no attributes MUST stay as S1 renders it.
- **FR-018**: With the syntax on, `==text==` MUST render as a `mark` element.

**Incomplete blocks**

- **FR-019**: Each block MUST carry an incomplete signal, true while the block is open or while
  the streaming mark is on (`AGENTS.md` rule 3).
- **FR-020**: A component given to `<Markdown>` for an element of a block MUST be able to read
  that block's incomplete signal. Elements rendered by default (no custom component) MUST NOT
  receive it as an HTML attribute.
- **FR-021**: The repository MUST have one test that streams a fixture one character at a time
  through a test plugin with counting `draw` and `execute` hooks, and shows zero calls while the
  streaming mark is on.

**Memo**

- **FR-022**: While streaming, a block whose text and incomplete signal did not change since the
  last render MUST NOT be parsed again and its elements MUST NOT render again.
- **FR-023**: FR-022 MUST hold when the consumer passes `components`, `remarkPlugins`,
  `rehypePlugins` or `plugins` as new objects or arrays on each render whose entries are the same
  (the usual inline `components={{ code: Code }}`). Entries that did change MUST make every block
  render again.
- **FR-027**: `Markdown` and `MarkdownHooks` MUST NOT parse the text again when they re-render
  with props equal under the rule of FR-023, whether streaming or not (a chat list re-renders
  every finished message on each token of the newest one). `Markdown` MUST stay a plain function
  component, as react-markdown's is, and MUST still render in a server component.

**Records**

- **FR-024**: Code copied from `micromark-extension-directive` 4.0.0 and
  `micromark-extension-highlight-mark` 1.2.0 MUST keep its license header (MIT), and both MUST be
  listed under Reused code in `docs/reference/prior-art.md` (`AGENTS.md` rule 7). The highlight
  copy MUST NOT import a test library at run time.
- **FR-025**: Every intentional difference from react-markdown or from a whole-document parse
  added by this slice (at least: the raw HTML block case) MUST be
  listed in `docs/reference/react-markdown-parity.md`.
- **FR-026**: The bundle-size baseline in `docs/reference/bundle-baseline.md` MUST be measured
  again with this slice, and the growth over S1 recorded.

### Key Entities

- **Block**: a run of the normalized text that is parsed on its own. Has its text, whether it is
  closed, whether it is too deep, and its position in the text. Blocks joined equal the text.
- **Incomplete signal**: per block, true while the block is open or the stream is running.
- **Container**: a fenced div. Has a block kind (its first class), its attributes, and the blocks
  it holds; may hold other containers.
- **Span**: a bracketed span; keeps only palette classes.
- **Syntax switch**: a flag a plugin sets to turn the container, span and highlight syntax on.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A fixture holding a code fence, a `:::` container and a table, split and rendered
  at every character (every prefix), gives zero errors, and in every prefix the blocks joined
  equal the prefix (roadmap S2, line 1).
- **SC-002**: In a render-counting test over a document of at least 20 blocks (with no link
  reference definition or footnote, see FR-003a), appending a
  character to the open block renders 1 block, and starting a new block renders at most 2
  (roadmap S2, line 2).
- **SC-003**: Streaming the fixture one character at a time through the counting test plugin
  gives 0 calls to `draw` and 0 to `execute` while the streaming mark is on, and exactly 1 of each
  per complete block after it is cleared (roadmap S2, line 3).
- **SC-004**: With nothing switched on, a document holding `:::` lines, `[x]{.y}` and `==x==`
  renders the same as S1 for it, and all 87 cases of the ported react-markdown suite still pass
  (roadmap S2, line 4).
- **SC-005**: A seeded fuzz test of 6,000 random documents finds the same top-level containers in
  the splitter and the parser in every document without a raw HTML block line; a container deeper
  than 8 levels is flagged and not parsed; text with `\r\n` splits into blocks that join to the
  normalized text (roadmap S2, line 5).
- **SC-006**: Without the streaming mark, the output for every fixture equals S1's output; with
  it, the final render after the mark is cleared equals the render without it.
- **SC-007**: For a 20 KB chat-like document (paragraphs, lists, code, tables), each update that
  appends text costs under 5 ms of rendering in the test environment, against about 57 ms for
  re-parsing the whole document. The cost of one long open block (a list of hundreds of items, a
  long paragraph) is measured and recorded in `docs/reference/`, with no limit set.
- **SC-009**: In a parse-counting test, a parent that re-renders `Markdown` 10 times with equal
  props (including inline `components` and plugin arrays) causes exactly 1 parse, and the same
  holds for `MarkdownHooks`; changing `children` or a plugin entry causes a new parse. The 87
  cases of the ported react-markdown suite still pass.
- **SC-008**: The bundle growth over the S1 baseline is measured and recorded.

## Assumptions

- **Consumers**: as in S1, developers rendering markdown in React; plus plugin authors of later
  slices. No consumer app's tests are part of "Done when" (`AGENTS.md` rule 8).
- **How the syntax is switched on**: through the `plugins` prop that ADR 0002 adds to
  `<Markdown>`; a playmd plugin declares that it needs the syntax. No real plugin exists yet, so
  the tests use a test plugin. S3's columns and ink plugins are the first real ones.
- **Rendering of an unknown container**: with no plugin for its kind, a container renders as a
  plain `div` holding its blocks, with no attributes copied from the document (FR-014). What
  `columns` or `notebook` render is decided by their slices.
- **Colours**: S2 keeps only palette classes on a span; mapping them to theme tokens
  (`EngineTheme`) is S3's ink plugin.
- **An unclosed container at the end of the stream** closes at the end of the document. ADR 0007
  left this to S2; Djot does the same (ADR 0007) [verified]; Pandoc's manual does not say.
- **Incomplete means open or streaming**: `AGENTS.md` rule 3 says "not until its fence is closed
  and the stream is done", so a block that closed while the stream still runs stays incomplete.
- **Server rendering**: without the streaming mark, `<Markdown>` still renders in a server
  component, as in S1. Streaming is a client-side use.
- **Render cost, measured on 2026-12-09** (Node 24, jsdom, the S1 pipeline with `remark-gfm`, a
  naive blank-line splitter standing in for the real one, 8 characters appended per update,
  median of 40 updates): re-parsing the whole document costs 13.9 ms at 5 KB, 56.7 ms at 20 KB and
  207.3 ms at 80 KB; with blocks and memo, 0.80, 1.17 and 3.16 ms. Parsing is most of the cost,
  about 2 ms per KB of inline text. One long open block is the remaining hot spot: an 800-item list
  (48 KB) costs 111.7 ms per update, a 25 KB paragraph 65.5 ms, a 54 KB open code fence 7.4 ms.
- **React's server build** (`react-server` condition, React 19.3.1) exports `memo`, `useMemo`
  and `cache` but not `createContext` or `useContext` (checked on 2026-12-09). Whatever carries
  the incomplete signal (FR-020) must not create a context in a module a server component imports.
- **Render optimizations left out**, with the reason:
  - Reusing one processor across renders: creating one costs about 0.04 ms (0.143 ms against
    0.102 ms to parse a short block), so it is not worth the code.
  - `useDeferredValue` and `useTransition`: react.dev says a deferred render "will restart
    the background re-render from scratch" when the value changes again [verified], so a steady
    stream can hold the text back until it ends. Streamdown removed its `useTransition` path for
    this reason (comment citing its issue #550 in `index.tsx`) [verified].
  - Grouping finished blocks into memoized chunks: 3.16 ms fell to 0.71 ms at 80 KB (1,030
    blocks), but 3 ms already fits in a frame. Revisit if documents of over 1,000 blocks matter.
  - Parsing in a worker: would cut the long-block cost, but `remarkPlugins` are functions and do
    not cross to a worker. Left to S9 (chat integration) if long blocks prove common.
  - React Compiler does not memoize work outside components and hooks [verified], so it does not
    replace a parse cache; `<Activity>` is for hidden UI and does not apply.
  - Coalescing updates (at most one render per frame) is the consumer's choice and is documented
    for S9, not built into `<Markdown>`.
- **Dependencies**: `marked` (lexer only; the S0 spike used 18.4.0), `remend` (S0: 1.5.1,
  Apache-2.0, no dependencies), and `mdast-util-directive` (reused as is). Versions are chosen in
  the plan after the supply-chain checks; S0's versions are a starting point, not a pin.
- **Not covered**: anything in a real browser or Electron (tests run in Node with jsdom, as in
  S1); HTML entities or non-Latin attribute values in spans and containers; `rehype-raw` together
  with the syntax; the leaf (`::name`) and inline (`:name[x]`) directive forms, which stay
  literal (S8 decides).
- **Out of scope**: visual plugins, posters, `sanitizeSvg` (S3); parameters (S4); execution and
  `decideRun` (S5, S6). The `draw` and `execute` of FR-021 are test doubles.
