# Implementation Plan: Diagram plugins, the Next.js wiring and the docs app

**Branch**: `004-diagram-plugins` (work on `main`, per `AGENTS.md`) | **Date**: 2026-12-10 |
**Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/004-diagram-plugins/spec.md`

## Summary

S3b closes S3 on top of S3a's contract, hosts and sealer.

- **The sealer loads on demand (first).** `drawAndSeal` loads each poster format's sealer with a
  dynamic `import()` on first use, so `css-tree` and `parse5` leave the initial chunk of every
  page. The public `seal` is unchanged, and output stays byte for byte (research R1).
- **Two additive core changes.**
  - `draw` may return `InvalidSource`, shown as the same error box as a `parse` failure,
    because three engines find syntax errors only while drawing (R2).
  - Hosts get a draw time limit, `drawTimeoutMs`, default 15 s (R3).
- **Four plugin packages**, each one kind, each engine loaded on its first draw:
  - `plugin-graphviz` (`@viz-js/viz`, both sides);
  - `plugin-d2` (`@d2lang/d2`, both sides by default, `"server"` by option);
  - `plugin-echarts` (`echarts` SSR SVG, both sides, JSON only, risky keys refused);
  - `plugin-mermaid` (browser only, labels as SVG text, an allow-list of diagram types).
- **Every picture is plain SVG through `sanitizeSvg`.** Each engine has a corpus with an approved
  drop list, and hostile blocks drawn on the server and in a real browser with 0 requests.
- **`@playmd/next`**: an async Server Component `Markdown` with one server host per theme.
- **`apps/docs`**: a private Next.js 16.5.1 app with one page of every S3 block, tested with
  `next build`, a fetch with scripts off, and a hydration check in Chromium.

Decisions and evidence: [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 7.0.2, `strict`, ES2024 target, ESM (`nodenext`)

**Primary Dependencies** (checked 2026-12-10, research R5, R7, R8):

- `plugin-graphviz`: `@viz-js/viz` 3.31.0 (MIT);
- `plugin-d2`: `@d2lang/d2` 0.3.0 (MPL-2.0);
- `plugin-echarts`: `echarts` 6.1.0 (Apache-2.0, with `zrender` 6.0.0 and `tslib`);
- `plugin-mermaid`: `mermaid` 12.4.1 (MIT, 22 dependencies; licences in R10);
- `@playmd/next`: `server-only` 0.0.1; peers `next` `>=16.5.0` and `react` `^19`;
- `apps/docs`: `next` 16.5.1.

Newer releases of D2 (0.4.0) and Viz (3.32.0) are under 24 hours old and refused.

**Storage**: N/A (the hosts' in-memory LRU)

**Testing**:

- vitest 5.1.2 (jsdom 31 for React tests);
- `pnpm test:browser`: the S3a hostile suite, extended with every diagram engine and Mermaid's
  corpus;
- `pnpm test:docs` (new): `next build`, `next start`, a fetch with scripts off, and Chromium
  through `playwright-core` 1.65.2.

**Target Platform**: Node 22.22+ (server host), modern browsers (browser host), Next.js 16.5
App Router; Electron's renderer counts as a browser.

**Project Type**: library (pnpm workspace) plus one private app

**Performance Goals**:

- SC-001 to SC-009 hold.
- Each engine's size cap is set where its median draw is under 1 s (R4; Graphviz and Mermaid
  also cap edges, layouts and attributes, per R4's amendment), far under the 15 s
  limit.
- The S3a render cost (median about 4 ms per update for 20 KB) does not regress by more than 10%.

**Constraints**:

- Rules 1 to 3 and 8 of `AGENTS.md` cover the four new plugin packages; rules 2, 3 and 8 cover
  `@playmd/next`, which is a React package.
- No plugin returns a trusted format; every diagram is `{ format: "svg" }` (FR-007).
- No engine is imported at module level: each loads inside `draw` (FR-015).
- Output for S3a's kinds is unchanged (FR-004).

**Scale/Scope**:

- Core: about 120 lines (lazy sealer, `InvalidSource`, time limit).
- About 120 to 200 lines per plugin; about 60 for `@playmd/next`.
- `apps/docs`: one page, one client file, one config, one test runner of about 200 lines.
- Fixtures: four `diagrams.md`, four corpora, one `every-block.md`.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Gate | Status | Note |
|---|---|---|
| I. Core has no DOM and no React | pass, by test | The lazy sealer and the time limit use only `import()` and `setTimeout`. The four plugin packages get core's tsconfig `lib`, its Biome override (`packages/plugin-*`) and a row each in `gates.test.ts`. Mermaid touches the DOM only inside the engine it loads in the browser. Its types and ECharts' may name DOM types; `skipLibCheck` is on and the plugins name none. |
| II. Document text is data | pass, by test | Every engine output is `svg` and goes through `sanitizeSvg`. ECharts' JSON is parsed, never evaluated, and keys that would load something are refused (R5). Mermaid runs with `securityLevel: "strict"` and is sealed anyway. Hostile suites run on the server (hit counter) and in Chromium (R6). |
| III. Nothing runs from an incomplete block | pass, by test | Unchanged path: `pending` blocks are never parsed or drawn. The streaming test of S3a gains the diagram kinds and still counts 0 draws while streaming. |
| IV. One place decides what runs | n/a | No cell runs. |
| V. The exec service stays isolated | n/a | No service. `@playmd/next` draws in the Next.js process, which is the server host, not the exec service. |
| VI. Reader state never enters the document | pass | Caches hold posters only. |
| VII. Reused code keeps its license | pass | No code is copied. Engines are dependencies. If a fixture or helper is ever ported, it follows rule 7. |
| VIII. A neutral shared library | pass | No consumer is named. `@playmd/next` holds wiring only (FR-018). `apps/docs` is private and no package depends on it (FR-022). Each plugin's `where` is tested on both hosts. |
| Dependencies | pass, by task | Six packages checked (R5, R7, R8): name, OSV, age over 24 h, install scripts. The lockfile is checked again after each install with `lock-osv.mjs`. Licences that need a human look are recorded and deferred to S10 (below). |
| Proposed ADR relied on | named | ADR 0002 (proposed): the plugin shape, extended by `draw` returning `InvalidSource`. |
| Accepted ADR contradicted | pass | ADR 0008: stages as written; this slice adds a time limit to stage 5 and moves stage 6's loading behind `drawAndSeal`, recorded as a dated amendment. ADR 0009: implemented as written; the corpus grows. ADR 0010: diagram fences accept no attributes. |
| Slice "Done when" | covered | Both S3b lines of the roadmap: the `apps/docs` HTML before hydration holds the posters (`test:docs`), and Mermaid returns its fallback on a server host with its source in the HTML (quickstart scenarios 5 and 16). |

Post-design re-check (after data-model and contracts): no violation. The core changes are
additive (contract, `@playmd/core`), and the public-API test lists the one new type.

## Licences that need a human look (FR-025)

Recorded here and deferred to the licence decision of S10 (product doc, open question 1), per
research R10:

| Package | Via | Licence | Decision |
|---|---|---|---|
| `elkjs` 0.12.2 | `mermaid` | `EPL-2.0 OR GPL-3.0-or-later` | deferred to S10; only `plugin-mermaid` consumers get it |
| `khroma` 2.1.0 | `mermaid` | registry field empty | deferred to S10 |
| `@d2lang/d2` 0.3.0 | direct | MPL-2.0 | used unmodified; deferred to S10 with the rest |
| `@img/sharp-win32-x64` 0.35.6 (and its other platform builds) | `next` (optional, image optimisation) | `Apache-2.0 AND LGPL-3.0-or-later` | reaches only `apps/docs` and consumers who already run Next.js; deferred to S10 |
| `caniuse-lite` 1.0.30001832 | `next` | CC-BY-4.0 (data) | build-time data of Next.js; deferred to S10 |

Lockfile check after the T004 install (2026-12-10): 178 new entries, 0 OSV hits, 0 install
scripts. `dompurify` 3.5.1 (via `mermaid`) is `MPL-2.0 OR Apache-2.0`, used under Apache-2.0.

Any other non-permissive licence that the post-install lockfile check shows is added to this
table before the task is marked done.

## Deviations

| Spec item | What differs | Why |
|---|---|---|
| FR-013, fonts, D2 only | D2 keeps its own font unless the consumer passes TTF bytes in `d2Plugin({ fonts })` | D2 measures text with the font it is given and takes only font files (`index.d.ts`) [verified]; a CSS font name alone would break its layout. The spec's FR-013 records the exception. |

## Project Structure

### Documentation (this feature)

```text
specs/004-diagram-plugins/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   └── public-api.md    # Phase 1
├── checklists/
│   └── requirements.md  # from /speckit-specify
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
packages/core/src/
├── seal/
│   ├── seal-lazily.ts          # new: format switch with import() per format (R1)
│   ├── guard-trusted.ts        # split out of seal-trusted.ts
│   ├── parse-trusted-html.ts   # split out of seal-trusted.ts (parse5 behind import())
│   ├── seal-trusted.ts         # re-exports both, for seal.ts and existing tests
│   └── seal.ts                 # unchanged public, synchronous
├── host/create-host.ts         # drawTimeoutMs, InvalidSource passed on and cached
├── resolve/resolve-blocks.ts   # drawAndSeal → sealLazily; invalid → error box
└── types.ts                    # InvalidSource; draw returns Poster | InvalidSource
packages/core/test/
├── seal-lazily.test.ts         # new
└── hosts.test.ts, resolve.test.ts, public-api.test.ts, gates.test.ts  # extended

packages/react/src/block-slot.tsx            # invalid → error box
packages/react/scripts/entries/              # markdown-only, dot-only, d2-only, echarts-only, mermaid-only
packages/react/scripts/bundle-entries.mjs    # new aliases and entries
packages/react/scripts/measure-posters.mjs   # diagram engines (R4)
packages/react/test/                         # bundle, same-tree, server-diagrams, server-hostile
packages/react/test-browser/                 # diagram page, Mermaid corpus

packages/plugin-graphviz/  packages/plugin-d2/  packages/plugin-echarts/  packages/plugin-mermaid/
├── package.json  tsconfig.json  tsconfig.test.json (as plugin-math)
├── src/index.ts  src/<name>-plugin.ts  (+ src/refuse-keys.ts for echarts,
│                                          src/diagram-types.ts for mermaid)
├── scripts/generate-corpus.mjs   # not for mermaid (browser suite draws it)
└── test/
    ├── <name>.test.ts  corpus.test.ts
    └── fixtures/diagrams.md  fixtures/corpus/*.svg  fixtures/dropped.json

packages/next/
├── package.json  tsconfig.json
├── src/index.ts  src/markdown.tsx
└── test/markdown.test.tsx

apps/docs/
├── package.json (private)  tsconfig.json  next.config.ts  next-env.d.ts
├── app/layout.tsx  app/page.tsx  app/client-host.tsx
├── content/every-block.md
└── test/run.mjs                 # pnpm test:docs
```

**Structure Decision**:

- One package per engine, as S3a did for math and code, so a page pays only for the engines it
  imports (US6), and so `bundle.test.ts` can prove it per entry.
- The lazy sealer lives in core beside the eager one; the public `seal` stays for compatibility.
- `@playmd/next` sits in `packages/` because it is published; `apps/docs` sits in `apps/`
  (already in `pnpm-workspace.yaml`) because it is not.
- The docs test is its own command, run by `pnpm verify` after `test:browser`: it needs a
  production Next.js build, which vitest should not trigger.

## Records to update in the same slice

- `docs/tech-debt.md`: close "Every page ships the SVG sanitizer" with the measured saving.
- `docs/reference/bundle-baseline.md`: the new entries' initial and total sizes.
- `docs/reference/render-cost.md`: draw times per engine and the chosen caps.
- `docs/reference/block-format.md`: the diagram rows (no attributes; error cases).
- `docs/decisions/0008-...`: a dated amendment for the time limit, `InvalidSource` and the lazy
  sealer.
- `docs/product/roadmap.md`, `AGENTS.md` (status, installed packages), `ARCHITECTURE.md`
  (status).

## Complexity Tracking

No gate is violated. Choices that add weight:

| Choice | Why needed | Simpler alternative rejected because |
|---|---|---|
| `InvalidSource` in the plugin contract | FR-008: a syntax error must show an error box, and three engines report it only while drawing (R2) | Treating it as a draw failure shows the fallback with no reason or line, which fails SC-008 |
| A second Next.js build in `pnpm verify` | FR-020, FR-021 and the roadmap's first line are about a real Next.js page before and after hydration | A `renderToString` test proves the HTML but not the build, the client bundle or hydration |
| Mermaid's diagram-type allow-list | FR-011: a type whose labels stay in `foreignObject` would lose every label after sealing | Letting every type through gives pictures with no text, silently |
