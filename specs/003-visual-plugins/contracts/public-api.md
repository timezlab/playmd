# Contract: public API added in S3a

This file adds to [spec 002's contract](../../002-streaming/contracts/public-api.md). Shapes are
in [data-model.md](../data-model.md). The export lists below are checked by the existing
public-API tests, which are extended: `packages/react/test/react-markdown-parity.test.tsx` and
a new `packages/core/test/public-api.test.ts`.

## `@playmd/core`

New exports:

| Export | Kind | Purpose |
|---|---|---|
| `BlockKind`, `BlockMatch`, `BlockInput`, `ParseResult`, `MarkdownExtension` | types | The plugin contract (FR-001, FR-002) |
| `ResolvedBlock` | type | Stage 4's result on `playmd-block` and `playmd-inline` |
| `RenderHost`, `Poster`, `PosterResult`, `DrawContext`, `LayoutContext` | types | Stage 5 |
| `createServerHost(options?)`, `createBrowserHost(options?)` | functions | The two hosts (FR-008) |
| `SealedTree` | type | Stage 7's only input (FR-014) |
| `sanitizeSvg(text, { scope })` | function | ADR 0009 (FR-012) |
| `seal(poster, { scope })`, `isSealed(tree)` | functions | Stage 6 for every poster format |
| `scopeOf({ source, themeId, position })` | function | FR-015 |
| `parseInfoString(meta)` | function | ADR 0010 (FR-024) |
| `EngineTheme`, `PaletteColor`, `defaultLightTheme`, `defaultDarkTheme`, `themeId(theme)` | types and values | FR-022 |

Changed:

- **`CoreOptions` gains three fields:**
  - `theme?: EngineTheme`;
  - `host?: RenderHost`. When set, `toHast` (async) runs stages 5 and 6 and returns posters
    in place. `toHastSync` ignores it.
  - `incomplete?: boolean`. Every matched block resolves to `pending` (rule 3).
- **`toHast`, `toHastSync`:** each matched block becomes `playmd-block` or `playmd-inline`.
  These two elements pass `filterTree` regardless of `allowedElements`, `disallowedElements`,
  `allowElement` and `skipHtml`.
- **`isSyntaxOn(options)`** keeps its behaviour. It now also runs the setup check of FR-003:
  - a plugin name passed twice throws
    `"playmd plugin \"<name>\" is listed twice"`;
  - a kind name or match claimed twice throws
    `"block kind \"<x>\" is claimed by plugins \"<a>\" and \"<b>\""`.
- **`splitBlocks(text, { syntax, fenceMarkers })`** gains the optional `fenceMarkers` field.
- **`repairBlock(text, { syntax, repairs })`** gains the optional `repairs` field.
- With no plugin in `plugins`, the output equals S2's, byte for byte (FR-004). The existing
  S1 and S2 suites check this unchanged.

Changed while building (2026-12-10):

- **More exports:**
  - `resolveTree(options)`: stages 0 to 4 with no host, for `MarkdownAsync`;
  - `drawAndSeal(host, kind, block, theme?)`: stages 5 and 6 for one block, the one path
    `toHast` and the browser's `BlockSlot` share, so both derive the same scope (FR-015);
  - `fallbackElement(kind, input, inline)`: what `BlockSlot` shows when a draw fails;
  - type `ContainerData`: what a `:::` container leaves on its `div` for a layout kind.
    Exporting it also makes core's `.d.ts` load the `ElementData.playmd` augmentation, which a
    plugin built against `dist/` needs.
- **`CoreOptions.origin`** (`{ offset, line }`): where a streamed block starts in the whole
  text, so positions, lines and scopes match the non-streaming render.
- **Block data** sits on `element.data.playmdBlock` (`BlockData`: `block`, and `poster` when
  drawn), not `data.playmd.block`.
- **`PosterResult`** is `{ ok: true, poster }` or `{ ok: false, reason }`: a failed draw says
  why.
- **The host's cache key** holds the kind's name and a per-instance kind id, and a hash of the
  source, the language, the display and the attributes, then the theme id.

Never thrown for document content:

- `sanitizeSvg`, `seal`, `parseInfoString` and the host's `draw` return results.
- `toHast` with a host never rejects because of a block.
- A consumer's own `parse`, `draw` or `layout` that throws is caught when a document block
  triggers it (FR-007).

## `@playmd/react`

New exports:

| Export | Kind | Purpose |
|---|---|---|
| `PlaymdHostProvider` | component (`"use client"`) | Gives `BlockSlot` a host and theme. Default: one browser host per module, `defaultLightTheme`. |
| `emitSealed(tree: SealedTree, components?)` | function | Stage 7 for a poster. Refuses at run time a tree that `isSealed` rejects, by rendering the fallback. |

Changed props:

| Component | Prop | Rule |
|---|---|---|
| `MarkdownAsync` | `host?: RenderHost`, `theme?: EngineTheme` | With `host`, the HTML holds the drawn posters (SC-001). |
| `Markdown`, `MarkdownHooks` | `theme?: EngineTheme` | Ready blocks draw in the browser through `BlockSlot`. |
| all | `isStreaming` | Unchanged; while set, every matched block is `pending` (FR-005, SC-005). |

- `components` may not override `playmd-block` or `playmd-inline`. Passing either name throws
  a setup error ("reserved tag name").
- The error box is `div.playmd-error`. It holds the kind, `line <n>`, the reason, and the
  source in `pre`. It has `role="note"`, not an alert, because it is document content.
- The loading box is `div.playmd-pending`, with `aria-busy="true"` and the source as text.
- Changed while building: `PlaymdHostProvider` also takes `plugins`. `Markdown` and
  `MarkdownHooks` hand `BlockSlot` their plugins as a prop. Under Server Components a block
  rendered by `MarkdownAsync` cannot pass functions to the client, so `BlockSlot` reads them
  from the provider.
- Hydrating `MarkdownAsync`'s output with `Markdown` is not supported: the two render a drawn
  block differently.

Type test (SC-007): `packages/react/test/emit-sealed.test-d.ts` holds
`// @ts-expect-error` on `emitSealed({ type: "root", children: [] })` and on a `Root`
variable. `pnpm typecheck` fails if either line compiles.

## `@playmd/plugin-math`

```ts
export function mathPlugin(options?: { maxSourceLength?: number }): Plugin;
```

- It registers these kinds:
  - `math`: fence `math`, and node `math` (`$$` on its own lines);
  - `math-inline`: node `inlineMath`, covering `$...$` and `$$...$$` inside a paragraph.

  Both have `where: "both"`.
- `markdown` holds the ported micromark constructs with the dollar rule, `mdast-util-math`'s
  `fromMarkdown`, `fenceMarkers: ["$$"]`, and the dollar `repair` (research R2).
- `draw` returns `{ format: "trusted-html", engine: "katex" }`.
- KaTeX runs in `parse`, which keeps the HTML in the spec: only `parse` can turn a
  `ParseError` into an `error` block with KaTeX's reason and line. `parse` is not called while
  a block is incomplete, so rule 3 holds. (Changed while building, T029.)
- An inline formula opened by `$$` has the attribute `display: true` and is typeset in
  display mode.
- The consumer imports `katex/dist/katex.min.css` (quickstart).

## `@playmd/plugin-code`

```ts
export function codePlugin(options?: {
  languages?: Readonly<Record<string, () => Promise<unknown>>>; // replaces the built-in map
  maxSourceLength?: number;
}): Plugin;
```

- It registers the kind `code`: fence `"*"`, `where: "both"`.
- A language missing from the map resolves to `fallback` (a plain code block, not an error).
- `draw` returns `{ format: "trusted-hast", engine: "shiki" }`. The text of the code is
  unchanged.

## `@playmd/plugin-columns`

```ts
export function columnsPlugin(options?: { maxColumns?: number; minColumnWidth?: number }): Plugin;
```

- It has `syntax: true`.
- It registers the kind `columns`: container `columns`, `layout`.
- A `column` outside `columns` is left as S2's plain `div`.
- Invalid options (`maxColumns` not a positive integer, `minColumnWidth` outside 0 to 100)
  throw at setup. The type `ColumnsPluginOptions` is exported.

## `@playmd/plugin-ink`

```ts
export function inkPlugin(): Plugin;
```

- It has `syntax: true`.
- It registers the kinds `ink` (node `textDirective`) and `ink-highlight` (node `highlight`),
  both `layout`.
- The `style` it writes comes from the theme only (FR-021). `==x==` takes the palette's yellow
  background; a colour the theme lacks leaves its span unstyled.

## Package rules

- **No DOM and no React.** Every `packages/plugin-*` package has `lib: ["es2024"]` and the
  same Biome `noRestrictedImports` override as core. `gates.test.ts` probes them too.
- **Package metadata.** Each package has `"sideEffects": false`, ESM only, and core as a
  dependency (`workspace:*`). React is not a peer dependency of any plugin.
