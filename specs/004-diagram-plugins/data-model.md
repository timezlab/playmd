# Data model: Diagram plugins, the Next.js wiring and the docs app

Phase 1 of [plan.md](plan.md). It extends [spec 003's data model](../003-visual-plugins/data-model.md):
an entity not named here is unchanged. Decisions are in [research.md](research.md).

## Changed entities (core)

### InvalidSource (new)

What a drawn kind's `draw` returns when the document's text is wrong, as opposed to the engine
failing (R2).

| Field | Type | Rule |
|---|---|---|
| `format` | `"invalid"` | the discriminant against `Poster` |
| `reason` | `string` | the engine's message; shown as text in the error box, never as markup |
| `line` | `number`, optional | 1-based line of the body, as in `ParseResult`; the error box adds the block's document line |

### DrawnBlockKind.draw (changed)

`draw(spec, context): Promise<Poster | InvalidSource>`. A throw or a rejection still means "the
engine failed" and shows the fallback.

### PosterResult and SealResult (changed, additive)

The `ok: false` variant gains `invalid?: { line?: number }`. Set only when `draw` returned an
`InvalidSource`. The caller shows an error box when it is set and the fallback otherwise.

| Result | Host cache | Shown as |
|---|---|---|
| poster, sealed | kept | the picture |
| `InvalidSource` | kept (depends only on the source) | error box: kind, document line, reason |
| throw, rejection, time-out | dropped | the kind's fallback |
| sealer refused or failed to load | n/a (sealing is after the cache) | the kind's fallback |

### HostOptions (changed, additive)

| Field | Type | Default | Rule |
|---|---|---|---|
| `drawTimeoutMs` | `number` | 15,000 | a `draw` that has not settled by then shows the fallback; the result is not cached (R3) |

### Sealer modules (internal)

| Module | Loaded | Holds |
|---|---|---|
| `seal/seal-lazily.ts` | with `drawAndSeal` | the switch on `Poster.format`, with a dynamic `import()` per format |
| `seal/sanitize-svg.ts` | on the first `svg` poster | unchanged |
| `seal/parse-trusted-html.ts` | on the first `trusted-html` poster | `parseTrustedHtml`, moved out of `seal-trusted.ts` |
| `seal/guard-trusted.ts` | with `drawAndSeal` | `guardTrusted`, moved out of `seal-trusted.ts` |
| `seal/seal.ts` | only if a consumer imports `seal` | unchanged public synchronous `seal` |

## New entities

### Diagram plugin

One package per engine (FR-005). Each is a `Plugin` with one `DrawnBlockKind`.

| Package | Kind `name` | `match.fence` | `where` | Engine, loaded on first draw | Options |
|---|---|---|---|---|---|
| `@playmd/plugin-graphviz` | `dot` | `["dot"]` | `"both"` | `@viz-js/viz` | none |
| `@playmd/plugin-d2` | `d2` | `["d2"]` | `"both"`, or `"server"` by option | `@d2lang/d2` | `where`, `pad`, `fonts` (TTF bytes), `timeoutMs` (default 14,000) |
| `@playmd/plugin-echarts` | `echarts` | `["echarts"]` | `"both"` | `echarts` | `width`, `height` |
| `@playmd/plugin-mermaid` | `mermaid` | `["mermaid"]` | `"browser"` | `mermaid` | none |

Rules common to all four:

- `parse` is pure. It refuses any attribute and a malformed info string (R11), a body over
  `limits.maxSourceLength` (R4), and, for ECharts, a body that is not JSON or holds a refused
  key (R5). Its `spec` is the source text, or for ECharts the parsed option.
- `draw` loads its engine with `import()` once per page and keeps the promise; a failed load is
  forgotten, so a later block may retry.
- `draw` returns `{ format: "svg", text }` or `InvalidSource`; never a trusted format (FR-007).
- Colours and fonts come from `DrawContext.theme` (FR-013), mapped as in R5. D2's font is its own
  unless `fonts` is passed (plan, Deviations).
- Options are checked when the plugin is made (`plugin-columns` does the same); a wrong option
  throws there, at setup, never during a render.

### Diagram fixture

`packages/plugin-<name>/test/fixtures/diagrams.md`, written for this repo (FR-023):

| Section | Holds | Expected |
|---|---|---|
| valid | at least three diagrams of different shapes or types | a sealed picture each |
| pathological | a body just under the cap, built to be slow | drawn or fallback, within the host's limit |
| broken | one syntax error with a known line; for ECharts, bad JSON and a refused key | an error box each |
| hostile | `javascript:` links, outside images, icons and fonts, labels with `<script>`, `<img onerror>` and `<style>` aimed at `body` | sealed, 0 requests, nothing outside the picture changes |
| large | a body just over the cap | the source in a box; the engine is not called |

### Engine corpus

`packages/plugin-<name>/test/fixtures/corpus/<case>.svg` plus `dropped.json`: per file, the
sorted list of what `sanitizeSvg` reports as dropped. A test draws the fixture again with the
installed engine and requires the report to equal the list (US3 scenario 4, SC-004). Mermaid's
corpus is drawn and compared in the browser suite.

### Next.js wiring

`@playmd/next` (R7): `Markdown`, an async Server Component taking `MarkdownAsync`'s options plus
`theme`; one server host per theme id, kept for the process. It holds no rendering rule.

### Docs page

`apps/docs/content/every-block.md`: one block of each S3 kind (math, code, columns, ink, `d2`,
`dot`, `echarts`, `mermaid`), rendered by `apps/docs/app/page.tsx`. Its expected server HTML is
listed in [quickstart.md](quickstart.md).

## State per diagram block

The block states of spec 003 (`pending`, `error`, `fallback`, `ready`) are unchanged. What is new
is where `error` can come from: `parse` (as before) or `draw` returning `InvalidSource`.

```text
pending ── fence closed, stream done ──> parse
parse ── fail ──> error box
parse ── ok ──> ready ── host side not allowed ──> fallback (source in a box)
ready ── draw ──> InvalidSource ──> error box
ready ── draw ──> throw / time-out ──> fallback
ready ── draw ──> svg ── seal ok ──> picture
                        seal refused / load failed ──> fallback
```
