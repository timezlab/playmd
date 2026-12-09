# Implementation Plan: Visual plugin foundation

**Branch**: `003-visual-plugins` (work on `main`, per `AGENTS.md`) | **Date**: 2026-12-09 |
**Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/003-visual-plugins/spec.md`

## Summary

S3a gives plugins their contract and runs ADR 0008's stages 4 to 7 on top of S2.

- **Stage 4 (resolve).** It turns every fence, container or node that a plugin's `BlockKind`
  matches into one `playmd-block` or `playmd-inline` element. The element holds a
  `ResolvedBlock`: `pending` while streaming, otherwise `error`, `fallback` or `ready`.
  Synchronous `layout` kinds (columns, ink) apply here.
- **Stage 5 (poster).** Drawn kinds go through a `RenderHost`. `createServerHost` and
  `createBrowserHost` both live in core: KaTeX and Shiki's JavaScript regex engine need no DOM,
  which settles ADR 0008's open question. Each host keeps an LRU of posters keyed by kind,
  source hash and theme.
- **Stage 6 (seal).** Engine SVG passes through `sanitizeSvg`, per ADR 0009 (parse5 and
  css-tree). KaTeX HTML and Shiki hast pass through a trusted-engine guard. Both produce a
  branded `SealedTree`, which is the only input React's `emitSealed` takes.
- **Stage 7 in React.**
  - `MarkdownAsync` with a server host puts posters into the static HTML.
  - `Markdown`, `MarkdownHooks` and the streaming renderer draw ready blocks in the browser,
    through a client `BlockSlot`.
- **Four plugin packages** ship with no React and no DOM: `plugin-math` (KaTeX, plus a port
  of `micromark-extension-math` with Pandoc's dollar rule), `plugin-code` (Shiki, with
  grammars loaded on demand), `plugin-columns` and `plugin-ink`.
- **The hostile suite** runs in the installed Chrome through `playwright-core`.

Decisions and evidence: [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 7.0.2, `strict`, ES2024 target, ESM (`nodenext`)

**Primary Dependencies**:

- core adds `hast-util-from-html` 2.1.0 and `css-tree` 3.2.1;
- plugin-math: `katex` 0.19.1 and `mdast-util-math` 3.0.0;
- plugin-code: Shiki 4.6.1 (`@shikijs/core`, `@shikijs/engine-javascript`, `@shikijs/langs`,
  `@shikijs/themes`);
- plugin-columns: `zod` 4.6.7 (`zod/mini`);
- dev: `playwright-core` 1.65.2.

All were checked on 2026-12-09 (research R1).

**Storage**: N/A (an in-memory LRU per host)

**Testing**:

- vitest 5.1.2, with jsdom 31 for React tests;
- `tsc` type tests (`*.test-d.ts`);
- `pnpm test:browser`: `playwright-core` driving the installed Chrome 158 against a
  vite-built page, for the hostile suite.

**Target Platform**: Node 22.22+ (server host) and modern browsers (browser host); Electron's
renderer counts as a browser

**Project Type**: library (pnpm workspace: core, react, and four new `plugin-*` packages)

**Performance Goals**:

- SC-001 to SC-010 hold.
- Each of the 20 corpus SVGs is sealed in under 16 ms (ADR 0008).
- The size caps (math 20,000 characters, code 100,000) are confirmed by measurement
  (research R11).
- The S2 render cost of about 3 ms per update for 20 KB, with no plugins, does not regress by
  more than 10%.

**Constraints**:

- Rule 1 now covers every `plugin-*` package too.
- Rule 2: engine SVG only through `sanitizeSvg`, and no `dangerouslySetInnerHTML`
  (research R6).
- Rule 3: nothing draws while `isStreaming` is set, or from a block that is not closed.
- Output with no plugin equals S2's (FR-004).

**Scale/Scope**:

- About 250 lines for the sanitizer (ADR 0009's estimate) and about 500 of our own core code
  (resolve, hosts, seal, info strings, theme).
- About 700 lines ported for math syntax.
- About 150 lines per other plugin, and about 200 in react.
- Tests: 31 payloads, 20 corpus files, 6 fixtures.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Gate | Status | Note |
|---|---|---|
| I. Core has no DOM and no React | pass, by test | The hosts, `sanitizeSvg` and the guard are pure. `hast-util-from-html` (parse5) and `css-tree` use no DOM [verified in S0 for both]. The four plugin packages get core's tsconfig `lib` and its Biome override, and `gates.test.ts` probes them. |
| II. Document text is data | pass, by test | Engine SVG enters only through `sanitizeSvg`. KaTeX and Shiki output is parsed, not inserted, then guarded (research R6). No `innerHTML` or `dangerouslySetInnerHTML`. The 31-payload suite runs in a real browser through `emitSealed`. Ink and columns write styles from the theme, never from the document. |
| III. Nothing runs from an incomplete block | pass, by test | `incomplete` makes every matched block `pending`, and `pending` is never parsed or drawn. A static document's unclosed fence resolves to `fallback`, not to a draw. The streaming test counts 0 draws (SC-005). |
| IV. One place decides what runs | n/a | No cell runs in this slice. |
| V. The exec service stays isolated | n/a | No service. |
| VI. Reader state never enters the document | pass | Caches hold posters only, and nothing is written back. |
| VII. Reused code keeps its license | pass, by task | `math-text.js` and `math-flow.js` from `micromark-extension-math` 3.1.0 are ported with their MIT header and added to Reused code in `prior-art.md`. KaTeX, Shiki and css-tree are dependencies, not copies. |
| VIII. A neutral shared library | pass | No consumer is named. Hosts are framework-free, and the Next.js wiring is S3b. Server, browser and both are each tested (SC-002). |
| Dependencies | pass, by task | Twelve packages checked: license, install scripts, OSV, and age over 24 hours (research R1). `source-map-js` must resolve to 1.2.2 or later (GHSA-68fv-2mgg-jv7q). The new lockfile entries are re-checked after the install. |
| Proposed ADR relied on | named | ADR 0002 (proposed): the `plugins` prop and the plugin shape, which this slice extends with `BlockKind.match`, `parse`, `draw`, `layout`, `fallback` and `Plugin.markdown`. |
| Accepted ADR contradicted | pass | ADR 0008: stages 4 to 7 as written. Its open items (host location, scope inputs) are closed by an amendment, not changed. ADR 0009: implemented as written, and its React `<style>` question is answered by a probe [verified]. ADR 0007: the syntax is unchanged, and ink and columns read S2's nodes. The info-string form becomes ADR 0010 (FR-024). |
| Slice "Done when" | split | Of S3's five "Done when" lines: three go to S3a (the same blocks through both hosts, the bundle test, sanitizeSvg and the type test, with the Graphviz, D2 and ECharts corpus already in the repo); two go to S3b (`apps/docs` HTML with every visual block; Mermaid's fallback on the server host, proven here with a test kind). The roadmap records this (FR-026). |

Post-design re-check (after data-model and contracts): no violation.

- The contract reserves two tag names, `playmd-block` and `playmd-inline`, which
  `allowedElements` cannot remove.
- It makes `components` refuse them.
- Both are recorded differences from react-markdown, written into
  `docs/reference/react-markdown-parity.md`, not gate failures.

## Project Structure

### Documentation (this feature)

```text
specs/003-visual-plugins/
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
│   ├── index.ts                     # + exports of contracts/public-api.md
│   ├── types.ts                     # Plugin.markdown, BlockKind, BlockMatch, CoreOptions.theme/host/incomplete
│   ├── plugins.ts                   # resolvePlugins: duplicate checks (FR-003), kind lookup
│   ├── info-string.ts               # parseInfoString (ADR 0010)
│   ├── theme.ts                     # EngineTheme, defaults, themeId
│   ├── hash.ts                      # cyrb53, base36
│   ├── create-processor.ts          # plugin micromark/fromMarkdown extensions, block handlers
│   ├── to-hast.ts                   # stage 4 pass; with host: stages 5 and 6
│   ├── filter-tree.ts               # playmd-block / playmd-inline always kept
│   ├── repair-block.ts              # plugin repairs after remend
│   ├── split/line-scanner.ts        # fenceMarkers
│   ├── resolve/
│   │   ├── block-handlers.ts        # mdast → playmd-block / playmd-inline
│   │   ├── resolve-blocks.ts        # pending / error / fallback / ready, layout kinds
│   │   └── fence-closed.ts          # unclosed fence detection via closesFence
│   ├── host/
│   │   ├── create-host.ts           # side, where check, LRU, in-flight sharing
│   │   └── lru.ts
│   └── seal/
│       ├── sanitize-svg.ts          # ADR 0009 rules 1–8
│       ├── svg-allowlists.ts        # 37 elements, attributes, CSS properties
│       ├── sanitize-css.ts          # css-tree walk and scoping
│       ├── seal-trusted.ts          # trusted-html / trusted-hast guard
│       ├── sealed.ts                # brand, WeakSet, isSealed
│       └── scope.ts                 # scopeOf
├── test/
│   ├── public-api.test.ts
│   ├── info-string.test.ts
│   ├── plugins.test.ts              # duplicate kinds and plugins, draw/layout check
│   ├── theme.test.ts                # themeId, scopeOf
│   ├── resolve.test.ts              # errors.md, pending, fallback, unclosed
│   ├── hosts.test.ts                # same tree both hosts, where, cache, scopes
│   ├── sanitize-svg.test.ts         # rules, corpus + dropped.json, benign
│   ├── seal-trusted.test.ts
│   └── fixtures/
│       ├── blocks/                  # math, code, columns, ink, errors, all-blocks (.md)
│       └── sanitize-svg/dropped.json
└── test-browser/
    ├── run.mjs                      # HIT server, vite build, playwright-core with installed Chrome
    ├── hostile.spec.mjs             # control and sealed, per payload
    └── page/                        # vite entry: react-dom/client + emitSealed

packages/plugin-math/                # @playmd/plugin-math
├── src/{index.ts, math-plugin.ts, repair-dollars.ts, syntax/math-text.ts, syntax/math-flow.ts}
└── test/{dollars.test.ts, math.test.ts}
packages/plugin-code/                # @playmd/plugin-code
├── src/{index.ts, code-plugin.ts, languages.ts}
└── test/code.test.ts
packages/plugin-columns/             # @playmd/plugin-columns
├── src/{index.ts, columns-plugin.ts}
└── test/columns.test.ts
packages/plugin-ink/                 # @playmd/plugin-ink
├── src/{index.ts, ink-plugin.ts}
└── test/ink.test.ts

packages/react/
├── src/
│   ├── index.ts                     # + PlaymdHostProvider, emitSealed
│   ├── markdown-async.ts            # host, theme → toHast with stages 5–6
│   ├── block-slot.tsx               # "use client"; draws ready blocks in an effect
│   ├── host-context.tsx             # "use client"; PlaymdHostProvider, default browser host
│   ├── emit-sealed.ts               # SealedTree → React, run-time isSealed check
│   ├── to-react.ts                  # registers BlockSlot; reserved tag names
│   └── streaming-markdown.tsx       # incomplete + absolute positions per block
├── scripts/
│   ├── measure-bundle.mjs           # named entries: math-only, code-only, all
│   └── entries/{math-only.js, code-only.js, all.js}
└── test/
    ├── block-slot.test.tsx
    ├── hydrate-posters.test.tsx
    ├── server-posters.test.tsx
    ├── streaming-posters.test.tsx
    ├── bundle.test.ts
    └── emit-sealed.test-d.ts

biome.json, tsconfig.base.json, vitest.config.ts   # plugin-* in the no-DOM override, aliases
package.json                                       # test:browser; verify adds it
docs/decisions/0010-code-fence-info-strings.md     # new ADR (FR-024)
docs/decisions/0008-...md                          # amendment: hosts in core, scope inputs
docs/tech-debt.md                                  # info-string entry removed
docs/product/roadmap.md                            # S3a / S3b split (FR-026)
docs/reference/block-format.md                     # math, code, columns, ink as built
docs/reference/react-markdown-parity.md            # reserved tags, filter bypass
docs/reference/bundle-baseline.md, render-cost.md  # SC-009, size caps
docs/reference/prior-art.md                        # Reused code: micromark-extension-math
AGENTS.md, ARCHITECTURE.md                         # status, stages 4 to 7 as built
```

**Structure Decision**:

- Core keeps the pipeline, the hosts and the sanitizer. Each plugin is its own package, so a
  consumer pays only for the plugins it imports (US6).
- No package for hosts: both are pure, and `@playmd/next` (S3b) wraps `createServerHost`.
- The browser suite sits beside core's tests, in `test-browser/`. It needs a build and a
  browser, so vitest does not collect it.

## Complexity Tracking

No gate is violated. One choice adds weight and is recorded here:

| Choice | Why needed | Simpler alternative rejected because |
|---|---|---|
| Four plugin packages instead of one | US6 / FR-025: a math-only bundle must hold no Shiki | One package with subpath exports: a consumer's bundler and `sideEffects` would have to get it right, and the bundle test would prove less |
| A port of the math syntax instead of the upstream extension | FR-018's price rule; upstream has none (research R2) | A post-parse transform: too late, since emphasis between the dollars is already parsed |
| `playwright-core` and a vite page in `pnpm verify` | ADR 0009: a real browser, a real render path | jsdom makes no CSS or SVG requests, so the control would show nothing |
