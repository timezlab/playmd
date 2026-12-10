# Quickstart: validating S3a

How to check that the slice works, end to end. The shapes are in
[contracts/public-api.md](contracts/public-api.md), and the fixtures are listed in
[data-model.md](data-model.md#fixtures).

## Prerequisites

- Node 22.22 or later, and pnpm 12.23.0 (`packageManager`).
- Chrome or Edge installed, for `pnpm test:browser`. On another Chromium browser, set
  `PLAYMD_BROWSER` to its executable.
- `pnpm install` has run.
  - The new dependencies (research R1) are in the lockfile after the checks in
    `.claude/rules/common/security.md`.
  - `source-map-js` resolves to 1.2.2 or later.

## Run everything

```sh
pnpm verify          # lint, typecheck (includes the SealedTree type test), vitest, test:browser
pnpm build
pnpm --filter @playmd/react measure:bundle
pnpm --filter @playmd/react measure:render
pnpm --filter @playmd/react measure:posters
```

`pnpm verify` is green, and the two measurements are recorded in
`docs/reference/bundle-baseline.md` and `docs/reference/render-cost.md` (SC-009).

## Scenarios

| # | What | Command or test | Expected |
|---|---|---|---|
| 1 | Server HTML holds the posters (US1, SC-001) | `packages/react/test/server-posters.test.tsx`: `renderToString(await MarkdownAsync({ children: allBlocks, plugins, host: createServerHost() }))` | The HTML contains `class="katex"` for every formula and a Shiki `pre` with coloured tokens for every known-language fence. No script runs. |
| 2 | Prices stay text (SC-010) | `packages/plugin-math/test/dollars.test.ts` on `math.md` | Every `$...$` and `$$...$$` becomes `playmd-inline` or `playmd-block`. The 5 or more price forms and `\$` stay text. |
| 3 | No plugins means S2 output (US1 scenario 4, FR-004) | The existing S1 and S2 suites, unchanged | All pass. |
| 4 | Hostile suite (US2, SC-003) | `pnpm test:browser` | Control: 20 labels hit, CSS changed by 2, the global set by 1, as ADR 0009 recorded. Sealed: 0, 0, 0, and nothing outside the root. The 4 benign SVGs keep what they need. |
| 5 | Corpus (SC-004) | `packages/core/test/sanitize-svg.test.ts` | 20 of 20 accepted. `dropped` equals `fixtures/sanitize-svg/dropped.json` exactly. |
| 6 | Unsealed tree refused (SC-007) | `pnpm typecheck` | `emit-sealed.test-d.ts` compiles only because its `@ts-expect-error` lines are errors. |
| 7 | Server and browser agree (US3, SC-002) | `packages/core/test/hosts.test.ts` (test kinds); `packages/react/test/same-tree.test.ts` (the real math and code plugins, two themes) | `toHast(allBlocks)` through both hosts gives equal trees, scopes included. A test kind with `where: "browser"` shows its fallback through the server host. |
| 8 | Cache (US3 scenario 4) | `hosts.test.ts` with a counting test kind | The second draw of the same block and theme calls the engine 0 times. A new theme calls it once. |
| 9 | Streaming draws nothing (US4, SC-005) | `packages/react/test/streaming-posters.test.tsx`: `all-blocks.md` fed one character at a time with every plugin on, with counting doubles of `draw` | 0 calls while `isStreaming`. After it ends, exactly one call per visual block. |
| 10 | Error boxes (SC-008) | `packages/plugin-math/test/math.test.ts` on `errors.md` (KaTeX); `packages/core/test/resolve.test.ts` for attributes a kind does not know | Each invalid block is an `error` with kind, line and reason, and the blocks around it render. |
| 11 | Columns and ink follow the theme (US5) | `packages/plugin-columns/test/`, `packages/plugin-ink/test/` | Widths and wrapping as configured. Colours change with the theme. No `style`, `on*` or non-palette class from the document reaches the output. |
| 12 | Bundle (US6, SC-006) | `packages/react/test/bundle.test.ts` | The `math-only` initial chunk has no `shiki`, `@shikijs`, `pyodide`, `codemirror`, `echarts` or other plugin modules. In `code-only`, the Python grammar is a separate chunk. |

## Using it in an app

```tsx
import { createServerHost } from "@playmd/core";
import { MarkdownAsync } from "@playmd/react";
import { mathPlugin } from "@playmd/plugin-math";
import { codePlugin } from "@playmd/plugin-code";
import "katex/dist/katex.min.css"; // KaTeX's CSS and fonts are the app's to ship

const plugins = [mathPlugin(), codePlugin()];
const host = createServerHost();

export async function Page({ text }: { text: string }) {
  return <MarkdownAsync plugins={plugins} host={host}>{text}</MarkdownAsync>;
}
```

- Create `plugins` and `host` once, outside the component. The host's cache then lives across
  requests.
- In a browser-only app, use `<Markdown plugins={plugins}>`. Blocks draw after mount, with the
  default browser host. To share one host and theme, wrap the tree in `<PlaymdHostProvider>`.
