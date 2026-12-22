# Contract: public API added in S3b

This file adds to [spec 003's contract](../../003-visual-plugins/contracts/public-api.md).
Shapes are in [data-model.md](../data-model.md), decisions in [research.md](../research.md).
`packages/core/test/public-api.test.ts` checks the export lists, and each new package gets the
same kind of test.

## `@playmd/core`

No export is removed or renamed, and no existing signature narrows (FR-004).

New exports:

| Export | Kind | Purpose |
|---|---|---|
| `InvalidSource` | type | What `draw` returns when the document's text is wrong (R2) |
| `invalidContent(kind, block, { reason, line })` | function | The error box for a ready block whose draw returned `InvalidSource`; `BlockSlot` uses it, so the browser shows the same box as `toHast` |

Changed, additive:

- **`DrawnBlockKind.draw`** may resolve to `Poster | InvalidSource`. A kind that returns only
  posters still type-checks.
- **`PosterResult`, `SealResult`**: the `ok: false` variant gains `invalid?: { line?: number }`.
  Code that reads only `ok` and `reason` is unaffected.
- **`HostOptions.drawTimeoutMs?: number`**, default 15,000 (R3). Before S3b a draw had no limit.
- **`drawAndSeal`** keeps its signature. It now loads the sealer of a poster's format on first
  use (R1). A sealer that fails to load gives `{ ok: false }`, so the block shows its fallback.
  Output for every format is byte for byte what S3a gave.
- **`toHast` with a host, and `BlockSlot`**: an `InvalidSource` becomes the same error box as a
  `parse` failure (`playmd-block` or `playmd-inline` in the `error` state, with the document line).

Unchanged on purpose: `seal` stays synchronous and still imports every sealer statically. It is
exported for consumers who seal posters themselves; importing it ships the sanitizer.

## `@playmd/react`

No change to its exports. `BlockSlot` shows an error box for `invalid` results (above).

## New packages

Each exports one plugin factory and its options type, and nothing else. Each factory checks its
options and throws at setup on a wrong one.

| Package | Export | Kind | `where` |
|---|---|---|---|
| `@playmd/plugin-graphviz` | `graphvizPlugin(): Plugin` | `dot` (fence `dot`) | `"both"` |
| `@playmd/plugin-d2` | `d2Plugin(options?: D2PluginOptions): Plugin` | `d2` (fence `d2`) | `options.where`, `"both"` by default |
| `@playmd/plugin-echarts` | `echartsPlugin(options?: EChartsPluginOptions): Plugin` | `echarts` (fence `echarts`) | `"both"` |
| `@playmd/plugin-mermaid` | `mermaidPlugin(): Plugin` | `mermaid` (fence `mermaid`) | `"browser"` |

```ts
interface D2PluginOptions {
  /** "server" keeps D2 out of browsers: there the block shows its source (FR-012). */
  readonly where?: "both" | "server";
  /** Pixels around the drawing. Default: D2's own. */
  readonly pad?: number;
  /** Milliseconds before the D2 worker is dropped. Default 14,000; keep it under the host's limit. */
  readonly timeoutMs?: number;
  /** TrueType bytes; without them D2 uses its own font (plan, Deviations). */
  readonly fonts?: {
    readonly regular: Uint8Array;
    readonly italic?: Uint8Array;
    readonly bold?: Uint8Array;
    readonly semibold?: Uint8Array;
  };
}

interface EChartsPluginOptions {
  /** Picture size in pixels. Default 640 by 400. */
  readonly width?: number;
  readonly height?: number;
}
```

Block format, per kind (`docs/reference/block-format.md`, FR-014):

| Fence | Body | Attributes | Error box when |
|---|---|---|---|
| `dot` | Graphviz DOT | none | an attribute; Graphviz reports a syntax error |
| `d2` | D2 | none | an attribute; D2's `validate` reports an error |
| `echarts` | an ECharts option as JSON | none | an attribute; not JSON; a refused key (`image`, `graphic`, `geo`, `map`, a key ending in `Url`) or an `image://` string |
| `mermaid` | Mermaid | none | an attribute; a diagram type not on the allow-list; Mermaid's `parse` fails (browser only) |

Every kind shows its source in a box, and never calls its engine, for a body over its
`maxSourceLength` (values in `docs/reference/render-cost.md`).

## `@playmd/next`

```ts
import type { EngineTheme } from "@playmd/core";
import type { Options } from "@playmd/react";

/**
 * An async Server Component: MarkdownAsync with a server host kept per theme for the process.
 * The module starts with `import "server-only"`.
 */
export function Markdown(props: Readonly<Options & { theme?: EngineTheme }>): Promise<ReactElement>;
```

- Peer dependencies: `next` `>=16.5.0`, `react` `^19`.
- No client export. Blocks drawn in the browser (Mermaid) use `@playmd/react`'s
  `PlaymdHostProvider`, in a `"use client"` file of the app that lists those plugins.
- A consumer whose server code bundles D2, Viz or ECharts adds them to
  `serverExternalPackages` in `next.config` (quickstart).

## `apps/docs`

Private (`"private": true`), never a dependency of a package (FR-022). Not a contract; its page
and test are in [quickstart.md](../quickstart.md).
