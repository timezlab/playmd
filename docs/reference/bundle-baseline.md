# Bundle-size baseline

**Measured:** 2026-12-09, at the end of S1, and again at the end of S2. A baseline, not a
budget: no limit is set yet ([playmd](../product/playmd.md), success metrics).

## What is measured

The smallest consumer of `@playmd/react`: one file that imports only `Markdown`
(`packages/react/scripts/bundle-entry.js`), bundled from the built `dist/` of `@playmd/core`
and `@playmd/react` with all their dependencies, minified. `react`, `react-dom` and
`react/jsx-runtime` are external: the consumer already ships React, so it is not counted.

## Result

| Measure | End of S1 | End of S2 | Growth |
|---|---|---|---|
| Minified | 165,238 | 304,309 | +139,071 (+84%) |
| Minified, gzip level 9 | 41,071 | 79,399 | +38,328 (+93%) |

Two runs on the same tree gave the same numbers, byte for byte, at each slice [verified]. The
only import left in the bundle is `react/jsx-runtime` [verified].

`Markdown` reaches the streaming path and ADR 0007's syntax by static imports, so the entry
needs no change to count them; a consumer that never streams still ships them.

## Where the S2 growth comes from

Rendered size of each package in the bundle before minification (rolldown's per-module
`renderedLength`, so the column does not add up to the minified total):

| Package | Bytes | Why it is there |
|---|---|---|
| marked 18.4.0 | 69,773 | Stage 1: the block splitter (ADR 0002) |
| remend 1.5.1 | 35,092 | Stage 2: repair of the last block |
| `@playmd/core` | 35,976 | Grew with the splitter, the repair handler and the ported syntax |
| mdast-util-directive 3.2.1 | 7,993 | Container and span nodes |
| micromark-util-symbol 2.0.1 | 7,206 | Named codes the ported constructs import; upstream's compiled build inlines them as numbers |

The largest piece is `marked`, whose whole lexer is bundled although stage 1 uses only its
block tokens. Loading the streaming path only when `isStreaming` is first set would keep it
out of a non-streaming page; that is not done in S2 and is left for a slice that sets a budget.

## Versions

vite 8.4.1, Node 24.23.0 on Windows, pnpm 12.23.0. Package versions are those in
`pnpm-lock.yaml` at the commit that adds this page; the runtime set is react-markdown
10.1.0's (unified 11.0.5, remark-parse 11.0.0, remark-rehype 11.1.2, unist-util-visit
5.2.0, vfile 6.0.3, html-url-attributes 3.0.1, hast-util-to-jsx-runtime 2.3.7). S2 adds
marked 18.4.0, remend 1.5.1, mdast-util-directive 3.2.1, micromark 4.0.3 and the micromark
helper packages listed in `packages/core/package.json`.

## Reproduce

```bash
pnpm build
pnpm --filter @playmd/react measure:bundle
```

The numbers should match within 1% on the same versions (spec 001, SC-006; spec 002, SC-008).
The cost of rendering, as opposed to shipping, is in [render-cost](render-cost.md).
