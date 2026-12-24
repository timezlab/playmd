---

description: "Tasks for S4: parameters, expressions and bound blocks"
---

# Tasks: Parameters, expressions and bound blocks

**Input**: Design documents from `specs/005-params-expressions/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/public-api.md](contracts/public-api.md),
[contracts/expression-language.md](contracts/expression-language.md), [quickstart.md](quickstart.md)

**Tests**: Included. The roadmap's "Done when" lines and SC-001 to SC-011 are tests, and the
constitution requires logic to ship test first. Each test task runs, and fails for the right
reason, before the implementation task after it.

**Organization**: Grouped by user story.

- Phase 2 builds the language and the document pass, which every story needs.
- US1 is the README example. US2 proves the language is closed and sets its limits. US3 adds `data`,
  `table` and `chart`.
- US4 adds the URL, US5 the docs page and the bundle checks, US6 slow blocks, US7 streaming.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependencies)
- **[Story]**: the user story the task belongs to (US1 to US7)
- Paths are relative to the repo root.

No task adds a package that is not in the lockfile already (research R12).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: the package, its gates, the aliases

- [X] T001 Create `packages/plugin-params`: `package.json` (`@playmd/plugin-params`, `private`, `type:
  module`, `sideEffects: false`, exports `.` and `./react` to `dist`, peer `react` `^19` marked
  optional, dependencies of research R12 at the versions the lockfile has, `@playmd/core` and
  `@playmd/react` `workspace:*`), `tsconfig.json` (`lib: ["es2024"]`, excludes `src/react`),
  `tsconfig.react.json` (DOM, `jsx: react-jsx`, `src/react` only), `tsconfig.test.json` with
  `paths` to sources, `build` and `typecheck` scripts that run both configs, empty `src/index.ts` and
  `src/react/index.ts`.
- [X] T002 Gates. In biome.json add an override for `packages/plugin-*/src/react/**` and
  `packages/plugin-*/test/react/**` that allows React and still refuses `node:*` (in `src`), `next` and
  `@playmd/plugin-*`. In packages/core/test/gates.test.ts: a `plugin-params` row in the plugin list;
  probes that React fails in `src/` and passes in `src/react/`, and that `next` and another plugin fail in
  `src/react/`; packages/core/test/no-code-from-text.test.ts: no file under any `packages/*/src` holds `eval(`, `new Function` or `Function(`,
  with a control string that the pattern does catch (FR-009).
- [X] T003 [P] Aliases to sources for `@playmd/plugin-params` and `@playmd/plugin-params/react`, the longer
  one first because Vite matches prefixes: vitest.config.ts, packages/react/scripts/bundle-entries.mjs
  (which maps one entry per package today), packages/react/test-browser/run.mjs,
  apps/docs/tsconfig.test.json. Add the package to apps/docs/package.json.
- [X] T004 Run `pnpm install`, then the lockfile comparison of S1 to S3b against the previous lockfile: 0 new
  third-party entries. If one appears, stop and check it (`.claude/rules/common/security.md`).
- [X] T005 [P] Add a dated amendment to docs/decisions/0003-params-and-expressions-not-code.md with the
  outcome of research R1 (FR-001): the packages compared, what each fails, and that the interpreter is
  written. This comes before T012 (SC-011).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: the language, and the pass over a document that puts its results in the page

**⚠️ CRITICAL**: no user story can start before this phase.

### Tests (write first, see them fail)

- [X] T006 [P] packages/plugin-params/test/expression.test.ts: every row of
  contracts/expression-language.md: precedence and associativity, each operator on scalars, on an array
  and a scalar, on two arrays, on unequal arrays; the right side of `&&`, `||` and the other side of
  `? :` not evaluated; each function with its edge cases; every reason in the Errors table, word for
  word; each limit just under and just over; 20,000 parentheses give a reason, not a throw
  (FR-007, FR-008, FR-010, FR-012).
- [X] T007 [P] packages/plugin-params/test/format-number.test.ts: the five rules of "Showing a number",
  `2024`, `12,500`, `+208.3`, `-0`, 1e21 and 1e-9; the same results with `LANG` and
  `Intl.DateTimeFormat().resolvedOptions().locale` of another locale (FR-013, FR-017).
- [X] T008 [P] packages/plugin-params/test/parameter.test.ts: each rule of data-model.md "Parameter" and
  "ParameterValue", per type, with the field named in the reason; a repeated key in the JSON text; the
  reserved names (FR-003, FR-006).
- [X] T009 [P] packages/core/test/bind-document.test.ts, with a test plugin that has a `binder` and bound
  kinds: every matched block arrives in document order, failed ones too; each `BoundContent` state gives
  the element of data-model.md "Stage 4b"; `body` goes through the kind's `bind`, and the block then
  drawn by a host has the new source as its cache key; `root.data.playmdDocument` is set only when given;
  a second `resolveTree` changes nothing; incomplete text never calls the binder and shows an inline
  binding as its text; a binder that throws gives error boxes; a block inside `::: columns` is bound
  (FR-028, FR-029).
- [X] T010 [P] In packages/core/test/plugins.test.ts: `resolvePlugins` throws on a kind with two of `draw`,
  `layout` and `bound`, on two binders, and on a bound kind in a plugin without a binder. In
  packages/core/test/bind-document.test.ts: a kind with `bind` and no binder in the list shows its source
  and the contract's note. packages/core/test/public-api.test.ts stays as it is: no new value export.
- [X] T011 [P] packages/react/test/islands.test.tsx, with a fake interactive plugin: `Document` wraps a
  document that has `playmdDocument` once and no other; `Block` receives the props of the contract, and
  all but `children` and `plugins` survive `JSON.parse(JSON.stringify())`; `usePlaymdHost` gives the
  default host outside a provider. In packages/react/test/bundle.test.ts: the initial chunk of
  `markdown-only` is at most 330,722 bytes (SC-009).

### Implementation

- [X] T012 packages/plugin-params/src/limits.ts (the constants of research R3 at their starting values) and
  src/expression/tokenize.ts, src/expression/parse-formula.ts, giving data-model.md `Formula.source`,
  `Formula.tree`, `Formula.names` and `Formula.isRounded`.
- [X] T013 packages/plugin-params/src/expression/values.ts, functions.ts and evaluate.ts: data-model.md
  "Evaluated value" and "Budget"; the array length is checked before an array is made; names and
  functions are read from `Map`s only. T006 green.
- [X] T014 [P] packages/plugin-params/src/views/format-number.ts. T007 green.
- [X] T015 [P] packages/plugin-params/src/declarations/parameter.ts: schemas for data-model.md
  `Parameter.name`, `Parameter.type`, `Parameter.default`, `Parameter.min`, `Parameter.max`,
  `Parameter.step`, `Parameter.unit` and `Parameter.options`, and the one `checkValue` for
  data-model.md `ParameterValue`. T008 green.
- [X] T016 packages/core/src/types.ts, src/plugins.ts and src/index.ts: the contract's `binder`,
  `BoundBlockKind`, `bind`, `BoundBody`, `BoundContent`, `DocumentBinder` and `DocumentBinding`, and the
  setup checks. T010 green.
- [X] T017 packages/core/src/resolve/bind-document.ts (new), called from `toHast`, `toHastSync` and
  `resolveTree` in src/to-hast.ts; src/resolve/block-handlers.ts and resolve-blocks.ts treat bound kinds
  as blocks with states, and read `input.source`, not `source`, for the text a box shows. T009 green; every
  S1 to S3b test unchanged and green.
- [X] T018 packages/react/src/islands.ts (new), block-component.ts, to-react.ts, host-context.tsx and
  index.ts: the contract's `@playmd/react` part. T011 green. If the bundle test fails, apply the plan's first
  risk row.

**Checkpoint**: the language and the document pass work with test plugins; `pnpm verify` is green.

---

## Phase 3: User Story 1 - A reader moves a slider and the result follows (Priority: P1) 🎯 MVP

**Goal**: `params`, `metric` and `{{ ... }}` in prose, with the ghost and the difference.

**Independent Test**: quickstart scenarios 5 to 8, 11 and 20.

### Tests

- [X] T019 [US1] Write packages/plugin-params/test/fixtures/params.md with the README example and a
  paragraph that holds `{{ round(speed * 2) }}`; the other parts of data-model.md "Fixtures" come with US3.
- [X] T020 [P] [US1] packages/plugin-params/test/binding-syntax.test.ts: `{{ a*b*c }}`, `{{ a < b }}` and a
  formula over a soft line break are one node; `\{{` and an unclosed `{{` are text; code, math, a link's
  address, an attribute and alt text are untouched; no `params` block: the text as written; a wrong
  `params` block: an error value (FR-014).
- [X] T021 [P] [US1] packages/plugin-params/test/bound-document.test.ts: a block is evaluated only when a
  name it reads changed (FR-021); a parameter declared after its use resolves (FR-005); a name declared
  twice gives an error box naming both lines, and the first works; the budget runs out at the same
  block whatever changed (FR-011); one failed formula leaves the others alone (FR-012).
- [X] T022 [P] [US1] packages/plugin-params/test/views.test.ts: the markup of the contract for `params`,
  `metric` and `binding`; ghost and signed difference only when the value differs; no difference for text;
  a wrong attribute or value gives an error box naming it; a `$` object with a second key names its path (FR-002, FR-015).
- [X] T023 [P] [US1] packages/plugin-params/test/react/params-store.test.ts: `input` changes live values,
  `change` commits; a value that fails `checkValue` changes nothing; a new document keeps what it still
  allows; results are none at the defaults; only changed blocks are notified.
- [X] T024 [P] [US1] packages/plugin-params/test/react/kinetic-energy.test.tsx: SC-001 without the reload:
  166.7; at 90, 375, ghost 166.7, `+208.3`; back at 60, no ghost.
- [X] T025 [P] [US1] packages/plugin-params/test/react/islands.test.tsx: a render counter shows that only the
  blocks that read `speed` render again, and the paragraph around a binding does not; two documents on one
  page are independent; markup and `{{ y }}` in a value show as text (FR-016); the document's text is the
  same string after every change (rule 6); `renderToString` then `hydrateRoot` logs no error.

### Implementation

- [X] T026 [P] [US1] packages/plugin-params/src/syntax/binding-syntax.ts: the construct and the from-markdown
  extension of research R4. T020's syntax cases green.
- [X] T027 [P] [US1] packages/plugin-params/src/declarations/body.ts (the `metric` body of data-model.md
  "Block bodies"), src/document/resolve-body.ts (formulas in JSON replaced by values, with paths) and
  src/document/block-attributes.ts (`bind`, `compare`, for every kind with formulas).
- [X] T028 [P] [US1] packages/plugin-params/src/views/controls.ts, metric.ts and binding.ts. T022 green.
- [X] T029 [US1] packages/plugin-params/src/document/bound-document.ts: data-model.md
  `BoundDocument.parameters`, `BoundDocument.data`, `BoundDocument.blocks`, its JSON, and `evaluate` in
  document order on one budget. T021 green.
- [X] T030 [US1] packages/plugin-params/src/params-plugin.ts (kinds and binder) and src/index.ts
  (`staticParamsPlugin`). `toHast` of the fixture holds every value at the defaults, controls disabled.
- [X] T031 [US1] packages/plugin-params/src/react/params-store.ts: data-model.md `ParamsStore.live`,
  `ParamsStore.committed` and `ParamsStore.results`. T023 green.
- [X] T032 [US1] packages/plugin-params/src/react/document-island.tsx, block-island.tsx, controls.tsx and
  index.ts (`paramsPlugin`). T024 and T025 green.
- [X] T033 [US1] packages/react/test-browser/page/params.ts and params.spec.mjs, called from run.mjs: with the
  keyboard alone, reach each control, change it, read the result; the accessibility tree holds name, value
  and unit; a slider's native `change` fires on release and per arrow key (FR-004, SC-010, plan risk 2).

**Checkpoint**: the README example works in a browser. This is the MVP.

---

## Phase 4: User Story 2 - A hostile document cannot use a formula as a way in (Priority: P1)

**Goal**: the second "Done when" line of the roadmap, and limits set from measurements.

**Independent Test**: quickstart scenarios 9 and 10.

- [X] T034 [US2] Write packages/plugin-params/test/fixtures/adversarial.json and test/adversarial.test.ts: the
  names of US2 scenario 1 as formulas, parameters, data columns and text values; loop-shaped nesting; huge
  ranges; deep and long formulas; thousands of formulas just under the limits; `$` objects in odd places;
  prototype keys in every body. Each gives its expected refusal, none throws, and `Object.prototype` and the
  keys of `globalThis` are the same afterwards (SC-002). Fix in packages/plugin-params/src what it finds.
- [X] T035 [US2] packages/plugin-params/scripts/measure-limits.mjs (`measure:limits`, about a minute): the worst
  document per limit, opening and one change, median of 5. Set each constant in
  packages/plugin-params/src/limits.ts by the rule of research R3, and record the table in
  docs/reference/render-cost.md (FR-010, FR-011).
- [X] T036 [US2] In packages/react/test-browser/params.spec.mjs: the worst document T035 found opens, and
  answers one change, within 1 second each (SC-003).

**Checkpoint**: the language is closed, and its limits hold in a real browser.

---

## Phase 5: User Story 3 - Charts and tables follow the parameters (Priority: P1)

**Goal**: `data`, `table` and `chart`.

**Independent Test**: quickstart scenarios 3, 12 and 13.

### Tests

- [X] T037 [US3] Extend packages/plugin-params/test/fixtures/params.md (decay chart, loan table, CSV with a
  filtered sum) and write test/fixtures/compute-values.mjs, which computes params-values.json with plain
  JavaScript and imports nothing from the packages; test/values.test.ts compares every metric, cell and
  chart point at three settings (SC-008).
- [X] T038 [P] [US3] packages/plugin-params/test/data.test.ts: the rules of data-model.md "DataSet"; quotes,
  commas and line breaks in CSV; both formats; a repeated column; a missing `name`; nothing shown when
  right; a bad cell named by column and row, after `where` too (FR-018).
- [X] T039 [P] [US3] packages/plugin-params/test/table.test.ts: the three bodies; a changed cell with its
  baseline; a failed cell alone; rows of the wrong length; the cap on cells (FR-019, FR-024).
- [X] T040 [P] [US3] packages/plugin-echarts/test/chart.test.ts: a bound series; the ghost for `line`, `bar` and
  `scatter`, and the error box for `pie`; every refused key as written, and an `image://` text made by a
  formula; the cap on the evaluated option; `echarts` blocks draw as before (FR-020, FR-024).
- [X] T041 [P] [US3] packages/plugin-params/test/react/latest-draw.test.ts: one draw at a time; the newest
  request wins; an old result is dropped; the pause of data-model.md "LatestDraw", with fake timers
  (FR-023).
- [X] T042 [P] [US3] packages/plugin-params/test/react/chart-island.test.tsx: the server's picture stays until
  the first change; the last picture stays while the next is drawn; no plugin in the browser: the
  contract's note; a failed draw shows the source box.

### Implementation

- [X] T043 [P] [US3] packages/plugin-params/src/declarations/parse-csv.ts and data-set.ts: data-model.md
  `DataSet.name`, `DataSet.columns` and its cells. T038 green.
- [X] T044 [P] [US3] The `table` bodies in packages/plugin-params/src/declarations/body.ts and
  src/views/table.ts. T039 green.
- [X] T045 [US3] Split packages/plugin-echarts/src/echarts-plugin.ts into option.ts and draw-option.ts with no
  change of behaviour (the S3b tests and corpus stay green), then add src/chart-kind.ts. T040 green.
- [X] T046 [US3] packages/plugin-params/src/react/latest-draw.ts, and drawn kinds in
  src/react/block-island.tsx through `usePlaymdHost`, `drawAndSeal` and `emitSealed`. T041, T042 and T037
  green.
- [X] T047 [US3] In packages/react/test-browser/params.spec.mjs: a hostile `chart` and hostile data, redrawn 20
  times: 0 requests, nothing outside the picture changes (FR-020). Time a redraw at growing sizes and
  record it in docs/reference/render-cost.md.

**Checkpoint**: every block kind of the slice works on a server and in a browser.

---

## Phase 6: User Story 4 - A link opens the document as the reader left it (Priority: P2)

**Goal**: values in the URL hash, when the consumer turns it on.

**Independent Test**: quickstart scenario 14.

- [X] T048 [P] [US4] packages/plugin-params/test/react/url-segments.test.ts: data-model.md "URL segment": read
  and write; every other segment kept in place; values equal to the default left out; percent-encoding;
  out of range, wrong type, unknown and prototype names dropped.
- [X] T049 [P] [US4] packages/plugin-params/test/react/url-state.test.tsx: nothing is read or written without
  `ParamsUrlState`; restored after hydration with no message; written on commit only, `history.length` the
  same; a `hashchange` with our segments applies them, one without them keeps the values and writes them
  back; the heading is scrolled to; two prefixes on one page; a second document under one provider works in
  memory and logs one error (FR-025 to FR-027).
- [X] T050 [US4] packages/plugin-params/src/react/url-segments.ts. T048 green.
- [X] T051 [US4] packages/plugin-params/src/react/params-url-state.tsx, read by document-island.tsx, exported
  from src/react/index.ts. T049 green.

---

## Phase 7: User Story 5 - The page arrives with its results already in it (Priority: P2)

**Goal**: the roadmap's first line on a production Next.js build, and pages that pay only for what they use.

**Independent Test**: quickstart scenarios 15 and 16.

- [X] T052 [US5] Extend apps/docs/test/run.mjs for `/params`. With scripts off: each control at its default, each
  value, the table and one sealed svg per chart. In Chromium: speed to 90 with the keyboard gives 375, the
  ghost and `+208.3`; a reload keeps them (SC-001); 0 hydration messages with and without values in the
  address (SC-006). Move the client-chunk check to the scripts a page requests (plan, "A check of S3b that
  changes scope"): `/` as strict as today; `/params` requests no ECharts code before the first change, and
  some after it (FR-030).
- [X] T053 [US5] apps/docs/content/params.md, app/params/page.tsx (`paramsPlugin`, `echartsPlugin`,
  `ParamsUrlState`) and app/params/client-host.tsx (`echartsPlugin` in `PlaymdHostProvider`). T052 green
  (FR-033).
- [X] T054 [P] [US5] packages/react/scripts/entries/params-only.js and chart-only.js, added to
  bundle-entries.mjs. In packages/react/test/bundle.test.ts: no ECharts module in any chunk of `params-only`;
  none in the initial chunk of `chart-only`. Record the sizes in docs/reference/bundle-baseline.md (FR-031).

---

## Phase 8: User Story 6 - Slow blocks do not make the slider stick (Priority: P2)

**Goal**: `bind=commit`, and redraws that leave the slider free.

**Independent Test**: quickstart scenarios 17 and 18.

- [X] T055 [US6] packages/plugin-params/test/react/slow-redraw.test.tsx, with a drawn test kind that takes 500 ms:
  20 quick moves end on the picture of the last value; with `bind=commit`, one draw, on release; a metric
  with `bind=commit` waits too; a value seen before draws 0 times (FR-022, FR-023, SC-005).
- [X] T056 [US6] In packages/plugin-params/src/react/params-store.ts and block-island.tsx: blocks with
  `BoundDocument.blocks` `live: false` (data-model.md) read the committed values; the host's cache serves
  a value seen before. T055 green.
- [X] T057 [US6] In packages/react/test-browser/params.spec.mjs: 50 moves on the fixture with its chart; the
  metric and the sentence follow within 100 ms in at least 95% (SC-004). If the chart makes it fail, apply
  the plan's third risk row.

---

## Phase 9: User Story 7 - A document that is still arriving stays calm (Priority: P2)

**Goal**: rule 3 for every kind of the slice.

**Independent Test**: quickstart scenario 19.

- [X] T058 [US7] packages/plugin-params/test/react/streaming.test.tsx: the fixture one character at a time with
  `isStreaming`: 0 calls of the evaluator, 0 draws, 0 error boxes and 0 error values; a prose binding shows as
  written; when the stream ends, the same HTML as the whole text, and the slider works (FR-029,
  SC-007).
- [X] T059 [US7] Fix in packages/core/src/resolve/ or packages/plugin-params/src what T058 finds; it should pass
  with T017 alone. Add the new kinds to packages/react/test/streaming-posters.test.tsx.

---

## Phase 10: Polish & Cross-Cutting Concerns

- [X] T060 [P] Update docs/reference/block-format.md: Parameters, Expressions and Bound blocks as built, taken
  from contracts/expression-language.md, with the limits T035 set, the `data` and `table` bodies, and the
  `|` in a GFM table (FR-032).
- [X] T061 [P] Add a dated amendment to docs/decisions/0008-render-pipeline-stages-owners-and-hosts.md: stage 4b,
  bound kinds, `bind`, and islands as stage 8. Update ADR 0003's amendment if a signature changed.
- [X] T062 [P] Update docs/product/playmd.md (open question 6 closed), docs/product/roadmap.md (S4 built),
  AGENTS.md, ARCHITECTURE.md and README.md (status; the example is real), and docs/tech-debt.md for
  anything deferred.
- [X] T063 [P] test/public-api.test.ts in packages/plugin-params for both entries, and in packages/plugin-echarts:
  the export lists equal the contract's.
- [X] T064 A `security-audit` review of packages/plugin-params/src/expression/, src/react/url-segments.ts and
  packages/core/src/resolve/bind-document.ts by a reviewer who did not write them; every confirmed finding
  gets a case in packages/plugin-params/test/fixtures/adversarial.json and a fix.
- [X] T065 Run `pnpm verify` and `pnpm build`, then the same from a clean copy of the tree with no `dist/` (an
  S3b check passed only because `dist/` was there). Walk quickstart.md's 22 scenarios; compare
  `measure:render` with S3b's 3.07 ms (at most 10% more).

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (Phase 1):** none. T005 before T012.
- **Foundational (Phase 2):** after Setup; blocks every story. T012 before T013; T016 before T017; T017
  before T018.
- **US1 (Phase 3):** after Phase 2.
- **US2 (Phase 4):** T034 after T030; T036 after T033 and T035.
- **US3 (Phase 5):** after US1. T045 needs only Phase 2; T046 after T032 and T045.
- **US4 (Phase 6):** after US1; independent of US2 and US3.
- **US5 (Phase 7):** after US3 and US4 (its page shows both).
- **US6 (Phase 8):** after US3 (`LatestDraw`).
- **US7 (Phase 9):** after US3, so the fixture is whole.
- **Polish (Phase 10):** T060 to T063 after the stories; T064 before T065; T065 last.

### Within each story

Tests first and failing, then the implementation until they pass, then `pnpm verify`.

### Parallel opportunities

- Phase 2: the six test files, then T012 and T013 beside T014, T015 and T016.
- US1: T020 to T025, then T026 to T028.
- US3: T038 to T042, then T043 and T044 beside T045.
- US2 and US4 can run beside US3.

### Parallel example: User Story 1

```text
T019 (fixture)
then T020 T021 T022 T023 T024 T025 (tests)
then T026 T027 T028 → T029 → T030 → T031 → T032 → T033
```

## Implementation Strategy

### MVP first

1. Phases 1 and 2: the language and the document pass, against test plugins.
2. Phase 3 (US1): the README example in a browser. Stop and check quickstart scenarios 5 to 8, 11 and 20.

### Incremental delivery

1. US2, before anything else is called done: the limits shape every later block.
2. US3, the charts and tables. With US1 and US2 this is every P1 story.
3. US4 and US5: the URL and the docs page, which complete the roadmap's first "Done when" line.
4. US6 and US7.
5. Polish: the records, the security review, the clean-copy run.

## Notes

- Do not run packages/core/test/gates.test.ts at the same time as `pnpm lint` or `pnpm build`.
- Only packages/plugin-params/src/expression/ evaluates a formula (ADR 0003).
- `packages/plugin-params/src/react/` files with components start with `"use client"`; index.ts does not, so
  a Server Component can call `paramsPlugin()`.
- Commit only when the user asks.
