---

description: "Tasks for S3a: visual plugin foundation"
---

# Tasks: Visual plugin foundation

**Input**: Design documents from `specs/003-visual-plugins/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/public-api.md](contracts/public-api.md),
[quickstart.md](quickstart.md)

**Tests**: Included. The roadmap's "Done when" lines and the spec's SC-001 to SC-010 are tests,
and the constitution requires logic to ship test first. Each test task runs, and fails for the
right reason, before the implementation task after it.

**Organization**: Grouped by user story.

- Phase 2 builds the contract and stages 4 to 7 against test doubles: kinds written inside the
  tests, with no engine.
- US1 adds the math and code plugins.
- US2 adds the sanitizer and the browser suite.
- US3 and US4 prove the hosts and the pending and error paths on real plugins.
- US5 adds columns and ink.
- US6 adds the bundle test.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependencies)
- **[Story]**: the user story the task belongs to (US1 to US6)
- Paths are relative to the repo root.

Every new package version is checked before install, as in research R1:

- the exact name;
- OSV, including `MAL-` advisories;
- a release older than 24 hours;
- no install-time lifecycle script.

After each install, every new lockfile entry is queried against OSV with the
old-lock/new-lock comparison used in S1 and S2.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: packages, dependencies, gates and fixtures

- [X] T001 Create the package skeletons:
  - `packages/plugin-math`, `packages/plugin-code`, `packages/plugin-columns` and
    `packages/plugin-ink`;
  - in each: `package.json` (`@playmd/plugin-*`, `private`, `type: module`,
    `sideEffects: false`, `exports` to `dist`, `build` and `typecheck` scripts as in
    packages/core/package.json, a dependency on `@playmd/core` `workspace:*`);
  - in each: `tsconfig.json` and `tsconfig.test.json` extending tsconfig.base.json with
    `lib: ["es2024"]`, and `src/index.ts` with no exports yet.
- [X] T002 Extend the no-DOM, no-React gate to `packages/plugin-*/**`:
  - in biome.json, the `noRestrictedImports` override and the `node:` rule that core has;
  - in packages/core/test/gates.test.ts, a probe in each plugin package that must fail lint
    and `tsc`;
  - in vitest.config.ts, the four source aliases (the existing `include` pattern already
    covers the new packages).
- [X] T003 Add the dependencies after the checks above (research R1), each pinned exactly:
  - packages/core/package.json: `hast-util-from-html` 2.1.0 and `css-tree` 3.2.1 (with
    `@types/css-tree` if the package ships no types);
  - packages/plugin-math/package.json: `katex` 0.19.1 and `mdast-util-math` 3.0.0;
  - packages/plugin-code/package.json: Shiki 4.6.1 (`@shikijs/core`,
    `@shikijs/engine-javascript`, `@shikijs/langs`, `@shikijs/themes`);
  - packages/plugin-columns/package.json: `zod` 4.6.7;
  - root package.json, as a dev dependency: `playwright-core` 1.65.2.

  Then:
  - run `pnpm install`;
  - fail the task if `source-map-js` in pnpm-lock.yaml is below 1.2.2;
  - check every new lockfile entry against OSV;
  - read `katex`'s and `@shikijs/core`'s `.d.ts`, and record in research.md R8 whether the
    `[unverified]` names exist (the KaTeX options, `createCssVariablesTheme`,
    `createJavaScriptRegexEngine`);
  - read KaTeX's handling of untrusted commands (`\href`, `\htmlClass`) with `trust: false`:
    thrown, or drawn as an error inside the formula. Record the answer in research.md R8.
- [X] T004 [P] Write the fixtures in packages/core/test/fixtures/blocks/:
  - `math.md`, `code.md`, `columns.md`, `ink.md`, `errors.md` and `all-blocks.md`, with the
    content listed in data-model.md Fixtures;
  - `math.md` holds at least 5 price forms (`$5`, `$5 and $10`, `$ 5`, `$20,000 and $30,000`,
    `US$3`) and `\$`;
  - each file has a comment line at the top saying it was written for this repo (FR-023).

**Checkpoint**: `pnpm verify` is green with four empty packages, and the gate probes fail where
they should.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: the plugin contract and stages 4 to 7, built and tested with test-double kinds.
No real engine yet.

### Tests for the foundation

- [X] T005 [P] Write packages/core/test/plugins.test.ts. With a plugin name listed twice
  (data-model.md `Plugin.name`), two kinds with one name (`BlockKind.name`), or two kinds
  matching one fence language, container or node (`BlockKind.match`), `isSyntaxOn` throws.
  The message names both plugins, in the wording of contracts/public-api.md. One kind with
  `fence: "*"` and one with `fence: ["math"]` do not conflict. A kind with both `draw` and
  `layout`, or with neither, throws at setup (data-model.md `BlockKind.draw`,
  `BlockKind.layout`).
- [X] T006 [P] Write packages/core/test/info-string.test.ts for `parseInfoString`
  (data-model.md InfoString):
  - `python {run=auto kernel="py 3" flag}`;
  - a language with no list, and a list with no language;
  - `python {run=}` and an unclosed `{`: the language is kept, `malformed` is set, and
    `attributes` is empty;
  - quoted values containing `\"`;
  - 2,000 seeded random strings, none of which throws.
- [X] T007 [P] Write packages/core/test/theme.test.ts:
  - `themeId` is equal for two themes with the same values in a different key order, and
    differs when one colour differs (data-model.md `EngineTheme`);
  - `scopeOf` returns lowercase, at most 14 characters, starts with `pm-`, and is stable for
    the same input and different for another `position` (data-model.md Scope).
- [X] T008 [P] Write packages/core/test/resolve.test.ts with test-double kinds (a fence kind, a
  container kind, a `layout` kind, and a kind whose `parse` throws):
  - a matched fence becomes `playmd-block` holding `ready`, with `position` and
    `attributesKey` per data-model.md `ResolvedBlock`;
  - `incomplete: true` makes every matched block `pending`, and `parse` is called 0 times
    (FR-005);
  - a fence not closed in a streamed block is `pending`;
  - the same fence in a static render is `fallback` with no draw;
  - `parse` returning `ok: false` with a `line` gives `error` with the document line
    (data-model.md `BlockInput.line`, `ParseResult`);
  - a throwing `parse` gives `error` and `toHastSync` does not throw (FR-007);
  - a source over `BlockKind.limits.maxSourceLength` gives `fallback` with the note "too
    large to draw";
  - with no plugin, the output equals S2's for every file in fixtures/streaming (FR-004);
  - `playmd-block` survives `allowedElements: ["p"]`.
- [X] T009 [P] Write packages/core/test/hosts.test.ts (foundation part) with a counting
  test-double kind that returns a `trusted-hast` poster:
  - `where: "browser"` through `createServerHost` gives the fallback and 0 draws (FR-009);
  - a throwing or rejecting `draw` gives the fallback, and `toHast` resolves;
  - the same block drawn twice calls `draw` once (FR-010, data-model.md `RenderHost.cacheSize`
    and the cache key);
  - two concurrent requests for one key call it once;
  - a new theme calls it again;
  - the LRU evicts past `cacheSize`;
  - a kind whose `draw` returns an `svg` poster that `sanitizeSvg` rejects (two roots; over
    2,000,000 characters) shows `pre.playmd-fallback` with its source, and no element of the
    raw SVG is in the tree (FR-013). This case goes red until T035.
- [X] T010 [P] Write packages/core/test/seal-trusted.test.ts for `seal` with `trusted-html` and
  `trusted-hast` (research R6):
  - `script`, `style`, `iframe`, `object`, `embed`, `foreignObject`, `link` and `meta` are
    dropped;
  - every `on*` attribute, `href`, `src`, `xlink:href`, `action`, `formaction` and `id` is
    dropped;
  - a `style` value holding `url(`, `expression(`, `@import`, `\` or `<` is dropped;
  - KaTeX-shaped `style="height:1em;vertical-align:-0.25em"` is kept;
  - `isSealed` is true for the result and false for an equal tree built by hand.
- [X] T011 [P] Write packages/react/test/emit-sealed.test-d.ts: `// @ts-expect-error` on
  `emitSealed({ type: "root", children: [] })` and on a variable typed `Root` (SC-007).
  Make sure `pnpm typecheck` includes `*.test-d.ts` in packages/react/tsconfig.test.json.
- [X] T012 [P] Write packages/react/test/block-slot.test.tsx with a test-double plugin:
  - `Markdown` shows `div.playmd-pending` for `pending`, and `div.playmd-error` with kind,
    `line <n>`, reason and source for `error` (contracts/public-api.md);
  - for `ready`, it shows the source with `playmd-drawing`, then the sealed poster after the
    effect;
  - a hand-made tree passed to `emitSealed` renders the fallback;
  - `components={{ "playmd-block": X }}` throws the reserved-name error;
  - `renderToString(await MarkdownAsync({ ..., host: createServerHost() }))` holds the poster
    and no `playmd-drawing`.

### Implementation for the foundation

- [X] T013 Extend packages/core/src/types.ts:
  - `Plugin.markdown`, with `MarkdownExtension.micromarkExtensions`,
    `fromMarkdownExtensions`, `fenceMarkers` and `repair`;
  - `BlockKind` with `match`, `where`, `parse`, `draw`, `layout`, `fallback` and `limits`;
  - `BlockMatch`, `BlockInput`, `ParseResult`, `ResolvedBlock`, `Poster`, `RenderHost`,
    `DrawContext` and `LayoutContext`;
  - `CoreOptions.theme`, `host` and `incomplete`.

  Follow data-model.md for each of these, exactly. Keep S1's `BlockKind.name` and
  `where`.
- [X] T014 Write `resolvePlugins` in packages/core/src/plugins.ts. It covers:
  - the S2 entry check;
  - the duplicate checks of data-model.md `Plugin.name`, `BlockKind.name` and
    `BlockKind.match`;
  - the check that each kind has exactly one of data-model.md `BlockKind.draw` and
    `BlockKind.layout`;
  - a lookup from fence language, container kind and node type to kind, with a named language
    winning over `"*"`.

  Memoize it per options object (a `WeakMap`) and call it from `isSyntaxOn`. Continue until
  T005 passes.
- [X] T015 [P] Write packages/core/src/info-string.ts (`parseInfoString`, data-model.md
  InfoString) and export it, until T006 passes.
- [X] T016 [P] Write the following and export them per contracts/public-api.md, until T007
  passes:
  - packages/core/src/hash.ts (`cyrb53`, base 36);
  - packages/core/src/theme.ts (`EngineTheme`, `PaletteColor`, frozen `defaultLightTheme`
    and `defaultDarkTheme`, `themeId`);
  - packages/core/src/seal/scope.ts (`scopeOf`).

  Follow data-model.md `EngineTheme` and Scope.
- [X] T017 Write packages/core/src/resolve/fence-closed.ts. It decides whether a `code` node's
  source slice ends with a closing fence, using `fenceOpener` and `closesFence` from
  split/line-scanner.ts.
- [X] T018 Write packages/core/src/resolve/block-handlers.ts and
  packages/core/src/resolve/resolve-blocks.ts:
  - `remark-rehype` handlers turn matched `code`, `containerDirective` and plugin node types
    into `playmd-block` or `playmd-inline`, with the source as a text child;
  - then pending, error, fallback or ready per data-model.md `ResolvedBlock` (state,
    `position`, `attributesKey`), with `BlockInput.attributes` from `parseInfoString` or
    `ContainerData`;
  - `parse` is called per data-model.md `BlockKind.parse`, wrapped in `try`;
  - the default fallback is data-model.md `BlockKind.fallback`;
  - `BlockInput.line` and `BlockInput.display` per data-model.md;
  - the size cap is `BlockKind.limits`;
  - `layout` kinds apply children first, given `CoreOptions.theme` or `defaultLightTheme`.

  Wire both into packages/core/src/create-processor.ts. A consumer's own handlers still win.
- [X] T019 Make packages/core/src/filter-tree.ts keep `playmd-block` and `playmd-inline`
  whatever the filter props say (research R4). Continue until T008 passes.
- [X] T020 Write packages/core/src/seal/sealed.ts and packages/core/src/seal/seal-trusted.ts:
  - `sealed.ts`: the `unique symbol` brand, the `WeakSet` and `isSealed`;
  - `seal-trusted.ts`: `trusted-html` parsed with `hast-util-from-html` in fragment mode,
    then the guard of research R6;
  - add `seal(poster, { scope })` dispatching on `Poster.format`. The `svg` case returns
    `{ ok: false, reason: "sanitizeSvg not built yet" }` until T035.

  Continue until T010 passes.
- [X] T021 Write packages/core/src/host/lru.ts and packages/core/src/host/create-host.ts:
  - `createServerHost` and `createBrowserHost`, per data-model.md `RenderHost.side`, `theme`,
    `draw` and `cacheSize`;
  - a kind draws only where data-model.md `BlockKind.where` allows the host's `side`;
  - the cache key of data-model.md Host;
  - in-flight sharing;
  - it never rejects.

  In packages/core/src/to-hast.ts: when `host` is set, `toHast` draws every `ready` block,
  seals it with `scopeOf`, and puts the sealed tree in the block's `data.playmd.poster`. A
  failed draw or seal sets the fallback. Export per the contract, until T009 passes.
- [X] T022 Write the React side:
  - packages/react/src/emit-sealed.ts: `toJsxRuntime` with `space: "svg"` for an `svg` root,
    and the run-time `isSealed` check;
  - packages/react/src/host-context.tsx (`"use client"`): `PlaymdHostProvider`, and a default
    browser host made once per module;
  - packages/react/src/block-slot.tsx (`"use client"`): the pending, error and fallback
    boxes, a poster drawn on the server emitted directly, and otherwise a draw in an effect.

  Register `BlockSlot` for both tag names in packages/react/src/to-react.ts, and throw on a
  consumer component named after either.
- [X] T023 Add `host` and `theme` to `MarkdownAsync` in packages/react/src/markdown-async.ts,
  and `theme` to `Markdown` and `MarkdownHooks`. Export `PlaymdHostProvider` and `emitSealed`
  from packages/react/src/index.ts. Update the public-API list in
  packages/react/test/react-markdown-parity.test.tsx and the new
  packages/core/test/public-api.test.ts. Continue until T011 and T012 pass.

**Checkpoint**: `pnpm verify` is green. The 87 parity cases and the S2 suites are unchanged.

---

## Phase 3: User Story 1 - Math and code arrive drawn (Priority: P1) 🎯 MVP

**Goal**: ```` ```math ````, `$$`, `$` and code fences are typeset or coloured in the server
HTML. Prices stay text.

**Independent Test**: quickstart scenarios 1 to 3.

### Tests for User Story 1

- [X] T024 [P] [US1] Write packages/plugin-math/test/dollars.test.ts on fixtures/blocks/math.md:
  - every `$...$` becomes `playmd-inline` of kind `math-inline`;
  - `$$...$$` inside a paragraph is `math-inline` with display;
  - a `$$` fence is `playmd-block`;
  - the price forms and `\$` stay text (SC-010);
  - without the plugin, `$` stays text (FR-018);
  - `splitBlocks` with the plugin's `fenceMarkers` keeps a `$$` block, blank lines included,
    as one block, and it is open until its closer line ends (data-model.md
    `MarkdownExtension.fenceMarkers`);
  - `repairBlock` with the plugin's repair closes `the energy $E = mc` and leaves
    `it costs $5 and` unchanged (data-model.md `MarkdownExtension.repair`).
- [X] T025 [P] [US1] Write packages/plugin-math/test/math.test.ts:
  - through `createServerHost`, `toHast` yields `.katex` markup, and the MathML `annotation`
    holds the source (US1 scenario 1);
  - an empty block draws empty with no engine call;
  - `\href{javascript:alert(1)}{x}`, `\htmlClass{a}{b}`, `\url{...}` and
    `\includegraphics{...}` leave no link, class or image in the output, and show as T003
    recorded: an error inside the formula, or an `error` block;
  - `\color{red}` keeps a colour style;
  - `\frac{` is `error` with KaTeX's reason;
  - a 20,001-character formula is `fallback`.
- [X] T026 [P] [US1] Write packages/plugin-code/test/code.test.ts:
  - `python` and `ts` fences yield a Shiki `pre` with coloured spans, and the code text is
    unchanged (the text content equals the source);
  - an unknown language, no language, and attributes only each give a plain `pre > code`
    with no error (FR-019);
  - `python {run=}` renders as Python code;
  - a 100,001-character block is `fallback`;
  - a consumer's `languages` map replaces the built-in one;
  - two themes with different `EngineTheme.code` colours give different token colours for the
    same fence, and no colour in the output is absent from the theme (FR-022).
- [X] T027 [P] [US1] Write packages/react/test/server-posters.test.tsx: `renderToString` of
  `await MarkdownAsync` on all-blocks.md, with the math and code plugins and
  `createServerHost()`, holds every formula and coloured code block, with no `playmd-drawing`
  (SC-001).

### Implementation for User Story 1

- [X] T028 [US1] Port into packages/plugin-math/src/syntax/:
  - `math-text.ts` and `math-flow.ts` from `micromark-extension-math` 3.1.0 `dev/lib`, each
    with its MIT header;
  - add Pandoc's dollar rule and inline `$$` (research R2);
  - write packages/plugin-math/src/repair-dollars.ts.

  Add `fenceMarkers` support to packages/core/src/split/line-scanner.ts and
  packages/core/src/split/split-blocks.ts, per data-model.md `MarkdownExtension.fenceMarkers`
  (a run of one character, at least 2 long; a closer of at least as many). Add `repairs` to packages/core/src/repair-block.ts,
  with the "only appends" check of data-model.md `MarkdownExtension.repair`. Continue until
  T024 passes.
- [X] T029 [US1] Write packages/plugin-math/src/math-plugin.ts:
  - `mathPlugin(options)` with the kinds `math` and `math-inline` (contracts/public-api.md);
  - `parse` takes the source string;
  - `draw` calls `katex.renderToString` with the options of research R8 and returns
    `trusted-html`;
  - a `ParseError` becomes `ok: false`;
  - `limits.maxSourceLength` is 20,000.

  Continue until T025 passes.
- [X] T030 [US1] Write packages/plugin-code/src/languages.ts (the curated map of research R8,
  as dynamic imports of `@shikijs/langs/<name>`) and packages/plugin-code/src/code-plugin.ts:
  - `createHighlighterCore` with the JS regex engine, created once per plugin instance;
  - `codeToHast`, returned as `trusted-hast`;
  - colours from data-model.md `EngineTheme.code`, per research R8;
  - an unknown language or a refused grammar resolves to `fallback`;
  - `limits.maxSourceLength` is 100,000.

  Continue until T026 and T027 pass.

**Checkpoint**: US1 works end to end on the server path.

---

## Phase 4: User Story 2 - An engine picture cannot attack the page (Priority: P1)

**Goal**: `sanitizeSvg` per ADR 0009, proven in a real browser through `emitSealed`.

**Independent Test**: quickstart scenarios 4 to 6.

### Tests for User Story 2

- [X] T031 [P] [US2] Write packages/core/test/sanitize-svg.test.ts, one `describe` per ADR 0009
  rule 1 to 8:
  - exactly one root `svg`, and a second root is rejected;
  - the 37 elements, with dropped subtrees;
  - the attribute allowlist (no `on*`, `xmlns`, `data-*`);
  - URL rules for `a`, `use`, `textPath` and `image`;
  - scoping of `id`, `#id`, `url(#id)`, selectors, keyframes and declared fonts;
  - the CSS at-rules, properties and pseudo-classes, and the whole-`<style>` drop on `\`, `<`,
    `@import` or `expression(`;
  - the caps at 2,000,000 characters and 100 levels;
  - the 4 `benignChecks` keep their link, mailto, gradient and image;
  - the 20 corpus files are accepted (their seal time is measured in T054), and `dropped` equals
    fixtures/sanitize-svg/dropped.json exactly (data-model.md `SealedTree.dropped`, FR-017).
- [X] T032 [P] [US2] Write packages/core/test/fixtures/sanitize-svg/dropped.json from the README's S0
  list (research R14). Each entry is listed in the README or explained in the commit message.
- [X] T033 [P] [US2] Write packages/core/test-browser/page/ (vite entry, `react-dom/client`,
  `emitSealed`, a raw sink for the control that sets the payload string as `innerHTML` of a
  container as the S0 prototype did, kept in `test-browser/page/` and never exported, a canary
  element with D2's class names)
  and packages/core/test-browser/run.mjs:
  - a Node HTTP server on `127.0.0.1:18112` counting `/hit` labels and serving the built page;
  - `playwright-core` with `channel: "chrome"`, then `msedge`, then `PLAYMD_BROWSER`;
  - with none found, it exits non-zero with the message of research R10.
- [X] T034 [US2] Write packages/core/test-browser/hostile.spec.mjs. For each of the 31 payloads
  on a fresh page: render, hover, click, wait 500 ms, then run two checks.
  - Control (raw): every hit label, CSS change and global that ADR 0009 recorded appears
    (20, 2, 1). A label beyond that list, or a missing one, fails the run and is recorded in
    ADR 0009 by amendment; the assertion is not loosened.
  - Sealed: 0 hits, the computed styles of `body` and the canary unchanged,
    `window.unsetGlobal` undefined, and no new node outside the root `svg` (SC-003).

  Also two corpus SVGs with the same ids on one page, each filled from its own gradient (US2
  scenario 4). Add `test:browser` to the root package.json, and make `verify` run it last.

### Implementation for User Story 2

- [X] T035 [US2] Write packages/core/src/seal/svg-allowlists.ts,
  packages/core/src/seal/sanitize-css.ts (css-tree) and packages/core/src/seal/sanitize-svg.ts,
  per ADR 0009 rules 1 to 8. Return `dropped` per data-model.md SealedTree. Wire the `svg` case
  of `seal`, and export `sanitizeSvg`. Continue until T031 and T034 pass.

**Checkpoint**: `pnpm verify`, including `test:browser`, is green.

---

## Phase 5: User Story 3 - The server and the browser draw the same blocks (Priority: P2)

**Goal**: one block tree through both hosts, and a fallback where a kind cannot draw.

**Independent Test**: quickstart scenarios 7 and 8.

### Tests for User Story 3

- [X] T036 [P] [US3] Extend packages/core/test/hosts.test.ts:
  - `toHast(all-blocks.md)` with the math and code plugins, through `createServerHost` and
    through `createBrowserHost` with the same theme, gives equal trees, scopes and posters
    included (SC-002, FR-011, FR-015);
  - a test kind with `where: "browser"` shows its source in `pre.playmd-fallback` through the
    server host, and is drawn through the browser host (US3 scenario 2);
  - a math block drawn twice calls KaTeX once (US3 scenario 4).
- [X] T037 [P] [US3] Write packages/react/test/hydrate-posters.test.tsx:
  - the HTML of `MarkdownAsync` with a server host, hydrated with `hydrateRoot` and `Markdown`
    on the same text, gives no hydration mismatch;
  - `BlockSlot` emits the server poster without calling `draw`.

### Implementation for User Story 3

- [X] T038 [US3] Fix whatever T036 and T037 expose in packages/core/src/host/create-host.ts,
  packages/core/src/to-hast.ts or packages/react/src/block-slot.tsx. Typical causes:
  - a scope taken from a block-relative position;
  - a poster not carried through hydration.

  Record the cause in the commit message.

**Checkpoint**: SC-002 holds.

---

## Phase 6: User Story 4 - Broken and unfinished blocks stay calm (Priority: P2)

**Goal**: nothing draws while streaming, and complete broken blocks show an error box.

**Independent Test**: quickstart scenarios 9 and 10.

### Tests for User Story 4

- [X] T039 [P] [US4] Write packages/react/test/streaming-posters.test.tsx:
  - all-blocks.md is fed one character at a time with every plugin on, with counting doubles
    wrapped around the real `draw` functions;
  - 0 calls while `isStreaming` (SC-005);
  - after it is cleared, exactly one call per visual block;
  - no `div.playmd-error` appears on any prefix (US4 scenario 2);
  - the final HTML equals a non-streaming render of the full text.
- [X] T040 [P] [US4] Extend packages/core/test/resolve.test.ts on errors.md:
  - each invalid block is `error` with kind, document line and reason, and the blocks around
    it are present (SC-008);
  - a kind that declares unknown attributes an error reports them;
  - a kind that ignores them copies none to the output (US4 scenario 4).
  Done: the attribute cases are in resolve.test.ts with test doubles; errors.md itself needs
  KaTeX, which core cannot import, so its case is in packages/plugin-math/test/math.test.ts.

### Implementation for User Story 4

- [X] T041 [US4] In packages/react/src/streaming-markdown.tsx:
  - pass `incomplete` per block;
  - add `Block.start` to the positions of each block's tree, so scopes match the
    non-streaming render (data-model.md `ResolvedBlock.position`, research R5);
  - pass the plugins' `fenceMarkers` and `repairs` to `splitBlocks` and `repairBlock`.

  Continue until T039 and T040 pass.

**Checkpoint**: SC-005 and SC-008 hold.

---

## Phase 7: User Story 5 - Columns and colour follow the theme (Priority: P2)

**Goal**: `::: columns` lays out, and spans take their colours from the theme only.

**Independent Test**: quickstart scenario 11.

### Tests for User Story 5

- [X] T042 [P] [US5] Write packages/plugin-columns/test/columns.test.ts on columns.md:
  - `width="40%"` and `width="60%"` become `flex: 0 0 40%` and `flex: 0 0 60%` in a flex row;
  - an invalid width (`0%`, `120%`, `40px`, `abc`) leaves the column flexible (data-model.md
    ColumnsOptions, column `width`);
  - a width below `minColumnWidth` is raised to it;
  - columns past `maxColumns` wrap;
  - nested columns lay out at each level;
  - a stray `column` stays a plain `div`;
  - nothing throws.
- [X] T043 [P] [US5] Write packages/plugin-ink/test/ink.test.ts on ink.md:
  - each palette colour and `bg-` colour, and `==x==`, gets `color` or `background-color`
    from the theme (data-model.md `EngineTheme.palette`);
  - a second theme gives the second theme's values;
  - a theme lacking a colour leaves the span unstyled;
  - a `style` attribute, an `onclick` and a class outside the palette never reach the output
    (FR-021).

### Implementation for User Story 5

- [X] T044 [P] [US5] Write packages/plugin-columns/src/columns-plugin.ts: `columnsPlugin`, with
  `syntax: true` and a `layout` kind on container `columns`. It validates `width` with
  `zod/mini`, per data-model.md ColumnsOptions `maxColumns` and `minColumnWidth`. Continue
  until T042 passes.
- [X] T045 [P] [US5] Write packages/plugin-ink/src/ink-plugin.ts: `inkPlugin`, with
  `syntax: true` and the `layout` kinds `ink` and `ink-highlight`, whose styles come from
  `LayoutContext.theme`. Continue until T043 passes.

**Checkpoint**: US5 scenarios 1 to 4 hold.

---

## Phase 8: User Story 6 - A math-only page ships no heavy engine (Priority: P3)

**Goal**: the goal-2 bundle test.

**Independent Test**: quickstart scenario 12.

- [X] T046 [P] [US6] Write packages/react/scripts/entries/math-only.js, code-only.js and all.js.
  Make packages/react/scripts/measure-bundle.mjs build and report each entry (research R12).
- [X] T047 [US6] Write packages/react/test/bundle.test.ts:
  - vite builds `math-only` with the source aliases;
  - the initial chunk's module ids hold none of `pyodide`, `codemirror`, `echarts`, `shiki`,
    `@shikijs`, `plugin-code`, `plugin-columns` or `plugin-ink` (SC-006, FR-025);
  - `code-only`'s initial chunk does not hold `@shikijs/langs/python`.

  Fix any import that drags a module in, and record the cause in the commit message.

**Checkpoint**: SC-006 holds.

---

## Phase 9: Polish & Cross-Cutting Concerns

- [X] T048 [P] Write docs/decisions/0010-code-fence-info-strings.md: the language first and a
  bare key as a flag; fenced divs and spans keep Pandoc's form; the reasons (agents and
  GitHub write ```` ```lang ````). Delete the info-string entry from docs/tech-debt.md in the
  same change (FR-024).
- [X] T049 [P] Append to docs/decisions/0008-render-pipeline-stages-owners-and-hosts.md the
  amendment of 2026-12-09:
  - the hosts live in core;
  - the scope inputs are the source, the theme id and the absolute position;
  - Electron's main process stays open.
- [X] T050 [P] Split S3 into S3a and S3b in docs/product/roadmap.md, assigning each "Done when"
  line as in plan.md's Constitution Check (FR-026).
- [X] T051 [P] Update docs/reference/block-format.md:
  - the `math` fence, `$` and `$$` with the dollar rule;
  - code fences and their info string (ADR 0010);
  - the `columns` and `column` attributes and limits;
  - ink's theme mapping;
  - the "proposed" status for the static kinds of this slice.
- [X] T052 [P] Update docs/reference/react-markdown-parity.md: the reserved tag names
  `playmd-block` and `playmd-inline`, their bypass of the filter props, and the new
  `MarkdownAsync` `host` and `theme` props.
- [X] T053 [P] Add `micromark-extension-math` 3.1.0 to Reused code in
  docs/reference/prior-art.md, with the files ported and the change made.
- [X] T054 Measure, with production React:
  - KaTeX and Shiki time for blocks of 1, 5, 20 and 100 KB, to confirm or change the caps of
    research R11;
  - the S2 render cost with no plugins (no more than 10% over S2's);
  - `sanitizeSvg` time for each of the 20 corpus files (ADR 0008 recorded under 16 ms each).

  Record both in docs/reference/render-cost.md. Record the four bundle sizes beside S2's in
  docs/reference/bundle-baseline.md (SC-009).
- [X] T055 Update the status line and stages 4 to 7 "as built" in AGENTS.md and ARCHITECTURE.md:
  - the hosts live in core;
  - the install list in AGENTS.md "Stack";
  - the KaTeX CSS note.
- [X] T056 Run `pnpm verify` (including `test:browser`) and `pnpm build`. Walk quickstart.md's
  12 scenarios, and mark each task done only after verify is green.

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (Phase 1):** none. T003 must finish before any test that imports a new package.
- **Foundational (Phase 2):** after Setup, and it blocks every story.
- **US1 (Phase 3):** after Phase 2.
- **US2 (Phase 4):** after Phase 2, independent of US1. T035 needs T020's `seal`.
- **US3 (Phase 5):** after US1, because it uses the math and code plugins.
- **US4 (Phase 6):** after US1, because the streaming fixture uses real plugins. It can run
  beside US3.
- **US5 (Phase 7):** after Phase 2. It is independent of US1 to US4.
- **US6 (Phase 8):** after US1, because it needs plugin-math and plugin-code.
- **Polish (Phase 9):** T048 to T053 can start at any time after Phase 2. T054 to T056 come
  last.

### Within each story

The tests are written and fail first. Then the implementation runs until they pass. Then
`pnpm verify`.

### Parallel opportunities

- Phase 1: T004 runs beside T001 to T003.
- Phase 2: T005 to T012 are separate test files. T015 and T016 are independent.
- After Phase 2: US1, US2 and US5 can run in parallel.
- Polish: T048 to T053 are separate documents.

### Parallel example: User Story 1

```text
T024 dollars.test.ts   T025 math.test.ts   T026 code.test.ts   T027 server-posters.test.tsx
then T028 → T029 (plugin-math) beside T030 (plugin-code)
```

## Implementation Strategy

### MVP first (US1 on the foundation)

1. Phases 1 and 2: the contract, stages 4 to 7, and the hosts, with test doubles.
2. Phase 3: math and code drawn on the server. Stop and check quickstart scenarios 1 to 3.

### Incremental delivery

1. US2, the gate. It must be in place before S3b writes any SVG engine.
2. US3 and US4, the hosts agreeing and the streaming behaviour on real plugins.
3. US5, columns and ink.
4. US6, the bundle test.
5. Polish: the ADRs, the roadmap, the measurements and the status.

## Notes

- Do not run packages/core/test/gates.test.ts at the same time as `pnpm lint` or `pnpm build`.
- KaTeX's CSS is not imported by any package. It is the consumer's.
- Commit only when the user asks.
