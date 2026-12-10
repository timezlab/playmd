# Quickstart: validating S3b

How to check that the slice works, end to end. Shapes are in
[contracts/public-api.md](contracts/public-api.md), fixtures in [data-model.md](data-model.md).

## Prerequisites

- Node 22.22 or later, and pnpm 12.23.0 (`packageManager`).
- Chrome or Edge, for `pnpm test:browser` and `pnpm test:docs` (or `PLAYMD_BROWSER`).
- `pnpm install` has run, and the new dependencies (research R5, R7, R8) passed the checks in
  `.claude/rules/common/security.md` before they entered the lockfile.

## Run everything

```sh
pnpm verify          # lint, typecheck, vitest, test:browser, test:docs
pnpm build
pnpm --filter @playmd/react measure:bundle
pnpm --filter @playmd/react measure:posters
```

`pnpm verify` is green. The sizes are in `docs/reference/bundle-baseline.md` and the draw times
and caps in `docs/reference/render-cost.md` (SC-009).

## Scenarios

| # | What | Command or test | Expected |
|---|---|---|---|
| 1 | No sanitizer up front (US1, SC-001) | `packages/react/test/bundle.test.ts` | The initial chunks of `markdown-only`, `math-only` and `code-only` hold no `css-tree`, `source-map-js` or `parse5` module. The saving against 801,830 B is recorded. |
| 2 | Output unchanged (US1 scenario 3, FR-004) | the S1, S2 and S3a suites, unchanged; `pnpm test:browser`'s S3a part | All pass. |
| 3 | A sealer that fails to load (FR-002) | `packages/core/test/seal-lazily.test.ts`, the import made to reject | The block shows its fallback; no unsealed picture. |
| 4 | Server HTML holds the diagrams (US2 scenario 1) | `packages/react/test/server-diagrams.test.tsx`: `renderToString(await MarkdownAsync({ plugins, host: createServerHost() }))` over each plugin's `diagrams.md` | One sealed `svg` per valid `dot`, `d2` and `echarts` block, labels as `text`. |
| 5 | Mermaid on a server (US2 scenario 2, roadmap line 2) | the same test with `mermaidPlugin()` | `pre.playmd-fallback` with the block's source; Mermaid is never imported. |
| 6 | Server and browser agree (US2 scenario 3, SC-006) | `packages/react/test/same-tree.test.ts`, extended with Graphviz, D2 and ECharts, two themes | Equal trees through both hosts, scopes included. |
| 7 | Error boxes (SC-008) | each plugin's `test/*.test.ts` on the broken section | An error box with kind, document line (where the engine gives one) and reason; the blocks around it render. |
| 8 | Time limit (FR-008) | `packages/core/test/hosts.test.ts` with a test kind that never settles, `drawTimeoutMs: 50` | The fallback after about 50 ms; a second draw calls the kind again (not cached). |
| 9 | Size caps (FR-009) | each plugin's test on the large section, with a counting engine double | The source in a box; the engine is called 0 times. |
| 10 | ECharts evaluates nothing (FR-010) | `packages/plugin-echarts/test/parse.test.ts` | A `"formatter": "function () {...}"` stays a string in the picture's input; `image`, `graphic` and `image://` give error boxes naming the path. |
| 11 | Corpus (SC-004) | each plugin's `test/corpus.test.ts`; Mermaid's in `pnpm test:browser` | Every file accepted; the sealer's report equals `dropped.json` exactly. |
| 12 | Hostile, server side (US3) | `packages/react/test/server-hostile.test.ts` with a local counting server | 0 hits after drawing every hostile block (D2 icons included). |
| 13 | Hostile, browser (US3, SC-003) | `pnpm test:browser` | After a hover and a click on every element of every diagram: 0 hits, no change outside the pictures; labels with markup show as text. |
| 14 | Mermaid labels (FR-011) | `pnpm test:browser` | Each Mermaid picture of the corpus has its labels as SVG `text`; none is lost. |
| 15 | One engine per page (US6, SC-005) | `bundle.test.ts`, entries `dot-only`, `d2-only`, `echarts-only`, `mermaid-only` | No module of the other three engines in any chunk; none of its own engine in the initial chunk. |
| 16 | Docs page, scripts off (US5, SC-002) | `pnpm test:docs` | The HTML holds `.katex`, coloured code, the columns, the ink marks, one `svg` for each of D2, Graphviz and ECharts, and Mermaid's source in its box. |
| 17 | Docs page, hydrated (US5, SC-007) | `pnpm test:docs` | A Mermaid `svg` replaces its box; 0 console messages about hydration. The page's client chunks hold no D2, Viz or ECharts code. |
| 18 | `@playmd/next` is wiring only (US4 scenario 3) | review, and `packages/next/test/markdown.test.tsx` | One server host per theme across calls; the package imports no engine and no sealer. |

## Using it in a Next.js app

```tsx
// app/page.tsx (a Server Component)
import { Markdown } from "@playmd/next";
import { d2Plugin } from "@playmd/plugin-d2";
import { graphvizPlugin } from "@playmd/plugin-graphviz";
import { echartsPlugin } from "@playmd/plugin-echarts";
import { mermaidPlugin } from "@playmd/plugin-mermaid";
import { ClientHost } from "./client-host";

const plugins = [d2Plugin({ where: "server" }), graphvizPlugin(), echartsPlugin(), mermaidPlugin()];

export default async function Page() {
  const text = await loadDocument();
  return (
    <ClientHost>
      <Markdown plugins={plugins}>{text}</Markdown>
    </ClientHost>
  );
}
```

```tsx
// app/client-host.tsx
"use client";
import { PlaymdHostProvider } from "@playmd/react";
import { mermaidPlugin } from "@playmd/plugin-mermaid";

const plugins = [mermaidPlugin()];

export function ClientHost({ children }: { children: React.ReactNode }) {
  return <PlaymdHostProvider plugins={plugins}>{children}</PlaymdHostProvider>;
}
```

```ts
// next.config.ts
export default { serverExternalPackages: ["@d2lang/d2", "@viz-js/viz", "echarts"] };
```
