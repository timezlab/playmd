# Research: Visual plugin foundation

Phase 0 of [plan.md](plan.md). Each item gives the finding, the decision and the
alternatives. Sources were read on 2026-12-09 unless a date is given.

Sources:

- npm registry metadata and tarballs of `micromark-extension-math` 3.1.0 (`dev/lib/math-text.js`,
  `dev/lib/math-flow.js`) and `mdast-util-math` 3.0.0 [verified].
- npm registry metadata (publish times, licenses, `scripts`) of the packages in R1 [verified].
- OSV.dev queries for the exact versions in R1 [verified].
- The Pandoc user's guide, extension `tex_math_dollars`, at pandoc.org/MANUAL.html [single source].
  Only the Math section was read, through a fetch tool, and the page states no version.
- [ADR 0008](../../docs/decisions/0008-render-pipeline-stages-owners-and-hosts.md),
  [ADR 0009](../../docs/decisions/0009-inline-svg-after-a-sanitizer-that-also-scopes-it.md),
  [spike S0](../../docs/reference/spike-s0.md) question 8, and
  `packages/core/test/fixtures/sanitize-svg/` [verified].
- A probe on this machine: React 19.3.1 `renderToString` of a `<style>` element (R6).
- The S2 code as built: `split/line-scanner.ts`, `split/split-blocks.ts`, `to-hast.ts`,
  `repair-block.ts`, `syntax/to-hast-handlers.ts`, and react's `streaming-markdown.tsx`.

## R1. Dependencies

**Finding.**

| Package | Version | For | License | Install script | OSV |
|---|---|---|---|---|---|
| `katex` | 0.19.1 | plugin-math | MIT | none | none |
| `mdast-util-math` | 3.0.0 | plugin-math | MIT | none | none |
| `shiki` / `@shikijs/core`, `@shikijs/engine-javascript`, `@shikijs/langs`, `@shikijs/themes` | 4.6.1 (2026-12-07) | plugin-code | MIT | none | none |
| `oniguruma-to-es` | 4.3.4 (through Shiki's JS engine) | plugin-code | MIT | none | none |
| `hast-util-from-html` | 2.1.0 | core (seal) | MIT | none | none |
| `parse5` | 8.0.0 (through `hast-util-from-html`) | core | MIT | none | none |
| `css-tree` | 3.2.1 | core (seal) | MIT | none | none |
| `mdn-data` | 2.27.1 (pinned by `css-tree`) | core | CC0-1.0 | none | none |
| `zod` | 4.6.7 | plugin-columns | MIT | none | none |
| `playwright-core` | 1.65.2 (2026-12-01) | dev, hostile suite | Apache-2.0 | none | none |

Every release is more than 24 hours old. `css-tree` 3.2.1 requires `source-map-js` `^1.2.1`.
Version 1.2.1 has GHSA-68fv-2mgg-jv7q (denial of service, fixed in 1.2.2). The range resolves
to 1.2.2 or later (the latest is 1.3.0), so the lockfile must hold a fixed version.

Newer versions exist of some transitive packages: `oniguruma-to-es` 4.3.6 and `parse5` 8.1.1.
The install resolves whatever the ranges allow, so OSV is checked again against the versions
in the lockfile.

**Decision.**

- Each package is pinned exactly in the package that needs it:
  - `hast-util-from-html` and `css-tree` in `@playmd/core`;
  - `katex` and `mdast-util-math` in `@playmd/plugin-math`;
  - `shiki`'s core packages in `@playmd/plugin-code`;
  - `zod` in `@playmd/plugin-columns`;
  - `playwright-core` as a root dev dependency.
- After the install, `lock-osv` compares the old and new lockfiles and checks every new entry,
  as in S1 and S2.
- The install fails the task if `source-map-js` resolves below 1.2.2.

**Alternatives.**

- `playwright` (the full package): rejected. It downloads browsers in a postinstall step.
  `playwright-core` downloads nothing and drives the installed Chrome 158 (R10).
- `rehype-katex`: rejected. It is a rehype plugin that runs over the whole tree, while a block
  kind is called for each block, and it would add `hast-util-from-html-isomorphic`.

## R2. Math syntax: a port of `micromark-extension-math` with Pandoc's dollar rule

**Finding.**

- `micromark-extension-math` 3.1.0 has no price rule [verified]. In `math-text.js`, an inline
  opener is any run of `$`, and any equal run closes it. `$5 and $10` is math from the first
  `$` to the second. The spec's assumption that remark-math applies the rule was wrong.
- `math-flow.js` treats a line that starts with two or more `$` (after up to three spaces of
  indent) as a fence. A line of at least as many `$` closes it. The fence is shaped like a code
  fence.
- `mdast-util-math` 3.0.0 makes `math` and `inlineMath` nodes. Its `toHast` handlers emit
  `pre > code.language-math` and `code.language-math.math-inline`. We do not use them; the
  plugin's own handlers make the block node (R4).
- Pandoc's `tex_math_dollars` rule [single source]:
  - the opening `$` needs a non-space character right after it;
  - the closing `$` needs a non-space character right before it, and must not be followed
    right away by a digit;
  - `$20,000 and $30,000` is not math;
  - `\$` is a literal dollar.

**Decision.**

- Port `math-text.js` and `math-flow.js` from `dev/lib` into
  `packages/plugin-math/src/syntax/`, each with its MIT header. Add the entry to Reused code in
  `prior-art.md`.
- The inline construct changes in two ways:
  - a single `$` follows Pandoc's rule, using `micromark-util-character`'s whitespace and digit
    tests;
  - a `$$` run inside a paragraph is display math inline, with the same opener and closer
    rules. KaTeX draws it with `displayMode: true`.
- Use `mdast-util-math` 3.0.0 as it is, for `fromMarkdown` only.
- Splitting. The math plugin declares `$$` as a fence marker. When a plugin declares a
  marker, the line scanner treats it as a fence character beside `` ` `` and `~`. A `$$` block
  is then one block, and it is open until its closing line ends, like a code fence.
- Repair. The plugin adds a repair step that runs after `remend`, on the last open block only.
  It closes a half-typed `$` or `$$` with the same rule.
  - We do not use `remend`'s `inlineKatex` option. It would turn "it costs $5 and" into math.
  - The repaired formula is not typeset while it streams (R4). The repair only stops the rest
    of the line from flipping between text and math.

**Alternatives.**

- Upstream `micromark-extension-math` as a dependency, with no price rule: rejected. Chat
  answers quote prices, and US1 scenario 3 requires them to stay text.
- A remark transform that turns math back into text after parsing: rejected. The parse has
  already eaten the emphasis and links between the two dollars.
- ```` ```math ```` fences only: rejected by the user's answer of 2026-12-09.

## R3. The plugin contract

**Finding.** S1 declared `BlockKind { name, where }` and `Plugin { name, blockKinds, syntax }`
(`packages/core/src/types.ts`), with no consumer yet. ADR 0008 rule 2 adds `where` and
`fallback`. ARCHITECTURE stage 4 adds `parse`, and stage 5 adds `draw`. Columns and ink draw
nothing: they rearrange or colour hast that already exists, synchronously, and their output
holds no engine text.

**Decision.** This is the shape in [data-model.md](data-model.md) and
[contracts/public-api.md](contracts/public-api.md).

- A `BlockKind` matches one of three things:
  - a code fence language (`fence: ["math"]`, or `"*"` for the code plugin, which takes every
    language it knows);
  - a container kind (`container: ["columns"]`);
  - an mdast node type (`node: ["math", "inlineMath", "textDirective", "highlight"]`).
- `parse(input)` returns `{ ok: true, spec }` or `{ ok: false, reason, line? }`. Core does not
  know about zod.
  - plugin-columns uses `zod/mini` for its attributes.
  - Math and code read only a string, so they import no validator. This keeps the math-only
    bundle small (US6).
- A kind has exactly one of two outputs:
  - `draw(spec, context)` returns a poster. It is asynchronous and host-bound (stage 5), and its
    output is sealed (stage 6).
  - `layout(spec, children, context)` returns hast, synchronously, at stage 4. Its output holds
    only elements and properties the plugin built and children core already made, so it goes
    through `filterTree` like any other hast.
- `fallback(input)` returns hast for a kind that cannot be drawn where it is asked. The default
  is the source in a `pre` with the class `playmd-fallback`.
- `limits.maxSourceLength` is the size cap. A larger source shows as plain source with a note
  (R11).
- `Plugin` gains `markdown`, for the syntax a plugin brings:
  - `micromarkExtensions` and `fromMarkdownExtensions`;
  - `fenceMarkers` (for example `["$$"]`);
  - `repair` (a text-to-text step for the open block).
- `Plugin.syntax` (ADR 0007's syntax) stays as it is.
- Setup check: a plugin name listed twice, or a kind name or match claimed by two plugins,
  throws at setup. This extends `isSyntaxOn`'s entry check into a `resolvePlugins(options)`
  that runs once per options object. It is a consumer's programming error (ADR 0008 amendment),
  so it is thrown, not drawn.

**Alternatives.**

- A separate `InlineKind` type for inline math and ink: rejected. It would hold the same fields
  under a second name. A kind that matches an inline node is still a `BlockKind`, and the name
  stays the one ADR 0002 gives.
- zod schemas in the contract (`schema: ZodType`): rejected. They would put zod into core and
  into every bundle.

## R4. Stage 4: the block node

**Finding.** S2's `to-hast.ts` turns mdast into hast with `remark-rehype`, and the container
handler leaves `data.playmd` on a `div`. A React consumer's `components` map is keyed by tag
name. A code fence's mdast node does not record whether its fence closed.
`split/line-scanner.ts` has `fenceOpener` and `closesFence` to tell.

**Decision.**

- Core adds `remark-rehype` handlers for every matched node.
  - Each matched fence, container or node becomes one hast element, `playmd-block` (or
    `playmd-inline` for an inline node).
  - Its `data.playmd.block` holds a `ResolvedBlock`: `pending`, `error`, `fallback` or `ready`
    (data-model.md).
  - The element's children are the source as text, so a consumer with no plugin runtime still
    shows something readable.
- `pending` is used:
  - when the caller passes `incomplete: true`. The streaming renderer passes it for every
    block while `isStreaming` is set, closed or not, as S2 does for `useIsIncomplete`;
  - or when a fence or container is not closed in a streamed block.
  A pending block is never parsed, so an error from its half-written body never shows
  (FR-005).
- A fence that is not closed in a render without `isStreaming` is the end of a static
  document, not text still arriving. It resolves to `fallback`: its source shows and nothing
  draws, so it never sits as "loading" forever.
- `parse` runs inside a `try`. A throw becomes `error` with the reason "the plugin failed to
  read this block", and the message goes to the error box (FR-007, ADR 0008 rule 8). The
  `line` is the block's start line in the document, plus the line `parse` reports, if any.
- A `layout` kind is applied in the same pass, children first, so columns inside columns lay
  out level by level.
- `playmd-block` and `playmd-inline` pass `filterTree` whatever `allowedElements` or
  `disallowedElements` say. Their content is filtered when it is drawn, not before. This is
  recorded in the parity doc.

**Alternatives.**

- `div` and `span` with `data.playmd`, as S2's containers use: rejected for drawn kinds. A
  consumer's `components.div` would receive the poster slot, and `allowedElements: ["p"]`
  would silently remove every math block.
- Parse a pending block and hide its error: rejected. It does the work twice and risks
  showing the error for a frame.

## R5. Hosts, cache and scope

**Finding.**

- Spike S0 (question 8) drew KaTeX and Shiki in plain Node with no DOM [verified].
- Shiki's JavaScript regex engine needs no WebAssembly: `@shikijs/engine-javascript` 4.6.1's
  `dist/*.mjs` never names `WebAssembly` (read at install, T003) [verified].
- ADR 0008 leaves "where the default server host lives" open.
- Both hosts in this slice call the same pure engines. They differ in their `side` (for
  `where`) and in where their cache lives.

**Decision.**

- `createServerHost(options)` and `createBrowserHost(options)` live in `@playmd/core`. Both
  are built on one internal `createHost({ side })`. They import no DOM and no `node:` module.
  - This closes ADR 0008's open question. An amendment to ADR 0008 records it. S3b's
    `@playmd/next` imports `createServerHost` and adds the Next.js wiring only.
- A host:
  - draws a `ready` block whose kind allows its side;
  - otherwise returns the kind's fallback (FR-009);
  - catches a `draw` that throws or rejects and returns the fallback (FR-007).
- Cache.
  - The key is `kind name + "\0" + hash(source + "\0" + canonical attributes) + "\0" + theme
    id`.
  - The value is the poster before sealing (ADR 0008 rule 6).
  - It is an LRU of 500 entries per host, with the size as an option.
  - Two calls for one key while the first is still drawing share one promise, so US3
    scenario 4 holds for parallel blocks too.
- Hash: `cyrb53`, 53 bits, rendered in base 36. It needs no `node:crypto` and no
  `crypto.subtle`, which would make it async and missing outside secure contexts. It is not a
  security hash. A collision only makes two blocks share a cached poster, and the source is
  part of the scope input (below).
- The theme id is the hash of the theme serialized with sorted keys, so two equal themes
  share entries.
- Scope: `"pm-" + base36(cyrb53(source + "\0" + themeId + "\0" + position))`.
  - `position` is the absolute start offset of the node in the normalized document.
  - The streaming renderer adds each block's `start` (S2's `Block.start`) to positions inside
    the block, so a block gets the same scope streamed or not, on the server or in the
    browser.
  - This settles ADR 0008's last open item, the inputs of `scope`. The same ADR 0008 amendment
    records it.

**Alternatives.**

- A separate `@playmd/host-server` package: rejected. It would hold one function, and both
  hosts are pure.
- `node:crypto` SHA-256 on the server: rejected. The browser would need the same hash
  synchronously.

## R6. Sealing

**Finding.**

- ADR 0009 fixes the rules of `sanitizeSvg` and names `hast-util-from-html` (parse5) and
  `css-tree`.
- ADR 0009 also left one question open: whether React escapes the text of a `<style>`
  element, which would break `>` in a selector. A probe answers it.
  React 19.3.1's `renderToString` of
  `<svg><style>.pm-x > .a { fill: red } .b::after { content: "&" }</style></svg>`
  emits the text unchanged, for a `<style>` inside both `svg` and `div` [verified]. In the
  browser, React sets a style element's text as a text node, which the CSS parser reads as
  written.
- KaTeX gives an HTML string. Shiki's `codeToHast` gives hast. Neither output is document text
  inserted raw. KaTeX escapes the formula text, and with `trust: false` it refuses `\href`,
  `\url`, `\includegraphics` and `\htmlClass`, `\htmlId`, `\htmlStyle`, `\htmlData` (spike S0)
  [verified]. `\color{...}` writes a `style` value, which KaTeX checks against
  `/^(#[a-f0-9]{3,4}|#[a-f0-9]{6}|#[a-f0-9]{8}|[a-f0-9]{6}|[a-z]+)$/i` and otherwise throws a
  `ParseError` (`parseColorGroup` in `katex` 0.19.1 `dist/katex.mjs`) [verified]. An
  untrusted `\href`, `\url`, `\includegraphics` or `\html*` is not thrown: KaTeX draws the
  command's name as text in `errorColor` inside the formula (`formatUnsupportedCmd`)
  [verified].

**Decision.**

- `sanitizeSvg(text, { scope })` lives in `packages/core/src/seal/`, per ADR 0009, with the
  numbered rules as its tests. It returns `{ ok: true, tree: SealedTree, dropped }` or
  `{ ok: false, reason }`. `dropped` lists what was removed, for the corpus test (R14).
- `sealTrusted(poster)` is for an engine that gives structured output (`trusted-html` or
  `trusted-hast`).
  - It parses HTML with `hast-util-from-html` (fragment mode), the same parser on both sides.
  - It then runs a guard:
    - it drops `script`, `style`, `iframe`, `object`, `embed`, `foreignObject`, `link` and
      `meta` elements;
    - it drops every `on*` attribute and every URL attribute (`href`, `src`, `xlink:href`,
      `action`, `formaction`);
    - it drops a `style` value that holds `url(`, `expression(`, `@import`, `\` or `<`.
  - It needs no scope: KaTeX and Shiki emit no `id`. The guard drops any `id` it finds.
- `SealedTree` is a hast `Root` with a brand that only core can add:
  `declare const sealed: unique symbol`. The type is exported and the symbol is not.
  - Core also keeps a `WeakSet` of the trees it sealed. `isSealed(tree)` checks it.
  - React's emitter checks `isSealed` at run time and shows the fallback for a tree that fails
    it. A tree that went through an `as` cast in a plugin is still refused.
  - The type test is `@ts-expect-error` on `emitSealed({ type: "root", children: [] })`
    (SC-007).
- No `dangerouslySetInnerHTML` is needed. The probe shows that React keeps the style text, so
  ADR 0009's "one raw-HTML caller" fallback is not used.

**Alternatives.**

- Run KaTeX's output through `sanitizeSvg`: rejected. It is HTML and MathML, not one `<svg>`.
- Trust KaTeX and Shiki output with no guard: rejected. The guard costs a tree walk and turns
  a future engine change into a dropped attribute instead of a hole.

## R7. Stage 7 in React

**Finding.**

- `MarkdownAsync` awaits `toHast`, so it can await posters too.
- `Markdown` and `MarkdownHooks` render synchronously or in an effect.
- The streaming renderer is a client module (S2, research R7).
- Rule 3 means posters draw only after the stream ends.

**Decision.**

- `MarkdownAsync` accepts `host`. It calls `toHast({ ...options, host })`, which runs stages
  4 to 6 to the end, so the static HTML holds the posters (SC-001).
- `Markdown`, `MarkdownHooks` and the streaming renderer render each `playmd-block` through
  `BlockSlot`, a `"use client"` component registered under that tag name in the components
  map.
  - `BlockSlot` shows the fallback or the error box at once.
  - For a `ready` block it draws in an effect with the browser host from context
    (`<PlaymdHostProvider host>`, or a default browser host made once per module), then emits
    the sealed tree.
  - Before the draw finishes, it shows the source with the class `playmd-drawing`.
- Effects do not run on the server, so a `Markdown` rendered on a server shows the source, and
  the browser draws after hydration. This matches the Mermaid example in ARCHITECTURE.
- A block that `MarkdownAsync` already drew on the server arrives as sealed hast inside the
  HTML. It is emitted directly. `BlockSlot` is used only for blocks with no poster yet.
- `emitSealed(tree: SealedTree)` is the only function that turns a poster into React elements.
  It uses `toJsxRuntime` with `space: "svg"` when the root is `svg`. It is exported for the
  type test and for S3b, not for consumers.

**Changed while building (T036 to T038).**

- Hydrating `MarkdownAsync`'s HTML with a client `Markdown` is not a supported pairing. The
  client has no poster for its first render, so the two would differ. The supported paths are
  the two above: `MarkdownAsync` as a Server Component, where a drawn block is plain elements
  and nothing hydrates, and `Markdown` on both sides, where both render the source and the
  browser draws after hydration. `hydrate-posters.test.tsx` tests these two; T037's first
  wording asked for the unsupported pairing.
- The math plugin runs KaTeX in `parse` (see the contract), so it keeps a bounded memo of
  `parse` results (500 formulas per plugin instance): the same formula rendered again does
  not run KaTeX again (US3 scenario 4).
- The test of equal trees through both hosts with the real plugins is
  `packages/react/test/same-tree.test.ts`: core's tests cannot import the plugins (core's
  `rootDir`), and the react package sees both.

**Alternatives.**

- Use `use()` with a promise in `Markdown` to draw during render: rejected. The promise must
  be cached outside the component, and the server path would then suspend in a component that
  S1 promised renders synchronously.
- Draw in `toHastSync` with sync engines: rejected. Shiki loads grammars asynchronously, and
  stage 5 is host-bound by ADR 0008.

## R8. Engines

**Decision.**

- **KaTeX** `renderToString(source, options)`, with these options:
  - `displayMode` for fences and `$$`;
  - `throwOnError: true`, so that a `ParseError` becomes an `error` block with its message
    and position;
  - `trust: false`, `strict: "ignore"`, `output: "htmlAndMathml"`;
  - `maxSize: 50`, `maxExpand: 1000`.

  The MathML part carries the source as its `annotation`, which is the accessible text
  (US1 scenario 1). An empty or whitespace-only source draws an empty math block and calls no
  engine. The KaTeX CSS and fonts are the consumer's import, as the quickstart notes. The option
  names are those of `katex` 0.19.1's `types/katex.d.ts` (`KatexOptions`, `ParseError`)
  [verified].
- **Shiki**, through `createHighlighterCore` from `@shikijs/core` and
  `createJavaScriptRegexEngine` from `@shikijs/engine-javascript`.
  - Languages come from a curated map of about 30 names (with aliases) to
    `() => import("@shikijs/langs/<name>")`. A bundler makes each one its own chunk, so a
    grammar loads only when a document uses it (FR-019, US6 scenario 2).
  - A consumer can pass its own map.
  - An unknown language, or a grammar the JS engine refuses, resolves to `fallback`: a plain
    code block, as in S2. It is not an error.
  - Colours: the plugin builds a Shiki theme object from `EngineTheme.code` (missing roles
    fall back to palette entries) and passes it to `createHighlighterCore`. Shiki takes a
    theme as a plain object, so no bundled Shiki theme is used and no colour comes from the
    plugin itself (FR-022). `@shikijs/core` 4.6.1 also exports `createCssVariablesTheme`
    [verified]; the plugin may use it instead and set the variables from the same
    `EngineTheme.code`.

**Alternatives.**

- Shiki's Oniguruma WASM engine: rejected. It is about 600 KB of WASM and needs an async init
  in each host.
- `highlight.js` or `starry-night`: rejected. S0 tested Shiki.

## R9. Theme, columns and ink

**Decision.**

- `EngineTheme` has these fields:
  - `mode` (`light` or `dark`);
  - `paper` and `ink`;
  - `palette`: the seven ADR 0007 colours, each with `text` and `background`;
  - `fonts`: `body` and `code`;
  - `code`: token colours, defaulting to palette entries.

  `defaultLightTheme` and `defaultDarkTheme` are exported from core. The consumer passes a
  theme in `CoreOptions.theme`, which is read by stage 4 layout kinds and passed to `draw`.
- Ink is a `layout` kind on `textDirective` and `highlight` nodes.
  - It writes `style` with `color` and `background-color` from the theme.
  - The values come from the theme, never from the document.
  - A palette name the theme lacks leaves the span unstyled.
  - The palette `class` names stay, so a consumer's CSS can still target them.
- Columns is a `layout` kind on the container `columns`. It makes a flex row.
  - Each direct `column` child gets `flex: 0 0 <width>%` when its `width` attribute parses as
    a number from 1 to 100 followed by `%`. Otherwise the column is `flex: 1 1 0`.
  - Defaults: `maxColumns: 4` and `minColumnWidth: 20` (percent). Both are set in the plugin's
    options.
  - Columns past the limit wrap to a new row (`flex-wrap: wrap`).
  - A `column` outside `columns` is a plain `div`.

**Alternatives.**

- CSS classes plus a stylesheet the consumer imports: rejected as the only path. A server
  render with no stylesheet would show no colour, and FR-022 asks plugins to read the theme.
  The class names stay as hooks for CSS.

## R10. The hostile suite in a real browser

**Finding.**

- Chrome 158.0.8127.108 is installed at `C:\Program Files\Google\Chrome\Application` (Edge
  158 also is). ADR 0009's evidence used Chrome 158.0.8127.88.
- The payloads call `HIT` with a label.
- vite 8.4.1 and React 19.3.1 are already in the workspace.

**Decision.**

- `packages/core/test-browser/hostile.spec.mjs` runs under a script that starts two things:
  - a Node HTTP server on `127.0.0.1:18112`, which counts hits at `/hit?label=...` and serves
    the test page;
  - `playwright-core` with `channel: "chrome"`, headless.
- The test page is built by vite from `test-browser/page/`. It renders through `emitSealed`
  with `react-dom/client`, which is the real path.
- For each payload, alone on a fresh page, the script runs a control and a sealed run:
  - **Control:** render the raw SVG through a test-only raw sink, hover, click, and wait
    500 ms. Then compare with ADR 0009's table: the same 20 labels hit, CSS changed by the same
    2, and the global set by the same 1.
  - **Sealed:** `sanitizeSvg`, then `emitSealed`, then the same actions. It expects 0 hits,
    `getComputedStyle` of `body` and of the canary unchanged, `window.unsetGlobal` undefined,
    and no element outside the root `svg` added to the document.
- The 4 benign SVGs keep their link, mailto, gradient and image.
- US2 scenario 4 (two pictures with the same ids) is a page with two corpus SVGs. Each one's
  computed fill comes from its own gradient.
- The command is `pnpm test:browser`. `pnpm verify` becomes
  `lint && typecheck && test && test:browser`.
- If no Chrome or Edge is found, the script fails closed: it exits non-zero with the message
  "Install Chrome or Edge, or set PLAYMD_BROWSER to a Chromium executable". A run where the
  suite never ran must not count as a pass.

**Changed while building (T033, T034).**

- The suite lives in `packages/react/test-browser/`, not `packages/core/test-browser/`. Its page
  renders with `react-dom/client`, and the gate forbids React anywhere in `packages/core/**`.
  The output path it tests, `emitSealed`, is React's anyway.
- The control writes the payload into the page's HTML on the server (`/raw.html`), not with
  `innerHTML`. `innerHTML` never runs a `<script>`, and a `<script>` in a fragment made by
  `createContextualFragment` did not run either in Chrome 158: `script-element` made no
  request. Written into the HTML, the control matches ADR 0009's table exactly (20 payloads
  made requests, 2 changed page CSS, 1 set a global), with Chrome 158.0.8127.108 [verified].
- Turning off the attribute allowlist did not make the sealed run fail: React 19 does not set
  an event handler given as a string, and blocks `javascript:` URLs. The unit tests pin the
  allowlist; the browser suite checks the whole path. Letting CSS `url()` through did make it
  fail (`style-css-url`, `style-font-face-remote`).

**Alternatives.**

- jsdom: rejected. ADR 0009 requires a real browser, and jsdom makes no network requests for
  CSS or SVG.
- `playwright` with a downloaded browser: rejected in R1.

## R11. Size caps

**Decision.** These are starting values. They are confirmed by a measurement task that times
KaTeX and Shiki on this machine and records the numbers in `render-cost.md`.

- Math: 20,000 characters per formula.
- Code: 100,000 characters per block.

A block over its cap resolves to `fallback` with the note "too large to draw". The sanitizer
keeps ADR 0009's caps: 2,000,000 characters and 100 levels.

## R12. The bundle test

**Decision.**

- `packages/react/scripts/measure-bundle.mjs` gains named entries:
  - `math-only.js`: `Markdown`, plus `@playmd/plugin-math`;
  - `code-only.js`;
  - `all.js`.
- A vitest test in `packages/react/test/bundle.test.ts` builds `math-only` with vite, using
  the source aliases.
  - It lists the module ids of the initial chunk.
  - It fails if any id matches `pyodide`, `codemirror`, `echarts`, `shiki`, `@shikijs`,
    `plugin-code`, `plugin-columns` or `plugin-ink` (SC-006).
- A second case builds `code-only` and checks that `@shikijs/langs/python` is not in the
  initial chunk.
- The sizes go into `bundle-baseline.md` beside S2's (SC-009).

## R13. Records

**Decision.**

- **ADR 0010, "Code fence info strings: language first, a bare key is a flag".** It records
  the clarification of 2026-12-09 and closes the tech-debt entry in the same change (FR-024).
- **An amendment to ADR 0008:** the hosts live in core, and the scope inputs are as in R5.
- **The roadmap:** S3 is split into S3a and S3b, with each "Done when" line assigned (FR-026).
- **`block-format.md`** gains the info strings of `math`, code and the columns attributes.

## R14. The corpus and its approved dropped list

**Decision.**

- `packages/core/test/fixtures/sanitize-svg/dropped.json` maps each corpus file to the sorted
  list of what `sanitizeSvg` removed from it, for example `"attribute xmlns on svg"` or
  `"element image (outside URL)"`.
- The first version is written from the README's S0 list and checked by hand against the
  sanitizer's output. Each entry is either in the README's list or justified in the commit
  message.
- The test fails on any difference in either direction (FR-017).
