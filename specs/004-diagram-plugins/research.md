# Research: Diagram plugins, the Next.js wiring and the docs app

Phase 0 of [plan.md](plan.md). Each decision names what was read and how far it was checked,
with the labels of `AGENTS.md`. Registry dates and OSV results were read on 2026-12-10 at about
13:57 UTC.

## R1. The sealer loads on demand (US1, FR-001 to FR-004)

**Decision.** `drawAndSeal` stops calling the synchronous `seal` and calls a new internal
`sealLazily(poster, options): Promise<SealResult>` (`packages/core/src/seal/seal-lazily.ts`).
It loads each format's sealer with a dynamic `import()` the first time that format is sealed:

| Format | Loaded on first use | Heavy modules it carries |
|---|---|---|
| `svg` | `./sanitize-svg.js` | `css-tree` (297,218 B min), `source-map-js` (26,293 B) |
| `trusted-html` | `./parse-trusted-html.js` (new, split out of `seal-trusted.ts`) | `hast-util-from-html` → `parse5` (218,176 B), `entities` (31,327 B) |
| `trusted-hast` | nothing: the guard (`guard-trusted.ts`, split out of `seal-trusted.ts`) stays static | none |

A rejected `import()` (a chunk that failed to load) returns `{ ok: false }`, so the block shows its
fallback and the raw picture never reaches the page (FR-002).

The public `seal` keeps its synchronous signature and its static imports. It stays exported
for compatibility and for tests; a consumer that imports it chooses to ship the sanitizer. The
packages are `sideEffects: false`, so a page that does not import `seal` or `sanitizeSvg` drops
both. **No public signature changes**; the contract lists the two new files and the one new
behaviour (a format's sealer loads on first use).

**Rationale.** The 801,830-byte Markdown-only page of S3a comes from one static chain:
`resolve-blocks` → `seal` → `sanitize-svg` and `seal-trusted` (`docs/reference/bundle-baseline.md`,
measured in S3a) [verified]. `drawAndSeal` is already async and is the only
caller of `seal` inside the packages (`grep` of `packages/*/src`) [verified], so moving the
import behind it changes no caller. The same functions run, so the output stays byte for byte
(FR-004); the S3a tests and the hostile suite prove it, unchanged.

**Alternatives considered.**
- Make the public `seal` async: a breaking change for no gain, since `drawAndSeal` is the path
  every host takes.
- Lazy-load only `sanitize-svg`: leaves `parse5` (about 250 KB) in every page with math, which
  has to parse KaTeX's HTML only once a math block is drawn.
- Ask consumers to pass a sealer in: moves a security gate into consumer hands (ADR 0009).

Risk: `index.ts` still exports `sanitizeSvg` and `seal` statically. A bundler must drop an
unused static re-export of a `sideEffects: false` module and keep the module only in the lazy
chunk; vite 8 (rolldown) is expected to [unverified]. The check below finds it; if it fails,
the two exports move to a subpath (`@playmd/core/seal`), which is a contract change.

**Check.** `bundle.test.ts` gains a `markdown-only` entry. The initial chunks of `markdown-only`,
`math-only` and `code-only` hold no module whose id contains `css-tree`, `source-map-js` or
`parse5`; they may sit in lazy chunks, which load only when a poster of that format is sealed. A vitest test makes the dynamic import fail and expects
the fallback.

## R2. A diagram the engine cannot parse shows an error box (FR-008, SC-008)

**Decision.** A drawn kind's `draw` may resolve to a new `InvalidSource` value instead of a
poster:

```ts
interface InvalidSource {
  readonly format: "invalid";
  readonly reason: string;
  /** 1-based line of the body, as in ParseResult. */
  readonly line?: number | undefined;
}
draw(spec, context): Promise<Poster | InvalidSource>;
```

The host passes it on as `{ ok: false, reason, invalid: { line } }` (an optional field added to
`PosterResult` and `SealResult`). `drawBlocks` and `BlockSlot` then show the same error box as a
`parse` failure (kind, document line, reason; spec 003 FR-007). An `InvalidSource` depends only on
the source, so the host caches it like a poster; a throw or a time-out is still not cached.

**Rationale.** Three of the four engines find syntax errors only while they draw: Graphviz
returns `{ status: "failure", errors }` from `render` (`@viz-js/viz` 3.31.0 `types/index.d.ts`)
[verified]; D2's `validate` and `compile` are async calls into a worker (`@d2lang/d2` 0.3.0
`index.d.ts`) [verified]; Mermaid's `parse` needs the DOM build and runs only in a browser
(spike S0, question 8) [verified]. `parse` must stay pure and synchronous (spec 003 FR-002), so
the error has to come back from `draw`. A thrown error already means "the engine failed" and
shows the fallback; a value keeps the two cases apart without `instanceof` across package
copies.

**Alternatives considered.**
- An error class exported by core: `instanceof` fails when a consumer ends up with two copies
  of core, and a plugin would need a runtime import of core.
- Parse in `parse` with a second, pure parser per engine: none exists for D2 or Mermaid.

## R3. The time limit (FR-008, SC-008)

**Decision.** `HostOptions` gains `drawTimeoutMs`, default 15,000. The host races each `draw`
against a timer; on time-out the block shows its fallback with the reason "took longer than
N ms", the timer is cleared on every path, and the result is not cached.

A timer cannot stop an engine that runs synchronously on the same thread (Graphviz's wasm,
ECharts). For those the size cap (R4) is the bound, and the measured draw time at the cap must
stay well under the limit. D2 runs in a worker on both sides (its `dist/node-esm/worker.js` and
`dist/browser/worker.js` ship in the package) [verified]; the D2 plugin has its own `timeoutMs` option (default 14,000, to
sit below the host's default; a consumer who lowers the host's limit lowers it too) and calls
`d2.dispose()` on time-out, so a stuck worker is dropped and the next block gets a fresh one.
The plugin cannot read the host's limit: `DrawContext` does not carry it, and adding it would be
one more contract change for one plugin. Mermaid is async on the browser's main thread and is bounded by its cap.

**Rationale.** 15 s covers a first D2 draw in a browser, which must fetch about 17 MB before it
can draw (spike S0, question 4) [verified], and is far above every draw time measured in S3a
(KaTeX at the 20,000 cap: about 340 ms; `docs/reference/render-cost.md`) [verified]. `setTimeout`
is available to core (its tsconfig has `types: ["node"]`, and both runtimes have the global)
[verified].

**Alternatives considered.** A per-kind `limits.drawTimeoutMs`: no fixture needs a different
limit per kind (YAGNI). An `AbortSignal` in `DrawContext`: `lib: ["es2024"]` has no such type,
and only D2 could act on it.

## R4. Size caps (FR-009, FR-024)

**Decision.** Each plugin sets `limits.maxSourceLength` from measured draw times, by the S3a
method: extend `packages/react/scripts/measure-posters.mjs` to draw each engine's fixture body
repeated in whole units at growing sizes, and take the largest size whose median draw stays
under 1 s on the dev machine, rounded down. Starting points to measure, not promises: `dot`
20,000, `d2` 20,000, `echarts` 100,000 (data-heavy JSON), `mermaid` 20,000 (measured in the
browser suite). The chosen caps and the times go into `docs/reference/render-cost.md`.

**Rationale.** A cap is the only bound on an in-thread engine (R3). The S3a cap for KaTeX was set
the same way and kept at 20,000 (spec 004 clarification) [verified].

**Amendment, 2026-12-11 (implementation).** A byte cap alone did not bound Graphviz or Mermaid:
a dense 8 KB DOT graph took 19 s, and a 5 KB flowchart 17 s [verified]. Time grows with the
graph's edges and layout, not its length. With the user's choice of 2026-12-11 (structural caps
now, a worker later), each plugin's `parse` also caps the structure:

- Graphviz: at most 150 edges, counted from the text; the layouts dot, neato, twopi, osage and
  patchwork only (circo and fdp passed 1 s near 150 edges); none of the attributes that set
  Graphviz's work limits (`nslimit`, `nslimit1`, `mclimit`, `searchsize`, `remincross`,
  `maxiter`, `epsilon`).
- Mermaid: Mermaid's own `maxEdges` set to 100 (it checks flowcharts only), and at most 100
  relation lines in a class or state diagram; `stateDiagram` (v1) dropped from the list.

The byte caps stayed as first chosen: `dot`, `d2` and `mermaid` 20,000, `echarts` 100,000.
D2's own layout stops near 20 KB (1,024 objects). The times, and what the caps leave open, are in
`docs/reference/render-cost.md` (S3b) and `docs/tech-debt.md`.

## R5. Engines and their calls

Versions are the ones the spike tested, re-checked today. All four have no install script; the
cooldown (`minimumReleaseAge: 1440`) rules out the newest D2 and Viz releases.

| Package | Version | Age | OSV | Licence | Notes |
|---|---|---|---|---|---|
| `@viz-js/viz` | 3.31.0 | 1,751 h | none | MIT | 0 deps; 3.32.0 is 21.7 h old, refused |
| `@d2lang/d2` | 0.3.0 | 235 h | none | MPL-2.0 | 0 deps; 0.4.0 is 20.9 h old, refused |
| `echarts` | 6.1.0 | 4,916 h | none | Apache-2.0 | deps `tslib`, `zrender` 6.0.0 (OSV none); its `prepare` script runs only on a git install |
| `mermaid` | 12.4.1 | 214 h | none | MIT | 22 deps; see R10 |

(registry metadata and OSV queries, 2026-12-10) [verified]

**Graphviz (`plugin-graphviz`, fence `dot`, `where: "both"`).** `await import("@viz-js/viz")`
once, then `instance()` once (both memoised). `viz.render(source, { format: "svg", engine: "dot",
graphAttributes, nodeAttributes, edgeAttributes })`. On `status: "failure"` the plugin returns
`InvalidSource` with the first error's message, and its line when the message names one
(Graphviz writes "syntax error in line N"; the pattern is [unverified] and pinned by a fixture
test). The theme becomes default attributes: `bgcolor: "transparent"`, `color` and `fontcolor`
from `theme.ink`, `fontname` from `theme.fonts.body` (`RenderOptions` in `types/index.d.ts`)
[verified]. The output starts with an XML prolog and a DOCTYPE, which the sanitizer already
drops (spike S0, question 9) [verified].

**D2 (`plugin-d2`, fence `d2`, `where` from options: `"both"` by default, `"server"` to keep the
engine out of browsers, FR-012).** `await import("@d2lang/d2")` once, then `new D2()` once. The
package's `browser` export condition gives a build with an embedded module worker; the
`default` condition gives Node's (`package.json` `exports`) [verified]. Draw: `validate(source)`
first, whose report has one-based `line` and `message` per diagnostic, and on `valid: false`
return `InvalidSource` from the first error; then `renderSVG(source, { noXMLTag: true, pad,
themeOverrides })` (both in `index.d.ts`) [verified]. Colours: `themeOverrides` takes the codes
`n1`–`n7`, `b1`–`b6`, `aa2`, `aa4`, `aa5`, `ab4`, `ab5` [verified]; which code paints what (neutral
ramp from ink to paper, base ramp from `palette.blue`) is [unverified] and is fixed by drawing
the fixture and looking. Fonts: D2 lays text out with the font it measures (only TTF bytes can be
passed: `fontRegular` and friends) [verified], so a CSS font name alone would break its layout.
The plugin keeps D2's own font unless the consumer passes TTF bytes in its options; this is the
one place FR-013's "fonts from the theme" does not hold, recorded in the plan. What the sealer
does with D2's embedded `@font-face` (it keeps only `data:font/woff2` sources,
`sanitize-css.ts`) [verified] is read off the corpus.

Risk: D2 runs in a worker on the server too. Whether its compile fetches an `icon` URL (an
SSRF path from document text) is [unverified]. The server hostile test (R6) draws an icon that
points at a local counting server and requires 0 hits; if D2 fetches, the plugin refuses
`icon` values in `parse` before the engine sees them.

**ECharts (`plugin-echarts`, fence `echarts`, `where: "both"`).** `parse` is pure: `JSON.parse`
the body (the error box gets the line computed from V8's "position N" when the message has one,
[unverified] format, pinned by a test), then walk the option and refuse, with an error box naming
the path: any string that starts with `image://`, any key `image`, `graphic`, `geo` or `map`
(maps are not registered; images would load), and any key whose name ends in `Url`. Nothing is
evaluated: a `formatter` written as a string stays a template string, which ECharts fills with
data, not code (FR-010). Draw, on both sides with the same call so the pictures match (SC-006):
`init(null, themeObject, { renderer: "svg", ssr: true, width, height })`, `setOption({ ...option,
animation: false })`, `renderToSVGString()`, `dispose()` (the spike drew this way in Node)
[single source]. The theme object sets `color` from the palette's `text` colours,
`backgroundColor: "transparent"`, and text, axis and split-line colours from `theme.ink` with
`fontFamily` from `theme.fonts.body`. `width` and `height` come from the plugin's options
(default 640 by 400).

Risk: zrender may number its SVG ids per instance, which would make a server and a browser draw
of one block differ. [unverified]; the SC-006 test finds it, and if so the plugin renumbers the
ids from 0 in its own output before it returns (the sealer still checks every id).

**Mermaid (`plugin-mermaid`, fence `mermaid`, `where: "browser"`).** `await import("mermaid")`
once. Draws run one at a time through a queue, because `initialize` sets global state. Per draw:
`initialize({ startOnLoad: false, securityLevel: "strict", htmlLabels: false, theme: "base",
themeVariables, fontFamily })`, then `parse(source)` (an error becomes `InvalidSource`, with the
line when the error carries one), then `render(id, source)` with an id from a counter. The
config keys are those of Mermaid 11 and later as remembered [unverified]; the browser corpus
proves them: a picture whose labels are not SVG `text` fails FR-011. A diagram type whose
labels still come out as `foreignObject` with `htmlLabels: false` is refused in `parse` by
reading its first keyword against an allow-list of types the corpus proved (fail closed).
`themeVariables` come from the theme: `background` and `primaryColor` from `paper` and
`palette.blue.background`, text and lines from `ink`, `fontFamily` from `fonts.body`.

## R6. Corpus and hostile suite (FR-016, FR-017, SC-003, SC-004)

**Decision.**
- Each plugin package holds `test/fixtures/diagrams.md` (valid, broken, hostile blocks, written
  for this repo), a corpus `test/fixtures/corpus/*.svg` drawn from it, and `dropped.json`, the
  approved list of what the sealer drops per file, in the format of
  `packages/core/test/fixtures/sanitize-svg/`.
- Graphviz, D2 and ECharts: a script `scripts/generate-corpus.mjs` in each package draws the
  corpus in Node; a vitest test draws the fixture again with the installed engine and compares
  the sealer's report with `dropped.json` (US3 scenario 4).
- Mermaid: the corpus is drawn and compared in the browser suite, as Mermaid has no Node path.
- The vitest `same-tree` test runs both hosts in Node, so its "browser host" uses the engines'
  Node builds. The browser suite closes the gap: it draws the valid Graphviz, D2 and ECharts
  blocks with the browser builds and compares each sealed picture with the server's (SC-006).
- Each fixture has a pathological block just under the cap; the browser suite requires it to
  settle, drawn or fallback, within the host's limit (SC-008).
- A server-side test draws the hostile blocks through `createServerHost` with a local HTTP
  server that counts hits, and requires 0 (the D2 icon risk of R5).
- The browser suite (`packages/react/test-browser/`) gains a page with every hostile diagram,
  drawn through the browser host and the real engines; it hovers and clicks every element and
  requires 0 hits on the counting server and no change outside the picture, as S3a does for
  its payloads.

**Rationale.** It extends the S3a suite that already counts hits and checks the page
(`run.mjs`, `hostile.spec.mjs`) [verified] instead of building a second one.

## R7. `@playmd/next` (US4, FR-018, FR-019)

**Decision.** A new package `packages/next`, `@playmd/next`:
- `Markdown`: an async Server Component. It takes the `MarkdownAsync` options plus `theme`, and
  passes a server host made by `createServerHost({ theme })`, kept per theme id in a small module
  map, so the poster cache serves every request. `import "server-only"` on its first line.
- No client export: blocks a server cannot draw use `PlaymdHostProvider` and `BlockSlot`, which
  `@playmd/react` already marks `"use client"` [verified]. A consumer names the browser-drawn
  plugins in its own client file, because plugin objects hold functions and cannot cross the
  Server Component boundary as props.
- Dependencies: `@playmd/core`, `@playmd/react`, `server-only` 0.0.1 (no deps, no install script,
  OSV none) [verified]. Peer dependencies: `next` `>=16.5.0`, `react` `^19`.

A shared host across requests is safe: a poster depends only on its kind, source, attributes
and theme, and the cache key holds all of them (`create-host.ts`) [verified], so no request can
receive a picture made from another request's input other than for the very same text.

**Alternatives considered.** A host per request: no cache across requests, and every request
pays engine warm-up. A client wrapper in the package: it would have to name plugins, which is
the consumer's choice (ADR 0006).

## R8. `apps/docs` and its test (US5, FR-020 to FR-022)

**Decision.**
- `apps/docs`: private Next.js 16.5.1 App Router app (`next` 16.5.1: 72.9 h old, OSV none)
  [verified]. One page, `app/page.tsx`, renders `content/every-block.md` (written for this repo:
  math, code, columns, ink, `d2`, `dot`, `echarts`, `mermaid`) through `@playmd/next`'s
  `Markdown`, inside `app/client-host.tsx` (`"use client"`, a `PlaymdHostProvider` with the
  Mermaid plugin).
- `next.config.ts` lists `@d2lang/d2`, `@viz-js/viz` and `echarts` in `serverExternalPackages`,
  so Node loads them as they ship (D2's worker file and the wasm stay next to their module). The
  spike drew D2 in a Server Component [single source]; whether Next 16.5 bundles D2's worker
  correctly without this is [unverified] and not needed.
- `pnpm test:docs` (`apps/docs/test/run.mjs`): `next build`, `next start` on 127.0.0.1:18113, a
  plain `fetch` of the page (scripts off), then Chromium through `playwright-core`. It checks:
  a typeset math element, coloured code, the columns, the ink marks, one sealed `svg` per D2,
  Graphviz and ECharts block, Mermaid's source in `pre.playmd-fallback`; after load, a Mermaid
  `svg` in place of the box and no console message about hydration. It also scans the built
  client chunks of the page for each server engine's signature strings, which must be absent
  (SC-005, second half). It fails closed, as `test:browser` does.
- `pnpm verify` runs `test:docs` after `test:browser`.
- `pnpm-workspace.yaml` `allowBuilds` stays empty unless `next build` fails without a native
  build; `sharp` is only for image optimisation, which the page does not use.

**Rationale.** It is the roadmap's end-to-end line, checked as a reader gets the page.

## R9. Bundle entries per diagram plugin (US6, FR-015, SC-005)

**Decision.** `packages/react/scripts/entries/` gains `markdown-only`, `dot-only`, `d2-only`,
`echarts-only` and `mermaid-only`; `bundle-entries.mjs` aliases the four new packages.
`bundle.test.ts` checks that a page with one diagram plugin holds no module of the other three
engines in any chunk, and none of its own engine in the initial chunk (each engine loads on
first draw). `measure-bundle.mjs` records initial and total sizes in
`docs/reference/bundle-baseline.md`.

## R10. Licences (FR-025)

**Decision.** Recorded now, decided with the licence question of S10 (product doc, open
question 1):
- `elkjs` 0.12.2, `EPL-2.0 OR GPL-3.0-or-later`, via `mermaid`; reaches every consumer of
  `plugin-mermaid` (spike S0) [verified].
- `khroma` 2.1.0, via `mermaid`: no licence in its registry field (spike S0) [verified].
- `@d2lang/d2` 0.3.0, MPL-2.0: file-level copyleft; playmd uses it unmodified, so no playmd file
  takes the licence [verified for the licence field; the reading of MPL-2.0 is [unverified] legal
  advice].

The lockfile check after install (`lock-osv.mjs`) lists every new package and any `MAL-`
advisory; a licence it shows that is not MIT, ISC, BSD, Apache-2.0 or 0BSD is added here.

## R11. Info strings and attributes (FR-014)

**Decision.** No diagram fence accepts an attribute in S3b (spec assumption). Each plugin's
`parse` returns an error naming the first attribute it finds, and `input.malformed` becomes an
error too, per ADR 0010. `docs/reference/block-format.md` row "`d2`, `mermaid`, `dot`, `echarts`"
changes from "defined in S3b" to "none".

## R12. Where the work runs (Electron, streaming)

Nothing new: hosts and `BlockSlot` already hold rule 3 (no draw before the fence is closed and
the stream is done) and work in Electron's renderer (spec 003) [verified]. Whether Electron's
main process is a server host stays open (ADR 0008).
