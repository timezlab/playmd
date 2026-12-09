# Implementation Plan: Core pipeline, React renderer and react-markdown parity

**Branch**: `001-core-react-parity` (work on `main`, per `AGENTS.md`) | **Date**: 2026-12-09 |
**Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-core-react-parity/spec.md`

## Summary

Port react-markdown 10.1.0 (`lib/index.js` at `f9ca66e`, MIT) to TypeScript across two
packages. `@playmd/core` gets everything up to a filtered hast tree: stage 0 normalization,
the unified processor, and the tree filter for raw HTML, URLs and allowed elements, with a
default URL rewriter that also blocks remote images and an exported variant that allows
them. A new `@playmd/react` turns the tree into React elements and exports `Markdown`,
`MarkdownAsync` and `MarkdownHooks`. react-markdown's 87-case suite is ported first and is
the acceptance test; every difference goes to a reference page. A vite build measures the
size baseline. Decisions and evidence: [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 7.0.2, `strict`, ES2024 target, ESM (`nodenext`)

**Primary Dependencies**: core: `unified` 11, `remark-parse` 11, `remark-rehype` 11,
`unist-util-visit` 5, `vfile` 6, `html-url-attributes` 3, `@types/hast` 3, `@types/mdast` 4.
react: `hast-util-to-jsx-runtime` 2, peer `react ^19` (research R7, R8)

**Storage**: N/A

**Testing**: vitest 5.1.2; jsdom 31 for the hooks cases only (per-file environment);
`@testing-library/react` 16; suite plugins `remark-gfm`, `remark-toc`, `rehype-raw`,
`rehype-starry-night` as devDependencies (research R6)

**Target Platform**: Node 22.22+ (server rendering, CI on Linux, local on Windows), modern
browsers; core also in workers

**Project Type**: library (pnpm workspace, two packages)

**Performance Goals**: none set in this slice; FR-015 records a size baseline only

**Constraints**: core has no React, no DOM, no `node:` import (rule 1); no runtime
dependency beyond react-markdown's set; every new package passes the supply-chain checks;
`pnpm verify` green on Linux and Windows

**Scale/Scope**: about 450 lines ported from `lib/index.js`, 1300 lines of tests ported, two
reference pages, one script

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Gate | Status | Note |
|---|---|---|
| I. Core has no DOM and no React | pass | Core takes no React type (contract); `toJsxRuntime` lives in react. Core tests run in vitest's Node environment. |
| II. Document text is data | pass | Output goes through `toJsxRuntime`, never `innerHTML`. Raw HTML becomes text unless the consumer adds `rehype-raw` (a consumer choice, as in react-markdown). URLs pass `urlTransform`; the default is stricter than react-markdown's. |
| III. Nothing runs from an incomplete block | n/a | No execution, no engine; streaming is S2. |
| IV. One place decides what runs | n/a | No cell runs. |
| V. The exec service stays isolated | n/a | No service. |
| VI. Reader state never enters the document | pass | No state is kept; `MarkdownHooks` holds only the computed tree. |
| VII. Reused code keeps its license | pass, by task | The ported source and test files keep react-markdown's MIT header; react-markdown 10.1.0 is added under Reused code in `prior-art.md`. |
| VIII. A neutral shared library | pass | No consumer is named; server and client both work (`Markdown`, `MarkdownAsync` on a server; `MarkdownHooks` in a browser). |
| Dependencies | pass | 19 candidates checked on 2026-12-09: all MIT, no OSV advisory, newest 13 days old, no install-time lifecycle script (research R6, R7). `vite` stays at 8.4.1 from the lockfile. Transitive entries are checked when the lockfile changes. |
| Proposed ADR relied on | named | ADR 0002 (proposed): the props, the named export, the stricter URL default. A change to it re-opens this plan. |
| Accepted ADR contradicted | pass | ADR 0008 rule 8 (no stage failure reaches the caller) against the suite's 8 thrown errors: resolved by the amendment of 2026-12-09 under ADR 0008, confirmed by the user. Rule 8 covers document content; consumer code and props throw (research R4). |

Post-design re-check (after data-model and contracts): no new violation. The contract adds
one export not in react-markdown (`remoteImagesUrlTransform`) and drops the default export;
both are listed differences, not gate failures.

## Project Structure

### Documentation (this feature)

```text
specs/001-core-react-parity/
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
│   ├── index.ts              # public exports (contract)
│   ├── types.ts              # CoreOptions, UrlTransform, Plugin, BlockKind
│   ├── create-file.ts        # stage 0 + the children check            (ported, MIT header)
│   ├── create-processor.ts   # unified processor                       (ported, MIT header)
│   ├── filter-tree.ts        # removed props, raw, URLs, elements      (ported, MIT header)
│   ├── url-transform.ts      # defaultUrlTransform, remoteImagesUrlTransform (ported, MIT header)
│   └── to-hast.ts            # toHastSync, toHast
└── test/
    ├── gates.test.ts         # existing
    ├── create-file.test.ts
    ├── filter-tree.test.ts
    └── url-transform.test.ts

packages/react/                # new
├── package.json              # @playmd/react, peer react ^19, build/typecheck/measure:bundle
├── tsconfig.json             # lib es2024 + dom, jsx react-jsx
├── tsconfig.test.json
├── src/
│   ├── index.ts
│   ├── to-react.ts           # toJsxRuntime call                       (ported, MIT header)
│   ├── markdown.ts           # Markdown
│   ├── markdown-async.ts     # MarkdownAsync
│   └── markdown-hooks.ts     # "use client"; MarkdownHooks             (ported, MIT header)
├── scripts/
│   └── measure-bundle.mjs    # vite library build, prints raw and gzip sizes
└── test/
    ├── react-markdown-parity.test.tsx   # the 87 cases                (ported, MIT header)
    └── remote-images.test.tsx

biome.json                     # + override for packages/react: no next, no @playmd/plugin-*
vitest.config.ts               # include *.test.tsx
docs/reference/react-markdown-parity.md   # new: difference records
docs/reference/bundle-baseline.md         # new: FR-015
docs/reference/prior-art.md               # Reused code row
docs/product/roadmap.md, AGENTS.md, ARCHITECTURE.md       # status, stage 3 without GFM (FR-016)
```

**Structure Decision**: two workspace packages under `packages/`, as `ARCHITECTURE.md`
lays out. Pure tree work sits in `core` so S2 and S3 extend it without touching React;
`react` stays a thin emit layer.

## Order of work

1. Install the dependencies (core runtime, react runtime and peer, test-only), checking each
   new lockfile entry. Create `packages/react` with its config and the Biome override, plus
   the gate probe for it.
2. Port the suite and the new remote-image and core tests; run them and see them fail for the
   missing exports (test-first).
3. Port `lib/index.js` into the core and react modules above until the suite passes; mark
   each case that must differ, with its reason.
4. Write the differences page, the Reused code row and the size baseline. (The ADR 0008
   amendment is already recorded.)
5. Update roadmap, `AGENTS.md` and `ARCHITECTURE.md` (FR-016). `pnpm verify` and
   `pnpm build` green locally; CI green after the user pushes.

## Complexity Tracking

No gate violation needs justifying.
