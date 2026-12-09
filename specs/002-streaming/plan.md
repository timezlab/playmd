# Implementation Plan: Streaming

**Branch**: `002-streaming` (work on `main`, per `AGENTS.md`) | **Date**: 2026-12-09 |
**Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/002-streaming/spec.md`

## Summary

`@playmd/core` gains stage 1 (split) and stage 2 (repair) of ADR 0008, and the syntax of ADR
0007. A line scanner finds top-level code fences and `:::` containers, asking a ported
container tokenizer what an opener is; `marked`'s block lexer cuts the rest. `remend` repairs
the last block while streaming. The container, span and `==` constructs are ported from two MIT
micromark extensions into `core`, relaxed per ADR 0007's amendment, and stay off until a plugin
sets `syntax`. `@playmd/react` gains `isStreaming` and `plugins`: while streaming, each block is
a memoized component parsed once per distinct text and wrapped in a provider that
`useIsIncomplete()` reads; a text with a link definition or footnote stays one block (option
D). `Markdown` and `MarkdownHooks` skip the parse when re-rendered with equal props. Decisions
and evidence: [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 7.0.2, `strict`, ES2024 target, ESM (`nodenext`)

**Primary Dependencies**: core adds `marked` 18.4.0, `remend` 1.5.1, `mdast-util-directive`
3.2.1 and eight `micromark-*` packages already in the lockfile (research R1); react adds none

**Storage**: N/A

**Testing**: vitest 5.1.2; jsdom 31 for the React streaming tests; a seeded fuzz test in core

**Target Platform**: Node 22.22+ and modern browsers, as S1; streaming is a client-side use

**Project Type**: library (pnpm workspace, `core` and `react`)

**Performance Goals**: under 5 ms of rendering per appended update for a 20 KB chat document
in the test environment (SC-007); one parse per distinct block text; one parse per equal-props
re-render of `Markdown` and `MarkdownHooks` (SC-009)

**Constraints**: core has no React, no DOM, no `node:` import (rule 1); nothing draws or runs
from an incomplete block (rule 3); output without `isStreaming` equals S1's (FR-001); no
`createContext` in a module a server component imports (research R7)

**Scale/Scope**: about 600 lines ported from the two extensions, about 400 of our own in core
(scanner, splitter, repair, handlers), about 250 in react, tests including a 6,000-document
fuzz run

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Gate | Status | Note |
|---|---|---|
| I. Core has no DOM and no React | pass | `marked` and `remend` use no DOM and their types name none (research R1); the gate probes run on the new files. React code stays in `packages/react`. |
| II. Document text is data | pass | Output still goes through `toJsxRuntime`. Spans keep palette classes only; containers copy no attribute to the page; `remend`'s `streamdown:` URLs are dropped by both URL transforms (research R5). |
| III. Nothing runs from an incomplete block | pass, by test | `useIsIncomplete()` is `true` while `isStreaming` or the block is open (research R7); the draw-and-execute test proves zero calls while streaming (FR-021, SC-003). |
| IV. One place decides what runs | n/a | No cell runs; the test's `execute` is a double. `decideRun` arrives in S5. |
| V. The exec service stays isolated | n/a | No service. |
| VI. Reader state never enters the document | pass | Nothing is written back; caches hold parsed trees only. |
| VII. Reused code keeps its license | pass, by task | Ported files keep the MIT headers of `micromark-extension-directive` 4.0.0 and `micromark-extension-highlight-mark` 1.2.0; both are added under Reused code in `prior-art.md`. Streamdown is cited as prior art for the approach; none of its code is copied. |
| VIII. A neutral shared library | pass | No consumer is named; the syntax is switched on by any plugin; server rendering without `isStreaming` is unchanged. |
| Dependencies | pass | Three new direct packages and three new transitive ones checked on 2026-12-09: licenses MIT or Apache-2.0, no install script, no OSV advisory, newest 9 days old (research R1). New lockfile entries are checked again after the install. |
| Proposed ADR relied on | named | ADR 0002 (proposed): `isStreaming` and `plugins` props. |
| Accepted ADR contradicted | pass | ADR 0007 and its amendment: the column-0 rule is applied in its strict reading (no container inside a list or quote line, research R2), which the amendment's "an indented `:::` line is text" allows; `block-format.md` is updated to say so. ADR 0008: stage 1 and 2 as specified; a `tooDeep` block renders with the syntax off, which is how "shows as text" is met. |

Post-design re-check (after data-model and contracts): no new violation. The contract adds
`useIsIncomplete` to the export list and frees the `plugins` prop name; both are recorded
differences, not gate failures.

## Project Structure

### Documentation (this feature)

```text
specs/002-streaming/
├── spec.md
├── plan.md              # this file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   └── public-api.md    # Phase 1
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks, not created here
```

### Source Code (repository root)

```text
packages/core/
├── src/
│   ├── index.ts                    # + splitBlocks, repairBlock, normalizeLineEndings, Block types
│   ├── types.ts                    # Plugin.syntax, CoreOptions.plugins
│   ├── create-file.ts              # normalizeLineEndings exported
│   ├── create-processor.ts         # adds the syntax plugin and its handlers when on
│   ├── filter-tree.ts              # `plugins` leaves the removed-prop list; entry check
│   ├── split/
│   │   ├── line-scanner.ts         # fences, containers via the tokenizer, depth, regions
│   │   ├── split-blocks.ts         # marked blockTokens per region, space folding, closed
│   │   └── definitions.ts          # link definitions and footnotes (hasDefinitions)
│   ├── repair-block.ts             # remend wrapper, == handler
│   └── syntax/
│       ├── directive-container.ts  # ported, MIT header, relaxed (research R2)
│       ├── directive-span.ts       # ported from directive-text, MIT header
│       ├── factory-attributes.ts   # ported, MIT header
│       ├── factory-label.ts        # ported, MIT header
│       ├── factory-name.ts         # ported, MIT header, tab fix
│       ├── highlight.ts            # ported from highlight-mark, MIT header, no uvu
│       ├── remark-syntax.ts        # registers micromark + mdast extensions
│       └── to-hast-handlers.ts     # div with data.playmd, palette span, mark
└── test/
    ├── split-blocks.test.ts        # every prefix, closed, regions, definitions
    ├── split-fuzz.test.ts          # 6,000 seeded documents
    ├── repair-block.test.ts
    └── syntax.test.ts              # off by default, containers, spans, ==, tooDeep

packages/react/
├── src/
│   ├── index.ts                    # + useIsIncomplete, Plugin and BlockKind types
│   ├── markdown.ts                 # Markdown → memo(MarkdownView, sameOptions)
│   ├── markdown-hooks.ts           # equal-props reuse of processor and effect
│   ├── same-options.ts             # the equality rule (research R8)
│   ├── block-context.ts            # "use client"; context + useIsIncomplete
│   └── streaming-markdown.tsx      # "use client"; split, cache, memo blocks, providers
├── scripts/
│   ├── measure-bundle.mjs          # entry reaches the streaming path
│   └── measure-render.mjs          # new: SC-007 numbers
└── test/
    ├── react-markdown-parity.test.tsx   # public api list updated
    ├── streaming.test.tsx          # prefixes, render and parse counts, draw/execute
    └── same-options.test.ts

docs/reference/react-markdown-parity.md   # plugins prop, useIsIncomplete, streaming differences
docs/reference/bundle-baseline.md         # growth over S1
docs/reference/block-format.md            # column 0 means no list or quote prefix
docs/reference/prior-art.md               # Reused code rows; Streamdown approach
docs/product/roadmap.md, AGENTS.md, ARCHITECTURE.md   # status, stage 1 and 2 as built
```

**Structure Decision**: stages 1 and 2 and the syntax live in `core`, as ADR 0008 assigns
them, so a server, a browser and Electron split the same way. `react` holds only what needs
React: memo, the provider and the streaming component, all client-only except `Markdown`.

## Order of work

1. Install the core dependencies (research R1), checking every new lockfile entry; confirm the
   gate probes still pass with `marked` and `remend` imported in core.
2. Port the two extensions into `core/src/syntax/` with their headers; write `syntax.test.ts`
   first (off by default, containers, column 0, spans, `==`), then make it pass.
3. Write `split-blocks.test.ts` and `split-fuzz.test.ts`, then the scanner and splitter until
   they pass; then `repair-block.test.ts` and the wrapper.
4. In react, write `same-options.test.ts` and the counting tests, then `same-options.ts`, the
   `Markdown` memo and the `MarkdownHooks` change; the 87 parity cases must still pass.
5. Write `streaming.test.tsx` (prefixes, render counts, draw and execute), then
   `block-context.ts` and `streaming-markdown.tsx`.
6. Measure render cost and bundle size; write the reference pages, the Reused code rows and the
   block-format change; update roadmap, `AGENTS.md` and `ARCHITECTURE.md`. `pnpm verify` and
   `pnpm build` green locally; CI green after the user pushes.

## Complexity Tracking

No gate violation needs justifying.
