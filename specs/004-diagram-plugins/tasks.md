---

description: "Tasks for S3b: diagram plugins, @playmd/next and apps/docs"
---

# Tasks: Diagram plugins, the Next.js wiring and the docs app

**Input**: Design documents from `specs/004-diagram-plugins/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/public-api.md](contracts/public-api.md),
[quickstart.md](quickstart.md)

**Tests**: Included. The roadmap's "Done when" lines and SC-001 to SC-009 are tests, and the
constitution requires logic to ship test first. Each test task runs, and fails for the right
reason, before the implementation task after it.

**Organization**: Grouped by user story.

- Phase 2 adds the two core changes every diagram plugin needs (`InvalidSource`, the time
  limit), against test kinds.
- US1 makes the sealer load on demand. The user asked for it first (spec clarification).
- US2 adds the four plugins; US3 proves the sealer holds for each real engine.
- US4 adds `@playmd/next`, US5 the docs app, US6 the per-engine bundle test.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependencies)
- **[Story]**: the user story the task belongs to (US1 to US6)
- Paths are relative to the repo root.

Every new package version is checked before install (research R5, R7, R8):

- the exact name;
- OSV, including `MAL-` advisories;
- a release older than 24 hours (`minimumReleaseAge: 1440` enforces it);
- no install-time lifecycle script.

After each install, every new lockfile entry is queried against OSV with the old-lock/new-lock
comparison used in S1 to S3a, and any non-permissive licence it shows is added to plan.md's
licence table.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: packages, dependencies, gates

- [X] T001 Create the plugin package skeletons `packages/plugin-graphviz`, `packages/plugin-d2`,
  `packages/plugin-echarts` and `packages/plugin-mermaid`, each as packages/plugin-math is:
  `package.json` (`@playmd/plugin-<name>`, `private`, `type: module`, `sideEffects: false`,
  `exports` to `dist`, `build` and `typecheck` scripts, `@playmd/core` `workspace:*`),
  `tsconfig.json` and `tsconfig.test.json` with `lib: ["es2024"]`, and an empty `src/index.ts`.
- [X] T002 Create `packages/next` (`@playmd/next`): `package.json` (`private`, `type: module`,
  `sideEffects: false`, dependencies `@playmd/core` and `@playmd/react` `workspace:*`, peers
  `next` `>=16.5.0` and `react` `^19`), `tsconfig.json` as packages/react's, empty
  `src/index.ts`.
- [X] T003 Extend the no-DOM, no-React gate to the four new plugins: one row each in the
  `describe.each` list of packages/core/test/gates.test.ts (biome.json's `packages/plugin-*`
  override already covers them; confirm the probe fails lint and `tsc` in each).
- [X] T004 Check, then install: `@viz-js/viz@3.31.0` in plugin-graphviz, `@d2lang/d2@0.3.0` in
  plugin-d2, `echarts@6.1.0` in plugin-echarts, `mermaid@12.4.1` in plugin-mermaid,
  `server-only@0.0.1` in packages/next (exact versions). Keep the old lockfile, run the
  lockfile OSV comparison, record the result and any licence in plan.md.
- [X] T005 Create `apps/docs` (private): `package.json` with `next@16.5.1`, `react`,
  `react-dom` (the versions the workspace already pins), `@playmd/next`, the eight plugins;
  `tsconfig.json`; `next.config.ts` with `serverExternalPackages: ["@d2lang/d2", "@viz-js/viz",
  "echarts"]` (research R8). Check and install `next@16.5.1`, run the lockfile comparison, and
  leave `allowBuilds` empty unless `next build` fails without one (record why if not).
- [X] T006 [P] Add the four plugin packages to `packageNames` in
  packages/react/scripts/bundle-entries.mjs, and add empty entries `markdown-only.js`,
  `dot-only.js`, `d2-only.js`, `echarts-only.js` and `mermaid-only.js` in
  packages/react/scripts/entries/ (research R9).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: the two additive core changes every diagram plugin relies on (data-model.md,
contracts/public-api.md `@playmd/core`). Built against test kinds, with no engine.

**⚠️ CRITICAL**: no diagram plugin can be finished before this phase.

### Tests (write first, see them fail)

- [X] T007 [P] In packages/core/test/hosts.test.ts: a test kind whose `draw` never settles with
  `createServerHost({ drawTimeoutMs: 50 })` gives `{ ok: false }` with "took longer than 50 ms";
  a second draw calls the kind again; the default limit is 15,000 (research R3, data-model.md
  `HostOptions.drawTimeoutMs`).
- [X] T008 [P] In packages/core/test/hosts.test.ts: a kind whose `draw` returns
  `{ format: "invalid", reason, line: 2 }` gives `{ ok: false, reason, invalid: { line: 2 } }`,
  and a second draw of the same block calls the kind 0 times (cached); a throw is still not
  cached (data-model.md `InvalidSource`, `PosterResult`).
- [X] T009 [P] In packages/core/test/resolve.test.ts: `toHast` with a server host and a kind that
  returns `InvalidSource` with `line: 2`, in a fence that starts on document line 5, gives an
  `error` block with the kind's name, document line 7 and the reason, and the blocks around it
  render; `reason` holding `<b>` stays text.
- [X] T010 [P] In packages/react/test/block-slot.test.tsx: a browser-drawn kind that returns
  `InvalidSource` shows the same error box as a `parse` failure.
- [X] T011 [P] In packages/core/test/public-api.test.ts: `InvalidSource` is exported as a type;
  the export list is otherwise unchanged.

### Implementation

- [X] T012 Add `InvalidSource` (data-model.md `InvalidSource.format`, `InvalidSource.reason`,
  `InvalidSource.line`) and change `DrawnBlockKind.draw` to
  `Promise<Poster | InvalidSource>` in packages/core/src/types.ts; export the type from
  packages/core/src/index.ts.
- [X] T013 In packages/core/src/host/create-host.ts: data-model.md `HostOptions.drawTimeoutMs`
  (timer cleared on every path, time-outs not cached), and an `InvalidSource` passed on as
  data-model.md `PosterResult.invalid` and kept in the cache.
- [X] T014 In packages/core/src/resolve/resolve-blocks.ts: data-model.md `SealResult.invalid`; `drawAndSeal` passes it on without sealing; `drawOne` shows the error box (reuse
  the `parse` error path for the document line).
- [X] T015 In packages/react/src/block-slot.tsx: an `invalid` result shows the error box.
  Run T007 to T011 green, then `pnpm verify`.

**Checkpoint**: core and react handle draw-time errors and time limits.

---

## Phase 3: User Story 1 - A page with no diagram ships no SVG sanitizer (Priority: P1) 🎯 MVP

**Goal**: `css-tree` and `parse5` leave every page's initial chunk; output is unchanged
(research R1).

**Independent Test**: quickstart scenarios 1 to 3.

### Tests

- [X] T016 [P] [US1] In packages/react/test/bundle.test.ts: fill `entries/markdown-only.js`
  (`Markdown` from `@playmd/react`, no plugin) and require the initial chunks of
  `markdown-only`, `math-only` and `code-only` to hold no module id containing `css-tree`,
  `source-map-js` or `parse5`.
- [X] T017 [P] [US1] Create packages/core/test/seal-lazily.test.ts: each format seals to the same
  tree as the synchronous `seal` (svg, trusted-html, trusted-hast, from the S3a corpus and
  fixtures); a rejected `import()` (mocked with `vi.doMock`) gives `{ ok: false }` and the block
  shows its fallback in `toHast`.

### Implementation

- [X] T018 [US1] Split packages/core/src/seal/seal-trusted.ts into `guard-trusted.ts` and
  `parse-trusted-html.ts`; `seal-trusted.ts` re-exports both, so `seal.ts` and the existing
  tests do not change.
- [X] T019 [US1] Create packages/core/src/seal/seal-lazily.ts (`import()` per format, a load
  failure becomes `{ ok: false }`), and make `drawAndSeal` in
  packages/core/src/resolve/resolve-blocks.ts call it instead of `seal`. T016 and T017 green;
  the S1, S2 and S3a suites and `pnpm test:browser` unchanged and green. If T016 still finds the
  modules because of the static re-exports in index.ts, stop and apply research R1's fallback
  (a `@playmd/core/seal` subpath), recording it in the contract.
- [X] T020 [US1] Run `pnpm build` and `pnpm --filter @playmd/react measure:bundle`; record the
  new sizes beside S3a's 801,830 B in docs/reference/bundle-baseline.md, and close "Every page
  ships the SVG sanitizer" in docs/tech-debt.md with the saving (FR-003, SC-001).

**Checkpoint**: US1 done; it can be committed on its own.

---

## Phase 4: User Story 2 - Diagrams arrive drawn (Priority: P1)

**Goal**: four plugins, each drawing sealed SVG where it may and its source in a box where it
may not.

**Independent Test**: quickstart scenarios 4 to 10.

### Fixtures

- [X] T021 [P] [US2] Write packages/plugin-graphviz/test/fixtures/diagrams.md with the
  sections of data-model.md "Diagram fixture" (valid, broken with a known line, pathological:
  a body just under the cap built to be slow, hostile:
  `URL="javascript:alert(1)"`, `image=` an outside URL, labels with `<script>`, `<img onerror>`,
  `<style>`; large).
- [X] T022 [P] [US2] Write packages/plugin-d2/test/fixtures/diagrams.md (hostile: `link:
  javascript:`, `icon:` an outside URL, `style.font` tricks, markup in labels).
- [X] T023 [P] [US2] Write packages/plugin-echarts/test/fixtures/diagrams.md (broken: bad JSON,
  `image://`, `graphic`, `geo`, a `backgroundColor.image`, a key ending in `Url`; a string
  `formatter` holding `function`).
- [X] T024 [P] [US2] Write packages/plugin-mermaid/test/fixtures/diagrams.md (flowchart,
  sequence, class, state; a `click` with `javascript:`; markup in labels; a type expected to be
  refused).

### Tests

- [X] T025 [P] [US2] packages/plugin-graphviz/test/graphviz.test.ts: valid blocks give one
  `{ format: "svg" }` each, with the theme's ink as stroke and font; the broken block gives an
  error box with its line (pins research R5's "line N" pattern); an attribute gives an error
  box naming it; the large block never calls the engine (counting double).
- [X] T026 [P] [US2] packages/plugin-d2/test/d2.test.ts: the same, with `validate`'s line;
  `timeoutMs` defaults to 14,000 and a draw past it disposes the engine (double);
  `d2Plugin({ where: "server" })` has `where: "server"`; a wrong option throws at setup; colours
  change with `defaultDarkTheme`.
- [X] T027 [P] [US2] packages/plugin-echarts/test/parse.test.ts and echarts.test.ts: every refused
  key or string gives an error box naming its path; a string `formatter` stays a string; bad JSON
  gives its line; a valid option draws one svg sized by the options, whose colours and font
  change between `defaultLightTheme` and `defaultDarkTheme`.
- [X] T028 [P] [US2] packages/plugin-mermaid/test/mermaid.test.ts (Node): `where: "browser"`;
  attributes, the large block and a type off the allow-list give error boxes or the source box;
  `draw` is never reached on a server host (the engine module is not imported).
- [X] T029 [P] [US2] Create packages/react/test/server-diagrams.test.tsx: `renderToString(await
  MarkdownAsync({ plugins, host: createServerHost() }))` over the four fixtures: one sealed svg
  per valid `dot`, `d2` and `echarts` block with labels as `text`; each `mermaid` block is a
  `pre.playmd-fallback` holding its source (roadmap S3b line 2).
- [X] T030 [P] [US2] Extend packages/react/test/same-tree.test.ts with the Graphviz, D2 and
  ECharts fixtures, light and dark: equal trees through both hosts, scopes included (SC-006).
- [X] T031 [P] [US2] Extend packages/react/test/streaming-posters.test.tsx with the four kinds:
  0 draws while streaming, one per block after (rule 3).

### Implementation

- [X] T032 [P] [US2] Implement packages/plugin-graphviz/src/graphviz-plugin.ts and its index,
  per data-model.md Diagram plugin (`name`, `match.fence`, `where`, options) (research R5: lazy `@viz-js/viz`, `instance()` memoised, theme as default attributes,
  `InvalidSource` on failure).
- [X] T033 [P] [US2] Implement packages/plugin-d2/src/d2-plugin.ts and its index, per
  data-model.md Diagram plugin (`name`, `match.fence`, `where`, options) (lazy `@d2lang/d2`, one
  `D2`, `validate` then `renderSVG` with `noXMLTag` and `themeOverrides`, the `timeoutMs` option
  with `dispose()` on time-out, options checked at setup). Fix the
  `themeOverrides` mapping by drawing the fixture in both themes and looking.
- [X] T034 [P] [US2] Implement packages/plugin-echarts/src/refuse-keys.ts and
  src/echarts-plugin.ts, per data-model.md Diagram plugin (`name`, `match.fence`, `where`,
  options) (pure JSON parse and walk; SSR `init` with a theme object,
  `animation: false`, `renderToSVGString`, `dispose`). If T030 shows ids that differ between
  draws, renumber them in the plugin (research R5 risk).
- [X] T035 [P] [US2] Implement packages/plugin-mermaid/src/diagram-types.ts and
  src/mermaid-plugin.ts, per data-model.md Diagram plugin (`name`, `match.fence`, `where`) (lazy `mermaid`, one draw at a time, `initialize` per draw with
  `securityLevel: "strict"` and `htmlLabels: false`, `parse` errors as `InvalidSource`). The
  allow-list starts with the four fixture types and is confirmed by T043.
- [X] T036 [US2] Extend packages/react/scripts/measure-posters.mjs to each engine (whole units,
  growing sizes); set each plugin's `limits.maxSourceLength` from the results (research R4);
  record times and caps in docs/reference/render-cost.md. Mermaid's numbers come from T043's
  browser run.

**Checkpoint**: T025 to T031 green; `pnpm verify` green.

---

## Phase 5: User Story 3 - A hostile diagram cannot attack the page (Priority: P1)

**Goal**: each real engine's output passes the sealer with an approved drop list, and hostile
blocks cause 0 requests (research R6).

**Independent Test**: quickstart scenarios 11 to 14.

- [X] T037 [P] [US3] Create packages/plugin-graphviz/scripts/generate-corpus.mjs and draw
  test/fixtures/corpus/*.svg and dropped.json from diagrams.md; review every dropped item by
  hand before approving it.
- [X] T038 [P] [US3] The same for packages/plugin-d2 (check what happens to D2's embedded
  `@font-face`; note it in the corpus README).
- [X] T039 [P] [US3] The same for packages/plugin-echarts.
- [X] T040 [P] [US3] Create test/corpus.test.ts in plugin-graphviz, plugin-d2 and plugin-echarts:
  draw the fixture with the installed engine, seal it, require every file accepted and the
  report to equal dropped.json exactly (SC-004).
- [X] T041 [US3] Create packages/react/test/server-hostile.test.ts: a local HTTP server counting
  hits; every hostile block of the four fixtures drawn through `createServerHost` with URLs
  pointing at it; 0 hits. If D2 fetches an icon, make plugin-d2's `parse` refuse `icon` and
  record it in docs/reference/block-format.md.
- [X] T042 [US3] Extend packages/react/test-browser/ (page, run.mjs aliases for the four
  plugins, hostile.spec.mjs): every hostile diagram drawn through the browser host with the
  real engines, every element hovered and clicked; 0 hits and no change outside the pictures;
  markup in labels shows as text (SC-003). Also draw the valid Graphviz, D2 and ECharts blocks
  with the browser builds of the engines and require each sealed picture to equal the one the
  server host gives (SC-006 with the real browser builds). Every pathological block settles,
  drawn or fallback, within the host's limit (SC-008).
- [X] T043 [US3] In the same suite: draw Mermaid's corpus, require every label as SVG `text` and
  no `foreignObject` left (FR-011), compare the sealer's report with
  packages/plugin-mermaid/test/fixtures/dropped.json, time Mermaid at growing sizes for T036, and require its colours and font to change between
  the light and dark theme (FR-013).
  Trim the diagram-type allow-list of T035 to the types that pass.

**Checkpoint**: `pnpm test:browser` green with the diagram page.

---

## Phase 6: User Story 4 - A Next.js site uses playmd with one import (Priority: P2)

**Goal**: `@playmd/next`'s `Markdown` (research R7, contract `@playmd/next`).

**Independent Test**: quickstart scenario 18; the docs app (US5) builds on it.

- [X] T044 [US4] Create packages/next/test/markdown.test.tsx: `renderToString(await Markdown({
  children, plugins: [graphvizPlugin()] }))` holds the sealed svg; two calls with one theme use
  one host (a counting kind draws once); another theme uses another host.
- [X] T045 [US4] Implement packages/next/src/markdown.tsx (`import "server-only"` first, a map
  of hosts by `themeId`, delegate to `MarkdownAsync`) and src/index.ts. The package imports no
  engine and no sealer module. vitest needs `server-only` resolvable in its React test
  environment; alias it to an empty module in the test config if the package's `react-server`
  condition is not met.

---

## Phase 7: User Story 5 - One docs page shows every visual block (Priority: P2)

**Goal**: the roadmap's first S3b line, checked on a production Next.js build (research R8).

**Independent Test**: quickstart scenarios 16 and 17.

- [X] T046 [US5] Create apps/docs/test/run.mjs (`pnpm test:docs`): `next build`, `next start` on
  127.0.0.1:18113, a plain `fetch` of `/` checking `.katex`, coloured code, the columns, the ink
  marks, one sealed svg per `d2`, `dot` and `echarts` block, and Mermaid's source in
  `pre.playmd-fallback`; then Chromium: no console message about hydration, a Mermaid svg in
  place of the box; then the page's client chunks hold none of each server engine's signature strings (chosen by
  reading each engine's dist for a literal only it holds, for example `d2.wasm`, Viz's
  `graphvizVersion` value and `zrender`, and listed in run.mjs).
  Fails closed. Add `test:docs` to the root package.json and to `verify` after `test:browser`.
- [X] T047 [US5] Write apps/docs/content/every-block.md (written for this repo: math, code,
  columns, ink, `d2`, `dot`, `echarts`, `mermaid`).
- [X] T048 [US5] Create apps/docs/app/layout.tsx, app/page.tsx (reads the content, renders it
  through `@playmd/next`'s `Markdown` with every plugin) and app/client-host.tsx (`"use
  client"`, `PlaymdHostProvider` with `mermaidPlugin()`). KaTeX's CSS is imported by the app.
  T046 green.

---

## Phase 8: User Story 6 - Each engine stays out of pages that do not use it (Priority: P3)

**Goal**: per-engine bundle isolation and lazy loading (research R9).

**Independent Test**: quickstart scenario 15.

- [X] T049 [US6] Fill the four entries of T006 (`Markdown` plus one diagram plugin each) and
  extend packages/react/test/bundle.test.ts: no module of the other three engines in any
  chunk; none of its own engine in the initial chunk.
- [X] T050 [US6] Extend packages/react/scripts/measure-bundle.mjs to the new entries and record
  initial and total sizes in docs/reference/bundle-baseline.md (FR-024).

---

## Phase 9: Polish & Cross-Cutting Concerns

- [X] T051 [P] Update docs/reference/block-format.md: the `d2`, `mermaid`, `dot`, `echarts` row
  (no attributes) and each kind's error cases (contract table).
- [X] T052 [P] Add a dated amendment to docs/decisions/0008-render-pipeline-stages-owners-and-hosts.md:
  the stage 5 time limit, `InvalidSource`, and stage 6 loading each sealer on first use.
- [X] T053 [P] Update docs/product/roadmap.md (S3b built), AGENTS.md (status and installed
  packages) and ARCHITECTURE.md (status; `@playmd/next` and `apps/docs` exist).
- [X] T054 [P] Create test/public-api.test.ts in each of the four plugin packages and
  packages/next, as packages/core/test/public-api.test.ts does: the export list equals the
  contract's.
- [X] T055 Run `pnpm verify` (lint, typecheck, vitest, `test:browser`, `test:docs`) and
  `pnpm build`; walk quickstart.md's 18 scenarios; mark each task done only after verify is
  green.

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (Phase 1):** none. T004 must finish before any test that imports an engine; T005
  before US5.
- **Foundational (Phase 2):** after Setup; blocks US2 to US6.
- **US1 (Phase 3):** after Phase 2 (both touch `drawAndSeal`); independent of the plugins.
- **US2 (Phase 4):** after Phase 2. Fixtures T021 to T024 first.
- **US3 (Phase 5):** after US2's plugins (T032 to T035).
- **US4 (Phase 6):** after T032 (its test draws Graphviz).
- **US5 (Phase 7):** after US2 and US4.
- **US6 (Phase 8):** after US1 (the markdown-only entry) and US2.
- **Polish (Phase 9):** T051 to T054 any time after US2; T055 last.

### Within each story

Tests first and failing, then the implementation until they pass, then `pnpm verify`.

### Parallel opportunities

- Phase 1: T006 beside T001 to T005.
- Phase 2: T007 to T011 are separate files (T007 and T008 share hosts.test.ts: write them in
  one sitting).
- US2: the four fixtures, then the four plugin tests, then the four implementations, each set
  in parallel.
- US3: T037 to T039 in parallel.
- Polish: T051 to T054 are separate documents.

### Parallel example: User Story 2

```text
T021 T022 T023 T024 (fixtures)
then T025 T026 T027 T028 T029 T030 T031 (tests)
then T032 T033 T034 T035 (one plugin each) → T036 (caps)
```

## Implementation Strategy

### MVP first

1. Phases 1 and 2: packages, dependencies, `InvalidSource` and the time limit.
2. Phase 3 (US1): the sanitizer leaves every page's initial chunk. Check quickstart scenarios 1
   to 3. This closes the tech-debt entry and can ship alone.

### Incremental delivery

1. US2, the four plugins on the server and in the browser.
2. US3, the corpus and the hostile suites, before any diagram is called done.
3. US4 and US5, the Next.js wiring and the docs page (the roadmap's "Done when").
4. US6, the bundle test per engine.
5. Polish: the records, the ADR amendment, the status.

## Notes

- Do not run packages/core/test/gates.test.ts at the same time as `pnpm lint` or `pnpm build`.
- No engine is imported at module level in a plugin; a static import fails T049.
- D2 in a browser costs about 17 MB; the browser suite pays it once per run.
- Commit only when the user asks.
