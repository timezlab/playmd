---

description: "Tasks for S1: core pipeline, React renderer and react-markdown parity"
---

# Tasks: Core pipeline, React renderer and react-markdown parity

**Input**: Design documents from `specs/001-core-react-parity/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/public-api.md](contracts/public-api.md),
[quickstart.md](quickstart.md)

**Tests**: Included. The spec makes react-markdown's ported suite the acceptance test
(FR-012, FR-013), and the constitution requires logic to ship test-first. Each test task
runs and fails for the right reason before the implementation task after it.

**Organization**: Grouped by user story. The core pipeline up to a hast tree is
foundational: every story needs it.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1 to US5)
- Paths are relative to the repo root

Every new package version is checked before install, as in research R6 and R7: exact name,
OSV, release older than 24 hours, no install-time lifecycle script. After each install, every
new lockfile entry is queried against OSV.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Dependencies, the new package and the lint boundary

- [ ] T001 Add the core runtime dependencies to packages/core/package.json at the versions in research.md R7 (`unified`, `remark-parse`, `remark-rehype`, `unist-util-visit`, `vfile`, `html-url-attributes`, `@types/hast`, `@types/mdast`); install with `pnpm install` and check the new lockfile entries
- [ ] T002 Create packages/react/package.json (`@playmd/react`, private, `type: module`, `sideEffects: false`, `exports` to `dist/index.js` and `dist/index.d.ts`, peer `react ^19`, scripts `build`, `typecheck`, `measure:bundle`), packages/react/tsconfig.json (extends `tsconfig.base.json`, `lib: ["es2024", "dom"]`, `jsx: "react-jsx"`, `rootDir: src`, `outDir: dist`) and packages/react/tsconfig.test.json (as packages/core/tsconfig.test.json)
- [ ] T003 Add the react dependencies to packages/react/package.json: runtime `hast-util-to-jsx-runtime` and `@playmd/core` (`workspace:*`); dev `react`, `react-dom`, `@types/react`, `@types/react-dom`, `remark-gfm`, `remark-toc`, `rehype-raw`, `rehype-starry-night`, `jsdom`, `@testing-library/react` at the versions in research.md R6 and R7; install and check the new lockfile entries (depends on T002)
- [ ] T004 [P] Extend `include` in vitest.config.ts to `packages/*/{src,test}/**/*.test.{ts,tsx}`
- [ ] T005 [P] Add a Biome override for `packages/react/**` in biome.json: `noRestrictedImports` errors on `next`, `next/*` and `@playmd/plugin-*`, with a message that names the dependency direction in ARCHITECTURE.md (research R10)
- [ ] T006 Write packages/react/test/gates.test.ts: a probe importing `next` in a scratch folder under packages/react/src fails Biome with `noRestrictedImports`, and a plain module passes (FR-011); same pattern as packages/core/test/gates.test.ts (depends on T003, T005)

**Checkpoint**: `pnpm verify` green with the new package empty but configured

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The core pipeline from a string to a hast tree, and the ported suite as the
failing target

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [ ] T007 [P] Define the core types in packages/core/src/types.ts: `CoreOptions` with the core fields of data-model.md `Options` (`Options.children`, `Options.remarkPlugins`, `Options.rehypePlugins`, `Options.remarkRehypeOptions`, `Options.urlTransform`, `Options.allowedElements`, `Options.disallowedElements`, `Options.allowElement`, `Options.unwrapDisallowed`, `Options.skipHtml`), `UrlTransform` (data-model.md `UrlTransform`), `BlockKind` (data-model.md `BlockKind.name`, `BlockKind.where`) and `Plugin` (data-model.md `Plugin.name`, `Plugin.blockKinds`); signatures as contracts/public-api.md
- [ ] T008 Port react-markdown's test.jsx at commit `f9ca66e` to packages/react/test/react-markdown-parity.test.tsx: keep the MIT license header and copyright line, add `// @vitest-environment jsdom`, drop `global-jsdom/register`, import `{ Markdown, MarkdownAsync, MarkdownHooks, defaultUrlTransform }` from `@playmd/react`, keep every case title and expected string byte for byte; run it and confirm it fails because the exports do not exist (research R6; depends on T003, T004)
- [ ] T009 [P] Write packages/core/test/create-file.test.ts: a string passes through; `null` and `undefined` give `''`; a number and a boolean throw react-markdown's message (data-model.md `Options.children`); `a\r\nb` and `a\rb` give `a\nb` (FR-002); run and see it fail
- [ ] T010 [P] Write packages/core/test/url-transform.test.ts for react-markdown's rules of data-model.md `UrlTransform`: relative URLs kept, the six safe protocols kept in any case, `javascript:`, `vbscript:`, `file:` emptied, a colon after `/`, `?` or `#` counts as relative, `''` stays `''`; run and see it fail
- [ ] T011 Implement packages/core/src/create-file.ts, ported from react-markdown's `createFile` with its MIT header, plus stage 0 normalization; `throw new Error` replaces `devlop` (research R7) (depends on T007, T009)
- [ ] T012 Implement `defaultUrlTransform` in packages/core/src/url-transform.ts, ported with its MIT header, react-markdown's rule only for now (depends on T007, T010)
- [ ] T013 Implement packages/core/src/create-processor.ts, ported from `createProcessor` with its MIT header: `remark-parse`, then data-model.md `Options.remarkPlugins`, then `remark-rehype` with data-model.md `Options.remarkRehypeOptions`, then `Options.rehypePlugins`; no GFM (FR-005) (depends on T007)
- [ ] T014 Implement packages/core/src/filter-tree.ts, ported from the visitor in `post` with its MIT header: `raw` nodes become text, and each URL attribute listed by `html-url-attributes` goes through data-model.md `Options.urlTransform` (default `defaultUrlTransform`); the other filters arrive in US2 (depends on T012)
- [ ] T015 Implement `toHastSync` and `toHast` in packages/core/src/to-hast.ts and export the contract's core API from packages/core/src/index.ts (depends on T011, T013, T014)

**Checkpoint**: `pnpm vitest run packages/core` passes in the Node environment; the parity
file still fails (no React package code yet)

---

## Phase 3: User Story 1 - Render plain markdown on the server (Priority: P1) 🎯 MVP

**Goal**: `<Markdown>` renders every plain construct to the same HTML as react-markdown

**Independent Test**: the parity cases from "should work" to "should support hash (`#`) in
a URL", and the four `children` cases, pass

### Implementation for User Story 1

- [ ] T016 [US1] Implement packages/react/src/to-react.ts, ported from the last line of `post` with its MIT header: `toJsxRuntime` with `Fragment`, `jsx`, `jsxs`, `ignoreInvalidStyle: true`, `passKeys: true`, `passNode: true` (depends on T015)
- [ ] T017 [US1] Implement `Markdown` in packages/react/src/markdown.ts: `toHastSync`, then `to-react` (depends on T016)
- [ ] T018 [US1] Export `Markdown` and `defaultUrlTransform` from packages/react/src/index.ts (depends on T017)
- [ ] T019 [US1] Run packages/react/test/react-markdown-parity.test.tsx and make the plain-construct, URL-safety and `children` cases pass, fixing the core or react code, never the expected strings; list any case that cannot pass for the differences page (depends on T018)

**Checkpoint**: User Story 1 works on its own: plain markdown renders on a server

---

## Phase 4: User Story 2 - Keep control of the output (Priority: P1)

**Goal**: Every react-markdown prop works, and remote images are blocked by default with
one switch to allow them

**Independent Test**: the parity cases on `urlTransform`, `skipHtml`, `allowedElements`,
`disallowedElements`, `allowElement`, `unwrapDisallowed`, `remarkRehypeOptions`,
`components`, plugins, properties, SVG, comments and the removed props pass, and
packages/react/test/remote-images.test.tsx passes

### Tests for User Story 2

- [ ] T020 [P] [US2] Write packages/core/test/filter-tree.test.ts with no React: the 17 removed props of data-model.md `Options` throw react-markdown's messages; both data-model.md `Options.allowedElements` and `Options.disallowedElements` set throws; `Options.allowElement`, `Options.unwrapDisallowed` and `Options.skipHtml` behave as data-model.md says; run and see it fail
- [ ] T021 [P] [US2] Write packages/react/test/remote-images.test.tsx: with no props, `![a](https://b.com/c.png)`, `![a](http://b.com/c.png)` and `![a](//b.com/c.png)` render `src=""`; `![a](/c.png)` and `![a](c.png)` keep `src`; a remote `href` on a link is kept; with `urlTransform={remoteImagesUrlTransform}` the remote `src` is kept; a custom `urlTransform` sees the remote URL unchanged (FR-008a, FR-008b, FR-008c); run and see it fail

### Implementation for User Story 2

- [ ] T022 [US2] Complete packages/core/src/filter-tree.ts: the removed-prop check, the both-lists check, `skipHtml`, then removal or unwrapping by data-model.md `Options.allowedElements`, `Options.disallowedElements`, `Options.allowElement`, `Options.unwrapDisallowed`, in react-markdown's order (depends on T020)
- [ ] T023 [US2] Add the remote-image rule of data-model.md `UrlTransform` (`defaultUrlTransform` row) to packages/core/src/url-transform.ts, add `remoteImagesUrlTransform` (react-markdown's function unchanged), export it from packages/core/src/index.ts and packages/react/src/index.ts (research R2; depends on T021)
- [ ] T024 [US2] Pass data-model.md `Options.components` through packages/react/src/to-react.ts and type `MarkdownOptions` in packages/react/src/markdown.ts as contracts/public-api.md (depends on T022)
- [ ] T025 [US2] Run the parity file and make the US2 cases above pass, under the same rule as T019 (depends on T023, T024)

**Checkpoint**: User Stories 1 and 2 pass; every prop of FR-006 works

---

## Phase 5: User Story 3 - Use async plugins (Priority: P2)

**Goal**: `MarkdownAsync` on a server and `MarkdownHooks` in a browser, as in react-markdown

**Independent Test**: the 3 `MarkdownAsync` and 5 `MarkdownHooks` cases pass

### Implementation for User Story 3

- [ ] T026 [US3] Implement `MarkdownAsync` in packages/react/src/markdown-async.ts: `await toHast`, then `to-react`; export it from packages/react/src/index.ts (depends on T025)
- [ ] T027 [US3] Implement `MarkdownHooks` in packages/react/src/markdown-hooks.ts, ported with its MIT header, first line `"use client"`: processor memoized on the plugin and option props, run on `children` change with cancellation, error rethrown, data-model.md `Options.fallback` until done; export it from packages/react/src/index.ts (research R5; depends on T025)
- [ ] T028 [US3] Run the parity file and make the async and hooks cases pass; mark "should expose the public api" as changed, with the reason in a comment (named exports, `remoteImagesUrlTransform` added) and the expected list from contracts/public-api.md (depends on T026, T027)
- [ ] T029 [US3] Run `pnpm build` and confirm packages/react/dist/markdown-hooks.js starts with `"use client"` and packages/react/dist/index.js has no default export (depends on T028)

**Checkpoint**: all 87 cases run; each passes or is a marked difference (SC-001)

---

## Phase 6: User Story 4 - Know every difference before switching (Priority: P2)

**Goal**: One page lists every difference from react-markdown 10.1.0

**Independent Test**: every case marked changed or skipped in the parity file appears on the
page, and every row on the page names a case or test that shows it (SC-002)

### Implementation for User Story 4

- [ ] T030 [US4] Write docs/reference/react-markdown-parity.md: one row per difference with the fields of data-model.md `Difference record` (Topic, react-markdown 10.1.0, playmd, Why, Shown by), at least the default export, the remote-image rule and `remoteImagesUrlTransform`, the React peer range `^19`, and every case whose data-model.md `Parity case.status` is `changed` or `skipped`, with `Parity case.reason`; add the case count (87) and the commit (depends on T028)
- [ ] T031 [P] [US4] Add react-markdown 10.1.0 under Reused code in docs/reference/prior-art.md: license MIT, the files ported (`lib/index.js`, `test.jsx` at `f9ca66e`) and where each lives here (rule 7)
- [ ] T032 [P] [US4] Link the parity page and the baseline page from docs/index.md under Reference

**Checkpoint**: a reader can see every difference before switching

---

## Phase 7: User Story 5 - A core that later slices build on (Priority: P3)

**Goal**: The core runs on its own with no DOM and no React, and exposes the plugin types

**Independent Test**: packages/core/test/to-hast.test.ts passes in the Node environment

### Tests for User Story 5

- [ ] T033 [US5] Write packages/core/test/to-hast.test.ts: `toHastSync` and `toHast` return the same tree for the same input; `a\r\nb` and `a\nb` give the same tree; `~a~` without a plugin is not a `del` element (FR-005); an async rehype plugin works with `toHast`; a throwing plugin propagates its error (ADR 0008 amendment); it runs in the default Node environment (SC-004)

### Implementation for User Story 5

- [ ] T034 [US5] Export `Plugin` and `BlockKind` types from packages/core/src/index.ts as data-model.md `Plugin` and `BlockKind` (`Plugin.name`, `Plugin.blockKinds`, `BlockKind.name`, `BlockKind.where`), and fix whatever T033 shows (depends on T033)

**Checkpoint**: all five stories pass

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: The size baseline, the status docs, and the full check

- [ ] T035 Write packages/react/scripts/measure-bundle.mjs: a vite 8.4.1 library build of a one-line entry rendering `<Markdown>`, with `react`, `react-dom` and `react/jsx-runtime` external, minified; print raw and gzip sizes; wire it as `measure:bundle` in packages/react/package.json (research R9)
- [ ] T036 Record the baseline in docs/reference/bundle-baseline.md: sizes, date, Node, pnpm and package versions, and the exact command (FR-015) (depends on T035)
- [ ] T037 [P] Update ARCHITECTURE.md: the header says what exists after S1, and stage 3 no longer lists GFM as part of the core parse (FR-016, FR-005)
- [ ] T038 [P] Update AGENTS.md: the status line, and "Installed so far" under Stack (FR-016)
- [ ] T039 [P] Update docs/product/roadmap.md: S1 status, and the suite count corrected to 87 cases at `f9ca66e` (FR-016)
- [ ] T040 Run `pnpm verify` and `pnpm build` on Windows and walk quickstart.md steps 1 to 6; CI on Linux runs after the user pushes (SC-005)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: none; T003 needs T002, T006 needs T003 and T005
- **Foundational (Phase 2)**: needs Setup; blocks every story
- **US1 (Phase 3)**: needs Foundational
- **US2 (Phase 4)**: needs US1 (`to-react.ts` and `markdown.ts` exist to pass components through)
- **US3 (Phase 5)**: needs US2 (the async components share `to-react` and the full filter)
- **US4 (Phase 6)**: needs US3 (the list of differences is final only when every case runs)
- **US5 (Phase 7)**: needs Foundational only; can run beside US1 to US4
- **Polish (Phase 8)**: needs all stories

### User Story Dependencies

US1 → US2 → US3 → US4 is a chain: each story adds to the same two packages, and the
parity file is one file. US5 is independent of the React stories.

### Within Each User Story

- Tests are written and fail before the implementation they cover
- Expected strings from react-markdown's suite are never edited to make a case pass; a case
  that must differ is marked with its reason and goes to the parity page
- `pnpm verify` green before a story is marked done

### Parallel Opportunities

- T004 and T005 (different config files)
- T007, T009 and T010 (types and two test files)
- T020 and T021 (core and react test files)
- T031 and T032 (two doc files), T037 to T039 (three doc files)
- Phase 7 (US5) beside Phases 3 to 6

---

## Parallel Example: User Story 2

```bash
Task: "Write packages/core/test/filter-tree.test.ts (removed props, both lists, allowElement, unwrapDisallowed, skipHtml)"
Task: "Write packages/react/test/remote-images.test.tsx (FR-008a, FR-008b, FR-008c)"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1 Setup, Phase 2 Foundational
2. Phase 3: plain markdown renders on a server like react-markdown
3. Stop and check: the US1 cases pass, `pnpm verify` green

### Incremental Delivery

1. Setup + Foundational: the core turns markdown into a tree
2. US1: drop-in for plain markdown (MVP)
3. US2: every prop, and the remote-image default
4. US3: async plugins on server and browser
5. US4: the differences page; US5 alongside
6. Polish: baseline and status docs; S1 closes when CI is green

### Commits

One commit per task group that leaves `pnpm verify` green, conventional messages
(`feat(core): ...`, `feat(react): ...`, `test(react): ...`, `docs: ...`), only when the user
asks.

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps a task to a user story for traceability
- The parity file is the acceptance test; do not split or rename its cases
- Stop at any checkpoint to validate
