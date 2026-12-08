# Draw engine SVG inline, after a sanitizer that also scopes it

**Status:** accepted
**Date:** 2026-12-08
**Deciders:** Liam (chose inline over `<img>` and accepted the sanitizer design on 2026-12-08)

## Context

Graphviz, D2, ECharts and Mermaid turn document text into an SVG string. The
text is controlled by whoever wrote the document, so putting that string in a
page is the same kind of sink as `innerHTML` (rule 2 in
[AGENTS.md](../../AGENTS.md)). S0 question 8 found that Graphviz copies
`URL="javascript:..."` into an `href` and that D2 keeps an outside `icon` URL as
an `<image>` ([spike S0](../reference/spike-s0.md)).

Two safe ways to draw it were tried in headless Chrome 158:

- **`<img src="data:image/svg+xml;...">`** is inert by construction. One SVG held
  a `<script>`, an `onload`, an outside `<image>` and a `javascript:` link; as an
  `<img>` it made 0 requests, inline it made 4 [verified]. It costs clickable
  links, selectable text, and page CSS reaching the drawing.
- **Inline SVG** keeps all three. Liam chose it.

Inline means the SVG is part of the page, and real engine output shows what
that costs (20 SVGs from the three engines, S0):

- D2 puts a `<style>` in the SVG with `@font-face` (base64 fonts), `@keyframes`
  and `@media`. Inline, it applies to the whole page. Some selectors are not tied
  to the drawing: `.shape`, `.connection`, `.appendix text.text` [verified].
- ECharts writes `id="zr0-s0"` and `.zr1-cls-2:hover` from a counter that counts
  up inside one process (`zr0` to `zr3` over four renders) [verified]. Two charts
  from different processes, or one chart drawn twice from a cache, can therefore
  carry the same ids on one page; I did not render two charts from separate
  processes to see it [unverified].
- D2's `<image href="https://...">` makes the reader's browser contact the
  document author's server.
- An `id` becomes a global: `<rect id="unsetGlobal">` set `window.unsetGlobal`
  [verified].

## Decision

One function in `packages/core`, with no DOM import:
`sanitizeSvg(text, { scope })`. It returns a hast tree or a rejection.

1. **Parse** with an HTML5 parser, the algorithm a browser uses (parse5, through
   `hast-util-from-html`). The result must be exactly one `<svg>`; otherwise
   reject. Comments, doctype and XML prolog are dropped.
2. **Elements:** an allowlist of 37: the shapes, `text`, `tspan`, `textPath`,
   gradients, `clipPath`, `mask`, `marker`, `pattern`, `symbol`, `use`, `image`,
   `a`, `style`, `filter` and 9 filter primitives. Anything else is dropped with
   its subtree: `script`, `foreignObject`, `iframe`, `animate`, `set` and the
   rest.
3. **Attributes:** an allowlist of geometry and presentation names. No event
   handler, no `xmlns`, no `data-*`. The `style` attribute keeps only allowlisted
   properties.
4. **URLs.** `a href`: absolute `http:`, `https:` or `mailto:`, checked by the
   WHATWG URL parser and written back in its normalized form, with
   `rel="noopener noreferrer nofollow"`. `use` and `textPath`: `#id` only.
   `image`: `data:image/png|jpeg|gif|webp` only, so an outside image is dropped.
5. **Scope.** Every `id` gets the prefix `<scope>-` and each reference to it
   (`#id`, `url(#id)`) is rewritten. Every CSS selector gets the prefix
   `.<scope> `. Keyframe names and the font-family names the SVG declares are
   prefixed. The scope class goes on the root `<svg>`.
6. **CSS** (css-tree). At-rules: `@media` (only `prefers-color-scheme` and
   `prefers-reduced-motion`), `@keyframes`, `@font-face` (only a
   `data:font/woff2` source). Allowlisted properties; values limited to
   identifiers, numbers, colours and a few functions; `url()` only to `#id`;
   pseudo-classes `hover`, `focus`, `active`, `first-child`, `last-child`. A
   `<style>` that contains a backslash, `<`, `@import` or `expression(` is dropped
   whole.
7. **Caps:** 2,000,000 characters of input, 100 levels of nesting.
8. **A rejection is never drawn raw.** The plugin's `fallback` is shown.

`scope` is a short lowercase string made from the block's source, theme and
position, so a server and a browser agree on it. The function is stage 6 of the
[pipeline](0008-render-pipeline-stages-owners-and-hosts.md), and stage 7 accepts
only its output.

## Evidence

A prototype ([spike S0](../reference/spike-s0.md), question 8, follow-up), run on
Node 22.22.1 and headless Chrome 158.0.8127.88. The prototype code is not in this
repo; its inputs are, in
[packages/core/test/fixtures/sanitize-svg/](../../packages/core/test/fixtures/sanitize-svg/README.md)
(the 20 SVGs and the 31 payloads):

| Check | Result |
|---|---|
| 20 real SVGs (Graphviz 5, D2 11, ECharts 4) | 20 of 20 accepted, each in under 16 ms; serialize, parse, serialize gives the same text for all 20 |
| What was dropped from them | `xmlns`, `data-d2-version`, ECharts `ecmeta_*`, `version` and `baseProfile` on ECharts' root, Graphviz comments and `xlink:title` on links, D2's base64 class names, D2's outside icon, one `fill:[object Object]` that ECharts itself wrote |
| 31 hostile payloads, each alone on a page, hovered and clicked, raw inline | 20 made a request to the test server: `<script>`, `onload`, `onmouseover`, `foreignObject` with `<img>` or `<iframe>`, four `javascript:` links (plain, `xlink:href`, with a tab, with mixed case and a leading space), an `<animate>` that rewrites a link's `href`, an outside `<image>` (two spellings) and `<use>`, CSS `@import`, CSS `url()` in a rule and in a `style` attribute, a remote `@font-face`, two breakouts from the `<svg>` with `<p>`, a second root. The other 11 are inert in Chrome (for example a `data:text/html` link and a SMIL `<set>` on an event attribute) or are CSS and DOM attacks, counted in the next two rows |
| the same 31, sanitized, inline | 0 made a request |
| page CSS (`body`, a canary element with the same classes as D2's) | changed by 2 raw payloads; by 0 sanitized |
| `window.unsetGlobal` set by an `id` | by 1 raw payload; by 0 sanitized |
| 4 harmless SVGs (https link, mailto link, `url(#gradient)`, a `data:` PNG) | all kept |
| screenshots of the 19 real SVGs, raw against sanitized | 18 identical pixel for pixel; the 19th has an animation and differs from itself between two raw runs, so it cannot be compared this way |

Not tested: browsers other than Chrome, Electron, Mermaid output (a server
cannot make it), the React path (the prototype wrote an HTML string), and
engine versions other than `@viz-js/viz` 3.31.0, `@d2lang/d2` 0.3.0 and
`echarts` 6.1.0.

## Alternatives considered

- **`<img>` with a data URL** — safe by construction and no code, but no links,
  no selectable text, no page CSS. Liam chose inline. It stays a possible choice
  for a consumer that wants no sanitizer; it is not built.
- **DOMPurify** — works on a DOM. On a server it needs jsdom, and `core` has no
  DOM (rule 1). Not tested [unverified].
- **`hast-util-sanitize`** — a schema for HTML. I did not read it for SVG, for CSS
  or for `url(#id)` scoping [unverified].
- **Trust the engines** — rejected: Graphviz copies `javascript:` links.
- **A sanitizer in each plugin** — rejected: one forgotten call is a hole. One
  stage, one function, one suite.

## Consequences

**Better:**

- Links in diagrams work, text can be selected, and the drawing sits in the page.
- No SVG string from an engine reaches the DOM unchecked; one function and one
  test suite hold the line.
- Two drawings on a page cannot see each other's ids, styles or fonts.

**Worse:**

- playmd owns about 250 lines of security code and a dependency on `css-tree`
  3.2.1 (MIT; it needs `mdn-data` CC0 and `source-map-js` BSD-3-Clause; the 42
  packages of the prototype's tree have no OSV advisory and no install script
  [verified]).
- An engine that starts to emit a new element loses that part of the drawing
  without an error. The test below turns this into a failing test.
- D2 icons from outside URLs do not show, unless the author gives a `data:` URL.
- A rule that names the root `<svg>` itself no longer matches, because every
  selector is a descendant of the scope class.
- Mermaid is untested and is likely to need configuration: its default labels use
  `foreignObject`, which this function drops [unverified].

**Must now be true:**

- The hostile suite (31 payloads) runs in a headless browser against the real
  output path, not an HTML string. Raw, it shows the attacks run (the control);
  sanitized, nothing makes a request, page CSS is unchanged, no global is set.
- Every engine has a corpus (themes, sketch, links, icons). The list of what is
  dropped is written down per engine version and compared in a test; a new item
  fails it.
- `sanitizeSvg` imports no DOM global; the lint rule for `core` covers it.
- The type of stage 7's input is a sealed tree that only `sanitizeSvg` and the
  parse of trusted hast (Shiki, KaTeX) can make.
- React's handling of `<style>` text is tested. The text of a `<style>` element
  may be escaped, which breaks `>` in a selector [unverified]. If a raw-HTML
  sink is needed, it has exactly one caller: the output of this function.

## Revisit if

A payload gets through; an engine's output needs `foreignObject`; the cost of
keeping the allowlist current exceeds what inline drawing is worth, in which
case `<img>` is the fallback.
