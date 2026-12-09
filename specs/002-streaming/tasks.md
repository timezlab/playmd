---

description: "Tasks for S2: streaming"
---

# Tasks: Streaming

**Input**: Design documents from `specs/002-streaming/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/public-api.md](contracts/public-api.md),
[quickstart.md](quickstart.md)

**Tests**: Included. The roadmap's "Done when" lines are tests, and the constitution requires
logic to ship test-first. Each test task runs and fails for the right reason before the
implementation task after it.

**Organization**: Grouped by user story. US1 to US3 (P1) work with the syntax off; US4 adds the
syntax and the container part of the splitter; US5 is the fuzz test over both.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1 to US5)
- Paths are relative to the repo root

Every new package version is checked before install as in research R1: exact name, OSV,
release older than 24 hours, no install-time lifecycle script. After the install, every new
lockfile entry is queried against OSV.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Dependencies and fixtures

- [X] T001 Add to packages/core/package.json, pinned exactly: `marked` 18.4.0, `remend` 1.5.1, `mdast-util-directive` 3.2.1, and `micromark-factory-space`, `micromark-factory-whitespace`, `micromark-util-character`, `micromark-util-symbol`, `micromark-util-types`, `micromark-util-chunked`, `micromark-util-classify-character`, `micromark-util-resolve-all` at their current lockfile versions (research R1); `pnpm install`, check every new lockfile entry against OSV, and run packages/core/test/gates.test.ts to confirm core still builds under `lib: ["es2024"]`
- [X] T002 [P] Write the fixtures in packages/core/test/fixtures/streaming/: `fence-container-table.md` (a code fence holding a `:::` line, a `:::` container with two paragraphs and a nested container, a GFM table), `chat-20-blocks.md` (24 blocks: paragraphs, a list, code, a table; no definition), `chat-20kb.md` (about 20 KB, same mix), `definitions.md` (a reference link before its `[label]: url` and a footnote), `plain-syntax.md` (`:::` lines, `[x]{.y}`, `==x==` for the syntax-off check)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Types and the `plugins` option every story uses

- [X] T003 Export `normalizeLineEndings` from packages/core/src/create-file.ts and packages/core/src/index.ts (contract)
- [X] T004 Add `syntax` to `Plugin` and `plugins` to `CoreOptions` in packages/core/src/types.ts, per data-model.md `Plugin.syntax` and `CoreOptions.plugins`
- [X] T005 Write tests in packages/core/test/filter-tree.test.ts: `plugins` with a `Plugin` object no longer throws; a function or a `[fn, options]` entry throws the message of research R3 that names `remarkPlugins` (data-model.md `CoreOptions.plugins`)
- [X] T006 Remove `plugins` from the removed-prop list in packages/core/src/filter-tree.ts and add the entry check in packages/core/src/plugins.ts, called from create-processor.ts before any parse (research R3), until T005 passes
- [X] T007 [P] Add `isStreaming` to `Options` in packages/react/src/markdown.ts per data-model.md `Options.isStreaming`, and re-export the `Plugin` and `BlockKind` types from packages/react/src/index.ts

**Checkpoint**: `pnpm verify` green; the 87 parity cases unchanged.

---

## Phase 3: User Story 1 - A streamed answer renders without breaking (Priority: P1) 🎯 MVP

**Goal**: With `isStreaming`, every prefix of a document renders readable output and nothing
throws; the final render equals the non-streaming one.

**Independent Test**: quickstart step 2 with the syntax off.

### Tests for User Story 1

- [X] T008 [P] [US1] Write packages/core/test/split-blocks.test.ts for the syntax-off splitter: for every prefix of each fixture the `text` of the blocks joins to the prefix and `start` offsets chain (data-model.md `SplitResult.blocks`, `Block.text`, `Block.start`); a top-level fence is one block across blank lines; `Block.closed` per data-model.md, including a last line with no line ending never classified as a fence line; `SplitResult.hasDefinitions` true for `definitions.md` and false for `chat-20-blocks.md`; empty input gives no block; no input throws (2,000 seeded random strings)
- [X] T009 [P] [US1] Write packages/core/test/repair-block.test.ts: `**bo` closes to bold; `[wor` becomes text with no URL; `![a](ur` yields no URL that survives `defaultUrlTransform` or `remoteImagesUrlTransform`; an open code fence is unchanged; `$$x` is unchanged; `==` is unchanged with the syntax off; the input string object is not modified
- [X] T010 [P] [US1] Write packages/react/test/streaming.test.tsx, prefix cases: rendering every prefix of `fence-container-table.md` and `chat-20-blocks.md` with `isStreaming` throws nothing; `**bo` shows bold; `[wor` shows text with no `a`; an open fence shows a `pre > code` that grows; a list never renders an `h1` or `h2` on any prefix; clearing `isStreaming` gives the same HTML as rendering without it (SC-006); `definitions.md` resolves its reference and footnote on every prefix (FR-003a)

### Implementation for User Story 1

- [X] T011 [US1] Write packages/core/src/split/line-scanner.ts: walk lines, track top-level code fences at column 0 to 3 (CommonMark opener and closer rules), leave a last line with no line ending unclassified, emit regions (research R4; container tracking comes in T031)
- [X] T012 [P] [US1] Write packages/core/src/split/definitions.ts: footnote reference or definition check (label of word characters and `-`, at most 200) per data-model.md `SplitResult.hasDefinitions`
- [X] T013 [US1] Write packages/core/src/split/split-blocks.ts: `splitBlocks(text, { syntax })` using the scanner, `new Lexer({ gfm: true }).blockTokens()` per flow region, `space` tokens folded into the block before, `lexer.tokens.links` and T012 for `hasDefinitions`, `closed` per data-model.md `Block.closed`; export it and the `Block` and `SplitResult` types from packages/core/src/index.ts, until T008 passes
- [X] T014 [US1] Write packages/core/src/repair-block.ts: `repairBlock(text, { syntax })` calling `remend` with `linkMode: "text-only"`, `katex: false`, `inlineKatex: false` (research R5); export it from packages/core/src/index.ts, until T009 passes
- [X] T015 [US1] Write packages/react/src/streaming-markdown.tsx (`"use client"`): normalize, split, repair the last block, parse each block with the core pipeline and the consumer's options, one block when `hasDefinitions` (research R6), render the blocks in order keyed by index; in packages/react/src/markdown.ts render it when `isStreaming` is true and keep the S1 path otherwise (FR-001), until T010 passes

**Checkpoint**: US1 works with the syntax off; the 87 parity cases pass.

---

## Phase 4: User Story 2 - Appending text re-renders only the end (Priority: P1)

**Goal**: Unchanged blocks are not parsed or rendered again, also when props are new but equal;
`Markdown` and `MarkdownHooks` skip the parse on an equal-props re-render.

**Independent Test**: quickstart step 3.

### Tests for User Story 2

- [X] T016 [P] [US2] Write packages/react/test/same-options.test.ts for the rule in research R8 (data-model.md, Equality of options): equal when `components`, `remarkPlugins`, `rehypePlugins`, `plugins` and `remarkRehypeOptions` are new but equal, including `[plugin, { a: 1 }]` tuples rebuilt each time; not equal when `children`, any entry, a tuple option value, `allowElement` or `urlTransform` changes
- [X] T017 [P] [US2] Add counting cases to packages/react/test/streaming.test.tsx: a custom `p` counting renders by text over `chat-20-blocks.md` shows 1 block rendered per appended character and at most 2 when a block starts (SC-002), with inline `components` and plugin arrays; a counting remark plugin shows that a parent re-rendering `Markdown` 10 times with equal inline props parses once, and once more after `children` or a plugin entry changes; the same for `MarkdownHooks` (SC-009)

### Implementation for User Story 2

- [X] T018 [US2] Write packages/react/src/same-options.ts (`sameOptions`), until T016 passes
- [X] T019 [US2] In packages/react/src/streaming-markdown.tsx make each block `memo(BlockView, sameBlockProps)` over the block text, its flag and the shared options under `sameOptions`, (research R8). No per-instance parse cache: a block's flag cannot change while the streaming renderer is mounted, so memo alone gives one parse per distinct text
- [X] T020 [US2] In packages/react/src/markdown.ts keep `Markdown` a plain function that renders `memo(MarkdownView, sameOptions)` (FR-027)
- [X] T021 [US2] In packages/react/src/markdown-hooks.ts keep the last options in a ref and reuse the processor and skip the effect while `sameOptions` holds, until T017 passes
- [X] T022 [US2] Run packages/react/test/react-markdown-parity.test.tsx: the 87 cases pass unchanged

**Checkpoint**: US1 and US2 pass; render and parse counts as specified.

---

## Phase 5: User Story 3 - Nothing draws or runs from an incomplete block (Priority: P1)

**Goal**: `useIsIncomplete()` gives each block's signal; nothing draws or runs while streaming.

**Independent Test**: quickstart step 4.

### Tests for User Story 3

- [X] T023 [P] [US3] Add to packages/react/test/streaming.test.tsx: a test plugin and a `pre` component that call counting `draw()` and `execute()` in an effect only when `useIsIncomplete()` is false; streaming `fence-container-table.md` one character at a time gives 0 calls while `isStreaming` is true, then 1 of each per code block after it is cleared (FR-021, SC-003); `useIsIncomplete()` is false in a render without `isStreaming`; no default element carries an `isincomplete` or similar attribute (FR-020); a closing fence with no line ending leaves the block incomplete (data-model.md, Incomplete signal)
- [X] T024 [P] [US3] Add a test in packages/react/test/gates.test.ts that packages/react/src/block-context.ts and packages/react/src/streaming-markdown.tsx start with `"use client"`, and that packages/react/src/markdown.ts does not import block-context.ts (research R7)

### Implementation for User Story 3

- [X] T025 [US3] Write packages/react/src/block-context.ts (`"use client"`): the context and `useIsIncomplete()`, default `false`; wrap each block in packages/react/src/streaming-markdown.tsx in a provider whose value is `isStreaming || !block.closed`; export `useIsIncomplete` from packages/react/src/index.ts, until T023 and T024 pass
- [X] T026 [US3] Update the "should expose the public api" case in packages/react/test/react-markdown-parity.test.tsx to the list in contracts/public-api.md

**Checkpoint**: all P1 stories pass; the MVP is a streaming renderer with the syntax off.

---

## Phase 6: User Story 4 - Containers, spans and highlight, on request (Priority: P2)

**Goal**: A plugin with `syntax` switches on ADR 0007's syntax; without one nothing changes.

**Independent Test**: quickstart step 5.

### Tests for User Story 4

- [X] T027 [P] [US4] Write packages/core/test/syntax.test.ts: with no plugin, `plain-syntax.md` gives S1's output; with a `syntax` plugin, `::: {.box}` and `::: box` give the same `div` whose `data.playmd.kind` is `box` and which has no properties (data-model.md, Container node); `:::: outer` holds `::: inner`; any closer of 3+ colons closes the innermost; `> ::: x`, `- ::: x` and an indented `:::` are text; `:::` inside a fence is code; an unclosed container closes at the end; `==x==` is a `mark` (data-model.md, Highlight node); `[w]{.red .bg-green .blue .zzz #i style="x" onclick="y"}` is a `span` with class `red bg-green` only (data-model.md, Span node `className`); `[w]` alone renders as in S1; `:::a<TAB>x` is text, since the tab ends the name and `x` follows it
- [X] T028 [P] [US4] Add container cases to packages/core/test/split-blocks.test.ts with the syntax on: a top-level container is one block of kind `container` across blank lines and nested blocks (data-model.md `Block.kind`); a 9-level nest is `tooDeep` (data-model.md `Block.tooDeep`); `::: {.a}}` and `:::{#i}{#i}` are judged as the parser judges them; `:::` with no line ending stays open; every prefix of `fence-container-table.md` joins and never throws (SC-001)
- [X] T029 [P] [US4] Add to packages/react/test/streaming.test.tsx: every prefix of `fence-container-table.md` with a `syntax` plugin and `isStreaming` renders without throwing; a 9-level nest renders its `:::` lines as text with and without `isStreaming` (FR-016)

### Implementation for User Story 4

- [X] T030 [P] [US4] Port `factory-attributes`, `factory-label` and `factory-name` from `micromark-extension-directive` 4.0.0 `dev/lib` to packages/core/src/syntax/ in TypeScript with the MIT header, no `devlop`, and the tab fix in `factory-name` (research R2)
- [X] T031 [US4] Port `directive-container` to packages/core/src/syntax/directive-container.ts with the MIT header and the relaxed rules of research R2 (no name needed, bare word or attributes, any closer of 3+ colons, column 1 with no line or container prefix)
- [X] T032 [P] [US4] Port `directive-text` to packages/core/src/syntax/directive-span.ts as the bracketed span `[text]{attributes}` with no name, MIT header
- [X] T033 [P] [US4] Port `micromark-extension-highlight-mark` 1.2.0 to packages/core/src/syntax/highlight.ts with its MIT header and without `uvu/assert`
- [X] T034 [US4] Write packages/core/src/syntax/remark-syntax.ts (register the micromark constructs and `directiveFromMarkdown()` and the `highlight` mdast handler) and packages/core/src/syntax/to-hast-handlers.ts (container `div` with `data.playmd`, palette `span` per data-model.md Span node `className`, `mark`); in packages/core/src/create-processor.ts add them when a plugin in `plugins` sets `syntax`, with the consumer's `remarkRehypeOptions.handlers` taking precedence, until T027 passes
- [X] T035 [US4] Extend packages/core/src/split/line-scanner.ts: when the syntax is on, a column-0 `:::` line opens a container only if the ported tokenizer accepts it; count depth; flag `tooDeep` above `MAX_CONTAINER_DEPTH`; emit container regions; export `MAX_CONTAINER_DEPTH` from packages/core/src/index.ts, until T028 passes
- [X] T036 [US4] In packages/core/src/to-hast.ts cut `tooDeep` containers out and parse them with the syntax off, the rest as research R6 says; in packages/react/src/streaming-markdown.tsx parse a `tooDeep` block with the syntax off, until T029 passes
- [X] T037 [US4] Add the `==` handler to packages/core/src/repair-block.ts when the syntax is on, with its case in packages/core/test/repair-block.test.ts (`==mar` closes to `==mar==`; inside code it does not)

**Checkpoint**: all five roadmap lines except the fuzz test hold.

---

## Phase 7: User Story 5 - The splitter and the parser agree (Priority: P2)

**Goal**: A seeded fuzz test keeps the splitter and the parser in step.

**Independent Test**: quickstart step 6.

- [X] T038 [US5] Write packages/core/test/split-fuzz.test.ts: a mulberry32 generator with a fixed seed builds 6,000 documents from S0's ingredients (containers with attributes and bare words, bad openers, closers of other lengths, fences holding `:::`, 4-space code, stray closers, blank lines, raw `<div>` lines); compare the start lines of `splitBlocks` container blocks with the top-level `containerDirective` nodes of the parse; skip and count documents with a raw HTML block line; check that `\r\n` input normalized and split joins to the normalized text (SC-005)
- [X] T039 [US5] Fix packages/core/src/split/line-scanner.ts or the ported constructs until T038 passes; each fix adds a fixed case to packages/core/test/split-blocks.test.ts (none needed: on 4,263 compared documents, 2,148 containers, starts and ends agree; the one difference found, an unterminated last line, is the rule of ADR 0007's amendment and the test now ends every document with a line ending)

**Checkpoint**: every roadmap S2 "Done when" line holds.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [X] T040 [P] Write packages/react/scripts/measure-render.mjs and the `measure:render` script in packages/react/package.json: per-update median over 40 appends of 8 characters for `chat-20kb.md`, and for an 800-item list, a 25 KB paragraph and a 54 KB open fence (SC-007)
- [X] T041 [P] Make the packages/react/scripts/bundle-entry.js reach the streaming path and the syntax; run `measure:bundle` (SC-008)
- [X] T042 Record T040 and T041 in docs/reference/bundle-baseline.md (growth over 165,238 B and 41,071 B) and a render-cost section in the same page or a new docs/reference/render-cost.md linked from docs/index.md
- [X] T043 [P] Add to docs/reference/react-markdown-parity.md: the `plugins` prop, the `useIsIncomplete` export, `isStreaming` (one block when definitions or footnotes exist; raw HTML blocks not merged; `tooDeep` containers), and the inline `allowElement`/`urlTransform` note (FR-025)
- [X] T044 [P] Add `micromark-extension-directive` 4.0.0 and `micromark-extension-highlight-mark` 1.2.0 under Reused code in docs/reference/prior-art.md, and Streamdown's block-split approach as prior art (FR-024)
- [X] T045 [P] Update docs/reference/block-format.md: column 0 means no list or quote prefix; a `tooDeep` container renders with the syntax off; an unclosed container closes at the end of the document; remove "Nothing parses it yet" for the forms S2 parses
- [X] T046 Update docs/product/roadmap.md (S2 status), AGENTS.md (status line, installed packages) and ARCHITECTURE.md (stages 1 and 2 as built, the `"use client"` split for the incomplete signal)
- [X] T047 Run `pnpm verify` and `pnpm build` and walk quickstart.md steps 1 to 7; mark tasks done

---

## Dependencies & Execution Order

- Setup (T001, T002) → Foundational (T003 to T007) → US1.
- US2 and US3 need US1's streaming component (T015); they touch different parts and can run
  one after the other in either order, but both edit streaming-markdown.tsx, so not in parallel.
- US4's ports (T030 to T034) need only Foundational and can start alongside US1; T035 needs
  T011 and T013; T036 needs T015.
- US5 needs US4 (T035).
- Polish needs every story.

## Parallel Opportunities

- T002 with T001; T007 with T003 to T006.
- In US1: T008, T009 and T010 together; T012 with T011.
- In US4: T027, T028, T029 together; T030, T032 and T033 together.
- In Polish: T040, T041, T043, T044, T045 together.

## Implementation Strategy

1. MVP: Setup, Foundational, US1, US2, US3. A consumer can stream plain markdown, with memo,
   and the rule 3 signal, with the syntax off.
2. Then US4 (the syntax and the container splitter), then US5 (fuzz) to harden it.
3. Polish: measurements and docs, then `pnpm verify` and the quickstart.
