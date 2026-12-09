# Bundle-size baseline

**Measured:** 2026-12-09, at the end of S1. A baseline, not a budget: no limit is set until
there is a second measurement to compare with ([playmd](../product/playmd.md), success
metrics).

## What is measured

The smallest consumer of `@playmd/react`: one file that imports only `Markdown`
(`packages/react/scripts/bundle-entry.js`), bundled from the built `dist/` of `@playmd/core`
and `@playmd/react` with all their dependencies, minified. `react`, `react-dom` and
`react/jsx-runtime` are external: the consumer already ships React, so it is not counted.

## Result

| Measure | Bytes |
|---|---|
| Minified | 165,238 |
| Minified, gzip level 9 | 41,071 |

Two runs on the same tree gave the same numbers, byte for byte [verified]. The only import
left in the bundle is `react/jsx-runtime` [verified].

## Versions

vite 8.4.1, Node 24.23.0 on Windows, pnpm 12.23.0. Package versions are those in
`pnpm-lock.yaml` at the commit that adds this page; the runtime set is react-markdown
10.1.0's (unified 11.0.5, remark-parse 11.0.0, remark-rehype 11.1.2, unist-util-visit
5.2.0, vfile 6.0.3, html-url-attributes 3.0.1, hast-util-to-jsx-runtime 2.3.7).

## Reproduce

```bash
pnpm build
pnpm --filter @playmd/react measure:bundle
```

The numbers should match within 1% on the same versions (spec 001, SC-006).
