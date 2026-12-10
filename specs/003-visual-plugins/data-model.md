# Data model: Visual plugin foundation

Phase 1 of [plan.md](plan.md). The types are TypeScript shapes in `@playmd/core` unless a
package is named. Field rules cite the spec's FRs. Decisions are in [research.md](research.md).

## Plugin

Extends S1/S2's `Plugin` (`packages/core/src/types.ts`).

| Field | Type | Rule |
|---|---|---|
| `name` | `string` | Unique among the plugins passed; a duplicate throws at setup (FR-003). |
| `blockKinds` | `readonly BlockKind[]` | May be empty (a plugin that only adds syntax). |
| `syntax` | `boolean?` | Switches on ADR 0007's syntax (S2, unchanged). |
| `markdown` | `MarkdownExtension?` | The syntax this plugin brings (below). |

### MarkdownExtension

| Field | Type | Rule |
|---|---|---|
| `micromarkExtensions` | `readonly MicromarkExtension[]?` | Added to the parser after ADR 0007's, before the consumer's `remarkPlugins`. |
| `fromMarkdownExtensions` | `readonly FromMarkdownExtension[]?` | Added with them. |
| `fenceMarkers` | `readonly string[]?` | Each is a run of one character, at least 2 long (`"$$"`). The line scanner treats a line that starts with it as a fence opener, and a line of at least as many of the same character as its closer (research R2). |
| `repair` | `(text: string) => string`? | Runs after `remend` on the last open block only (stage 2). It must return text that starts with the input text (a repair only appends). Core checks this and ignores a result that breaks it, or one that throws. `repairBlock` takes the list as `repairs`. |

A top-level fence of a plugin marker is one block of the splitter (`splitBlocks` takes the
markers as `fenceMarkers`): `marked` does not know it, and would cut it at a blank line. Like a
container, the block ends with its closer line, and it is closed once that line has ended.

## BlockKind

Replaces S1's two-field `BlockKind`. `Spec` is the kind's typed description.

| Field | Type | Rule |
|---|---|---|
| `name` | `string` | Unique across all plugins (FR-003). Shown in the error box. |
| `match` | `BlockMatch` | At least one of `fence`, `container` or `node`; a kind that matches nothing throws at setup. Two kinds may not claim the same fence language, container kind or node type (FR-003). |
| `where` | `"server" \| "browser" \| "both"` | ADR 0008 rule 2. Ignored for a `layout` kind, which runs in stage 4 everywhere. |
| `parse` | `(input: BlockInput) => ParseResult<Spec>` | Pure: no draw, fetch or run (FR-002). A throw is caught and becomes an `error` (FR-007). |
| `draw` | `(spec: Spec, context: DrawContext) => Promise<Poster>`? | Stage 5. Exactly one of `draw` or `layout`. |
| `layout` | `(spec: Spec, children: ElementContent[], context: LayoutContext) => Element`? | Stage 4, synchronous; its output is ordinary hast, filtered like the rest. |
| `fallback` | `(input: BlockInput) => Element`? | Default: `pre.playmd-fallback > code` holding the source. |
| `limits` | `{ maxSourceLength?: number }`? | A source longer than this resolves to `fallback` with the note "too large to draw" (research R11). |

### BlockMatch

```ts
interface BlockMatch {
  fence?: readonly string[] | "*";   // code fence languages; "*" = any language the kind's parse accepts
  container?: readonly string[];      // container kinds (S2's ContainerData.kind)
  node?: readonly string[];           // mdast node types: "math", "inlineMath", "textDirective", "highlight"
}
```

Changed while building (T029): the contract's `math` kind takes the `math` fence and the
`math` node of a `$$` block, so a kind may name fences and node types together. It was a
union of three single-field shapes.

`"*"` is allowed for one kind only (the code plugin). A named fence language wins over `"*"`:
`math` goes to the math kind, `python` to code.

### BlockInput

What `parse` and `fallback` receive.

| Field | Type | Note |
|---|---|---|
| `source` | `string` | The body: fence content, container body text, or node value. |
| `language` | `string?` | For a fence: the first word of the info string. |
| `attributes` | `Readonly<Record<string, string \| true>>` | Parsed by `parseInfoString` for a fence (ADR 0010). For a container, S2's `ContainerData.attributes`. For any other node, its `attributes` object when it has one: a directive's, or one a plugin's from-markdown extension sets (the math plugin sets `{ display: true }` on `$$...$$` inside a paragraph). `true` is a bare flag. |
| `display` | `"block" \| "inline"` | `inline` for an inline node (`inlineMath`, `textDirective`, `highlight`). |
| `line` | `number` | 1-based line of the block's first line in the whole document. |

### ParseResult

```ts
type ParseResult<Spec> =
  | { ok: true; spec: Spec }
  | { ok: false; reason: string; line?: number }; // line within the block, 1-based
```

The `ok: false` case covers attributes the kind does not accept, when the kind declares them
an error (US4 scenario 4). A kind that ignores unknown attributes does not report them. Either
way, no attribute is copied to the page by core.

## InfoString

`parseInfoString(meta: string): { language?: string; attributes: Record<string, string | true>; malformed?: string }`

- The form (ADR 0010) is ```` ```lang {key=value key="quoted value" flag} ````.
- Bare tokens match `[\w.-]+`. A quoted value uses `"`, with `\"` as an escape.
- A malformed list (`{run=}`, an unclosed `{`) keeps `language`, returns empty `attributes`
  and puts the reason in `malformed` (spec edge case). The kind decides whether that is an
  error.
- It never throws.

## ResolvedBlock (stage 4)

Stored on the hast element `playmd-block` or `playmd-inline`, in `data.playmd.block`. The
element's children are the source as a text node.

```ts
type ResolvedBlock =
  | { state: "pending"; kind: string; source: string; display }                       // FR-005
  | { state: "error"; kind: string; line: number; reason: string; source: string; display } // FR-006
  | { state: "fallback"; kind: string; source: string; note?: string; display }       // unknown language, unclosed in a static render, over the size cap
  | { state: "ready"; kind: string; spec: unknown; source: string; attributesKey: string; position: number; display };
```

Transitions:

- not closed, or `incomplete` set → `pending`;
- closed → `parse` → `error` or `ready`;
- over the cap → `fallback`.

`pending` never becomes `error` in the same render. A streamed block goes from `pending` to a
resolved state once it is complete, in a later render.

- `position`: the absolute start offset of the node in the normalized document. The streaming
  renderer adds `Block.start` to it (research R5).
- `attributesKey`: the attributes serialized with sorted keys, used in the cache key.

## Host (stage 5)

`createServerHost(options?)` and `createBrowserHost(options?)` both return a `RenderHost`:

| Field | Type | Rule |
|---|---|---|
| `side` | `"server" \| "browser"` | A kind draws only if `where` is `"both"` or equals `side` (FR-009). |
| `theme` | `EngineTheme` | From the options; defaults to `defaultLightTheme`. |
| `draw` | `(kind: BlockKind, block: ReadyBlock) => Promise<PosterResult>` | Never rejects. A disallowed side, a throw or a rejection gives `{ ok: false, fallback }` (FR-007, FR-009). |
| `cacheSize` | option, `number` | LRU entries; default 500. |

Cache:

- The key is `${kind.name}\0${hash(source + "\0" + attributesKey)}\0${themeId}` (FR-010).
- The value is the `Poster` before sealing (ADR 0008 rule 6).
- A second call for a key that is still drawing gets the same promise.

## Poster

What `draw` returns, before sealing:

```ts
type Poster =
  | { format: "svg"; text: string }                     // sealed by sanitizeSvg
  | { format: "trusted-html"; text: string; engine: string } // parsed, then guarded (KaTeX)
  | { format: "trusted-hast"; tree: Root; engine: string };  // guarded (Shiki)
```

## SealedTree (stage 6)

- `SealedTree = Root & { readonly [sealed]: true }`. The symbol `sealed` is declared in core
  and not exported, so no other package can name it.
- Core is the only maker:
  - `sanitizeSvg(text, { scope })` returns
    `{ ok: true; tree: SealedTree; dropped: string[] } | { ok: false; reason: string }`;
  - `seal(poster, { scope })` dispatches on `format` and returns
    `{ ok: true; tree: SealedTree } | { ok: false; reason }`.
- `isSealed(tree)` checks core's `WeakSet` (research R6).
- `dropped` items have the form `"element <name>"`, `"attribute <name> on <element>"`,
  `"style property <name>"` or `"css rule <reason>"`, sorted, with duplicates counted once.

## Scope

`scopeOf({ source, themeId, position }) = "pm-" + base36(cyrb53(source + "\0" + themeId + "\0" + position))`.

- Lowercase, at most 14 characters.
- The same on the server and in the browser for the same block (FR-015).

## EngineTheme

| Field | Type | Rule |
|---|---|---|
| `mode` | `"light" \| "dark"` | |
| `paper`, `ink` | `string` (CSS colour) | |
| `palette` | `Record<PaletteColor, { text: string; background: string }>` partial | `PaletteColor` is one of `red orange yellow green blue purple gray` (ADR 0007). A missing colour leaves its spans unstyled. |
| `fonts` | `{ body: string; code: string }` | |
| `code` | `Partial<Record<CodeTokenRole, string>>`? | Shiki token colours; missing roles fall back to palette entries. |

- `defaultLightTheme` and `defaultDarkTheme` are frozen objects exported from core.
- `themeId(theme)` is the hash of the theme serialized with sorted keys.
- Theme values come from the consumer, never from the document. Plugins write them into
  `style` (FR-021, FR-022).

## ColumnsOptions (`@playmd/plugin-columns`)

| Field | Default | Rule |
|---|---|---|
| `maxColumns` | `4` | Columns past it wrap to a new row. |
| `minColumnWidth` | `20` (percent) | A `width` below it is raised to it. |

- A column's `width` attribute must match `^(100|[1-9][0-9]?)(\.[0-9]+)?%$`.
  - Validated with `zod/mini`.
  - An invalid width is ignored, and the column is flexible (US5 scenario 2).
  - Changed while building: the pattern is narrowed to
    `^(?:100(?:\.0+)?|[1-9][0-9]?(?:\.[0-9]+)?)%$`, because the one above lets `100.5%` through.
- A column with a valid width gets `flex: 0 0 <width>%`. A flexible column gets
  `flex: 1 1 0; min-width: <100 / maxColumns>%`, rounded down to three decimals so that
  `maxColumns` columns always fit in a row; that minimum is what makes the next column wrap.
- `maxColumns` must be an integer of at least 1 and `minColumnWidth` a number above 0 and at
  most 100, checked with `zod/mini`; anything else throws at setup.
- Ink: a span's `style` is `color` from `palette[name].text` and `background-color` from
  `palette[name].background`; `==x==` takes `palette.yellow.background`. The palette class
  names stay on the span.

## Fixtures

Under `packages/core/test/fixtures/blocks/`, written for this repo (FR-023):

| File | Holds |
|---|---|
| `math.md` | Fences, `$$` display, `$` inline, an empty block, at least 5 price forms, `\$` (SC-010) |
| `code.md` | Known languages, an unknown one, none, attributes only, a malformed list |
| `columns.md` | 2 and 3 columns, widths valid and invalid, 5 columns, nested columns, a stray `column` |
| `ink.md` | Every palette colour and background, `==x==`, a class outside the palette, a `style` attribute |
| `errors.md` | A KaTeX parse error, a bad width when the kind reports it, an over-size block, a throwing test kind (SC-008) |
| `all-blocks.md` | One of each, for SC-001, SC-002 and SC-005 |
