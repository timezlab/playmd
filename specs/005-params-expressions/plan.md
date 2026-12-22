# Implementation Plan: Parameters, expressions and bound blocks

**Branch**: `005-params-expressions` (work on `main`, per `AGENTS.md`) | **Date**: 2026-12-22 |
**Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/005-params-expressions/spec.md`

## Summary

S4 makes a document react to its reader without running code.

- **A small language** in `packages/plugin-params/src/expression/`. Six existing packages were compared
  first; none meets ADR 0003 (research R1). It has five named limits, all on work (R3).
- **A document pass in core** between stage 4 and stage 5. A plugin's `binder` sees every block and
  gives each bound one its content at the defaults, so a server's HTML, `toHast` and the browser
  start from the same result (R5).
- **`@playmd/plugin-params`**: `params`, `data`, `metric`, `table` and `{{ ... }}` in prose. The main
  entry has no React; `/react` adds the controls, a store per document and the URL hash (R6 to R8).
- **`chart` in `plugin-echarts`**: the static chart's rules, applied again after evaluation, with a ghost
  series, drawn one at a time (R9).
- **The docs app** gains a page with every block of the slice, driven in a real browser.

Decisions and evidence: [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 7.0.2, `strict`, ES2024 target, ESM (`nodenext`)

**Primary Dependencies**: no package that is not in the lockfile already (research R12). `plugin-params`
uses `zod/mini` 4.6.7, the `micromark-util-*` packages, `mdast-util-from-markdown` 2.1.0 and, in
`/react`, `hast-util-to-jsx-runtime` 2.3.7; peer `react` `^19`.

**Storage**: memory, and the URL hash when the consumer turns it on

**Testing**: vitest 5.1.2 (jsdom for `/react`), `pnpm test:browser`, `pnpm test:docs`

**Target Platform**: Node 22.22+, modern browsers, Next.js 16.5 App Router, Electron's renderer

**Project Type**: library (pnpm workspace) plus the private docs app

**Performance Goals**:

- A metric and a sentence follow the slider within 100 ms in 95% of moves (SC-004).
- The worst document the limits allow: 200 ms to open, 50 ms per change (R3); 1 s is the hard bound
  (SC-003).
- Stage 4b on a document with no bound block costs one walk; the S3b render cost (3.07 ms per update,
  20 KB) does not grow by more than 10%.

**Constraints**:

- Rules 1 to 3, 6 and 8 of `AGENTS.md`. `src/` of the new package has no React, DOM or `node:`;
  `src/react/` has React and the DOM, and no `node:`, `next` or other plugin.
- `markdown-only` grows by at most 1%, 3,274 bytes (SC-009).
- No existing export, kind or output changes (contract, `@playmd/core`).

**Scale/Scope** (estimates): expression language 450 lines; binder and kinds 600; `/react` 450; core 150;
`@playmd/react` 60; `chart` 200; docs page and tests on top.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Gate | Status | Note |
|---|---|---|
| I. Core has no DOM and no React | pass, by test | Stage 4b is pure and synchronous. `islands` is a type of `@playmd/react`, not of core. `plugin-params/src` is held to core's gate; only `src/react/` may import React, by a Biome override and a row in `gates.test.ts`. |
| II. Document text is data | pass, by test | Formulas are parsed and walked, names come from `Map`s (R2). Values enter as hast text. A chart's evaluated option is checked again and every picture is sealed. A test greps every `src/` for `eval` and `Function(` (FR-009), which ADR 0003 asks for and no gate checks yet. |
| III. Nothing runs from an incomplete block | pass, by test | Stage 4b does not run on incomplete text, and the streaming renderer marks every block incomplete until the stream ends. The test counts 0 evaluations and 0 draws. |
| IV. One place decides what runs | n/a | No cell runs. Formulas are the declarative tier, allowed for every source (ADR 0004). |
| V. The exec service stays isolated | n/a | No service. |
| VI. Reader state never enters the document | pass, by test | Values live in `ParamsStore` and, when turned on, the hash. The test compares the document before and after. |
| VII. Reused code keeps its license | pass | Nothing is copied: the packages of R1 were run, not ported. |
| VIII. A neutral shared library | pass | No consumer is named. The URL is off by default; `staticParamsPlugin` serves `toHast` without React. |
| Dependencies | pass, by task | None new; the lockfile comparison proves it. |
| Proposed ADRs relied on | named | 0002 (plugin shape, extended by `binder`, `bound` and `bind`), 0003 (this slice builds it; the user kept it unchanged on 2026-12-22), 0004 (its rule that the declarative tier needs no prompt). |
| Accepted ADR contradicted | pass | 0008 keeps its ten stages; the pass is a second half of stage 4 and stage 8 becomes real. Recorded as a dated amendment. 0009: unchanged, `sanitizeSvg` on every redraw. 0010: `name=`, `bind=` and `compare=` are its `key=value` form. |
| Slice "Done when" | covered | README example: scenarios 6, 14 and 15. Adversarial suite: 9. Comparison first: 1. |

Post-design re-check (after data-model and contracts): no violation. The three contract changes are
additive, and every S1 to S3b kind type-checks unchanged.

## Project Structure

### Documentation (this feature)

```text
specs/005-params-expressions/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   ├── expression-language.md
│   └── public-api.md
├── checklists/
│   └── requirements.md  # from /speckit-specify
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
packages/plugin-params/
├── package.json                  # exports "." and "./react"
├── tsconfig.json                 # src without src/react: es2024, no DOM
├── tsconfig.react.json           # src/react: DOM, jsx
├── tsconfig.test.json
├── scripts/measure-limits.mjs    # R3
├── src/
│   ├── index.ts                  # staticParamsPlugin
│   ├── params-plugin.ts          # the kinds and the binder, shared by both entries
│   ├── limits.ts                 # every named limit
│   ├── expression/               # the only place that evaluates (ADR 0003)
│   │   ├── tokenize.ts  parse-formula.ts  evaluate.ts  functions.ts  values.ts
│   ├── syntax/binding-syntax.ts  # {{ ... }} (R4)
│   ├── declarations/             # parameter.ts, data-set.ts, parse-csv.ts, body.ts
│   ├── document/                 # bound-document.ts, block-attributes.ts, resolve-body.ts
│   ├── views/                    # controls.ts, metric.ts, table.ts, binding.ts, format-number.ts
│   └── react/
│       ├── index.ts              # paramsPlugin, ParamsUrlState
│       ├── document-island.tsx   # "use client"
│       ├── block-island.tsx      # "use client"
│       ├── params-url-state.tsx  # "use client"
│       ├── params-store.ts  url-segments.ts  latest-draw.ts    # no React
│       └── controls.tsx
└── test/  test/react/  test/fixtures/

packages/core/src/
├── types.ts                      # binder, BoundBlockKind, bind, BoundBody, BoundContent
├── plugins.ts                    # exactly one of draw, layout, bound; at most one binder
├── resolve/bind-document.ts      # new: stage 4b
├── resolve/{block-handlers,resolve-blocks}.ts    # bound kinds; literal prose while incomplete
└── to-hast.ts                    # runs stage 4b

packages/react/src/
├── islands.ts                    # new: the types, and finding a plugin's islands
├── block-component.ts            # bound blocks render through islands.Block
├── to-react.ts                   # wraps the document in islands.Document
└── host-context.tsx              # usePlaymdHost

packages/plugin-echarts/src/
├── chart-kind.ts                 # new: chart, bind, ghost series
├── option.ts  draw-option.ts     # split out of echarts-plugin.ts, shared by both kinds
└── echarts-plugin.ts

apps/docs/app/params/page.tsx, app/params/client-host.tsx, content/params.md, test/run.mjs
packages/react/scripts/entries/params-only.js, chart-only.js
packages/react/test-browser/params.spec.mjs, page/params.ts
```

**Structure Decision**:

- `chart` stays with its engine and the language with its plugin; core's contract joins them, because
  plugins never import each other. S5's code cells will use the same contract.
- React sits behind `/react`, as `ARCHITECTURE.md` allows, so a page without parameters does not carry
  controls.
- Everything with logic (`params-store`, `url-segments`, `latest-draw`, `bound-document`) is plain
  TypeScript, tested without rendering.

## Risks

| Risk | Sign | Then |
|---|---|---|
| Stage 4b and the island lookup cost more than 3,274 bytes on a page without parameters | `bundle.test.ts` | Load `bind-document.ts` through the plugin: the binder brings the pass itself, and core keeps only the call. |
| A slider's native `change` event does not fire per arrow key in Chromium | scenario 20 | Commit on `keyup` and `pointerup`. |
| Two bound charts near the size cap make a drag stutter | scenario 18 with the chart page | Lower `chart`'s cap for `bind=live`, or tell the author to use `bind=commit` in the box's note. |

## A check of S3b that changes scope

`apps/docs/test/run.mjs` requires that no client chunk of the whole app holds ECharts code (spec 004,
SC-005). The new `/params` page redraws charts in the browser, so the app will have such a chunk.
The check moves from "every file under `.next/static`" to "every script the `/` page requests", which is
what SC-005 says, and stays as strict for that page. `/params` gets its own check: no ECharts script
before the first change, one after it (FR-030).

## Records to update in the same slice

- `docs/reference/block-format.md`: Parameters, Expressions and Bound blocks as built, with the limits and
  the table limit of R4 (FR-032).
- `docs/decisions/0003-...`: a dated amendment with R1's outcome and the final function signatures.
- `docs/decisions/0008-...`: a dated amendment for stage 4b, bound kinds and islands.
- `docs/product/playmd.md`: open question 6 closed (FR-032).
- `docs/reference/render-cost.md`: the limits and redraw times. `bundle-baseline.md`: the new entries.
- `docs/product/roadmap.md`, `AGENTS.md`, `ARCHITECTURE.md`, `README.md`: status.

## Complexity Tracking

No gate is violated. Choices that add weight:

| Choice | Why needed | Simpler alternative rejected because |
|---|---|---|
| Our own interpreter | Rule 2, and a limit on steps while running | Every package compared fails at least one requirement (R1) |
| A third block variant and a document pass in core | FR-005, and `chart` and the language live in two plugins | Injection of one plugin into another needs the same pass, and again for S5 (R5) |
| Two entries in one package | FR-031, and `toHast` without React (rule 8) | One entry puts React into every consumer of the static document |
| `LatestDraw` beside the host's cache | FR-023: ECharts blocks the thread, so queued draws freeze the slider | Cancelling in an effect, as `BlockSlot` does, starts every draw and only drops the results |
