# Spike S0: results

**Status:** in progress. Of the ten questions in the [roadmap](../product/roadmap.md),
seven are answered, two are answered in part (1 and 7), and one is not started
(3). **Last updated:** 2026-12-08.

S0 writes no product code. Each answer carries an evidence label
([AGENTS.md](../../AGENTS.md#evidence-labels)). A result that was observed by
running something on this machine is labelled `[verified]` and says "ran". A
document or page that was read in part is `[single source]`.

## How it was done, and what that limits

- One Linux machine: kernel 7.0.0-44, Node 22.22.1, pnpm 12.23.0, Google Chrome
  158.0.8127.88 (headless), bubblewrap 0.11.1, gcc 15.2.0. No Electron, no
  Docker, no account at E2B or Vercel.
- Every package was fetched into its own scratch folder outside this repo. A
  tarball was read before anything ran. Installs used `--ignore-scripts`. Code
  from a package ran under `node --permission` (read access to one folder, no
  network, no child processes) or inside `bwrap` with the network off.
- Browser tests ran in headless Chrome with its own profile, against two local
  origins on `127.0.0.1`, and read results over the DevTools protocol.
- The probe scripts live in a scratch folder and are not kept in this repo, with
  one exception: the 20 SVGs and 31 hostile payloads of question 8 are in
  `packages/core/test/fixtures/sanitize-svg/`. The inputs that matter are listed
  below, so a result can be reproduced.
- Chrome is not Electron. Where a result is about Chromium behaviour, it holds
  for Chrome 158 and says nothing yet about the Chromium inside the Electron
  that learning will ship.

## Summary

| # | Question | Status | Answer in one line |
|---|---|---|---|
| 1 | Sandboxed iframe, CSP, Pyodide, `new Function` | partial (Chrome only) | Works with `unsafe-eval` and an own-origin document; Pyodide cannot run with `connect-src 'none'` |
| 2 | Does `srcdoc` inherit the parent's CSP | answered | Yes; it can only be tightened, never relaxed |
| 3 | Iframe on the 3D open book page of learning | not started | Needs the learning app running in Electron |
| 4 | D2 in a browser worker | answered | Yes; but 17 MB, and it failed inside an opaque-origin frame |
| 5 | MCP Apps requirements; Jupyter client | answered | Jupyter spec is 5.5; no Jupyter client in the browser; MCP Apps allow no `unsafe-eval` |
| 6 | `remend` as a dependency | answered | Yes, with three caveats; it does not close code fences |
| 7 | Isolation provider | partial (local only) | `bwrap` works; E2B and Vercel Sandbox untested |
| 8 | Engines in a Server Component | answered | All five render; Mermaid cannot; engine output is not safe to insert as is |
| 9 | License, OSV, age of packages | answered for the current list | 419 packages, no advisory, no `MAL-`; three licences to review |
| 10 | Parser for fenced divs and spans | answered (prototype, Node only) | Feasible: about 390 own lines plus 380 copied; four rules the ADR did not have |

## 1. Sandboxed iframe, CSP, Pyodide and `new Function`

**Answer, on Chrome 158.** Yes, with conditions. A widget document served from
its own origin, with its own CSP header, inside `<iframe sandbox="allow-scripts">`
(no `allow-same-origin`):

- ran `new Function('return 1+1')` and compiled WebAssembly [verified];
- loaded Pyodide 314.0.8 (Python 3.14.2) in 1.3 s from local files, ran
  `sum(range(101))` = 5050, and kept state between calls (`x = 41`, then
  `x + 1` gave 42) [verified];
- could not read the parent's DOM or use `localStorage` (its origin is opaque),
  and could not reach another origin, either with `fetch` or with Python's
  `pyfetch` [verified].

The CSP that worked: `default-src 'none'; script-src 'self' 'unsafe-inline'
'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'self'`.

**Two findings that differ from [ADR 0004](../decisions/0004-sandboxed-code-and-host-trust-policy.md).**

1. "A CSP that allows no network" cannot hold for Pyodide. With
   `connect-src 'none'` it did not finish loading: no report arrived in 120 s
   [verified]. It must fetch its own files (`pyodide.asm.wasm` 9.6 MB,
   `python_stdlib.zip` 2.5 MB; 13.9 MB unpacked, 3.6 MB and 2.5 MB gzipped).
   The honest wording is "no network except the origin that serves the
   runtime". Loading the files another way was not tried.
2. `'wasm-unsafe-eval'` was not needed once `'unsafe-eval'` was present. So the
   real cost is `'unsafe-eval'`, and question 2 shows where it can be granted.

**Not done.** Electron. It is not installed here, nor in learning's
`node_modules`. Its Chromium version, and whether a custom protocol can send
the CSP header, are untested.

## 2. Does `srcdoc` inherit the parent's CSP

**Answer.** It inherits it, and it can only add restrictions. The host page had
`script-src 'unsafe-inline'` (no `unsafe-eval`) and `connect-src` to one origin.
Each frame ran the same probe [verified].

| Frame | `new Function` | WebAssembly | `fetch` to the allowed origin |
|---|---|---|---|
| `srcdoc` | blocked | blocked | ok |
| `srcdoc` + `<meta>` CSP that tries to relax | blocked | blocked | ok |
| `srcdoc` + `<meta>` CSP `connect-src 'none'` | blocked | blocked | blocked |
| `srcdoc` + `csp="connect-src 'none'"` attribute | blocked | blocked | blocked |
| `blob:` URL document | blocked | blocked | ok |
| `data:` URL document | blocked | blocked | ok |
| own origin, own CSP header (`unsafe-eval`, `connect-src 'none'`) | ok | ok | blocked |

**Consequence.** A strict host page (no `unsafe-eval`) cannot give a widget
`unsafe-eval` through `srcdoc`, `blob:` or `data:`. The widget must be a
separate document on its own origin with its own CSP header. That is what ADR
0004 already says ("on its own origin"); this result makes it a requirement and
rules out `srcdoc` as a shortcut. In Electron this means a custom protocol or a
local server that sets headers [unverified].

## 3. Iframe on a page of the 3D open book in learning

**Not started.** It needs the learning app running in Electron with the book
view open. That is a manual check, or it waits for Electron to be installed
(question 1).

## 4. D2 in a browser worker

**Answer.** Yes. `@d2lang/d2` 0.3.0 (MPL-2.0) builds a real module `Worker` in
the browser. Compile and render of `a -> b: hi` took 306 ms, including starting
the wasm, and gave a 3,985-byte SVG. Creating the worker from a `blob:` URL
also worked (259 ms) [verified].

- **Size.** `dist/browser/index.js` is 5.4 MB and `d2.wasm` is 11.6 MB. A page
  that draws D2 in the browser pays about 17 MB. This is a strong reason to draw
  D2 posters on the server ([ADR 0006](../decisions/0006-neutral-shared-library-consumers-adapt.md)).
- **Inside a sandboxed, opaque-origin frame** both the default worker and the
  `blob:` worker failed with "D2 worker encountered an error", with no CSP
  violation reported [verified]. The cause was not found. It does not block
  the design: D2 turns text into SVG and is trusted code, so it runs in the host
  page, not in the sandbox.
- Learning pins 0.1.34; the latest was 0.3.0, which is what was tested.

## 5. MCP Apps, and which Jupyter client

**Jupyter message specification.** The current version is 5.5
[single source]: I read the Versioning, Streams, Display Data, Execution errors
and Kernel status sections, not the whole file. The five message types we copy exist,
but the field names differ from the sketch in
[execution-model](execution-model.md):

| Sketch | Jupyter 5.5 |
|---|---|
| `status.state` | `status.execution_state` (`busy`, `idle`, `starting`) |
| `error.name`, `error.message` | `error.ename`, `error.evalue` |
| `execute_result.executionCount` | `execute_result.execution_count` |
| `stream.name`, `stream.text`, `display_data.data` | the same |

Jupyter also wraps every message in an envelope (`header.msg_type` and
`content`), while our `KernelMessage` is flat, so the `gateway` backend must unwrap
it whichever names we keep. Renaming the few fields in that same function costs
almost nothing. Decide in S6.

**Jupyter client.** Recommendation: the browser needs none. It talks to
`services/exec` in our own JSON (`KernelMessage`), as ADR 0005 already sketches.
Only the exec service speaks Jupyter to a kernel, and there the choice is
`@jupyterlab/services` (Node) or the reference `jupyter_client` (Python).

| | `@jupyterlab/services` 7.6.7 | `thebe-core` 0.5.0 |
|---|---|---|
| Licence | BSD-3-Clause | MIT |
| Last release | 2026-12-03 | 2025-01-28 |
| Packages in its tree | 47 | 828 |
| OSV advisories in the tree | 0 | 3 packages, 7 advisories (5 in `sanitize-html` 2.13.1, one in `glob` 7.2.3, one in `katex` 0.16.47) |
| Install scripts in the tree | 0 | 2 (`@fortawesome/fontawesome-free`, `fsevents`) |

Both resolved with `minimumReleaseAge: 1440` and nothing installed; the numbers
come from the registry and OSV [verified]. Thebe is built for a page that talks to a Jupyter server
directly, which playmd never does, so it is not a fit.

**MCP Apps** (SEP-1865, `specification/2026-01-26/apps.mdx` in
`modelcontextprotocol/ext-apps`) [single source]: I read the headings and the
sections on CSP, the sandbox proxy and security, about a third of the file:

- A UI is an HTML5 resource at a `ui://` URI with MIME type
  `text/html;profile=mcp-app`. It talks to the host with JSON-RPC 2.0 over
  `postMessage`.
- A host that is a web page MUST wrap the view in a sandbox proxy on a
  different origin, and the proxy's iframe MUST have **`allow-scripts` and
  `allow-same-origin`**. That is the combination ADR 0004 rejects. It is safe in
  the spec's design because the proxy has a different origin from the host; for
  playmd's own widgets the stricter opaque-origin choice stands.
- The view's default CSP is `default-src 'none'; script-src 'self'
  'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;
  connect-src 'none'`, and the spec's CSP template has **no `unsafe-eval`**.
  Nested iframes need declared `frameDomains`, otherwise `frame-src 'none'`.
- **Consequence for S9.** A playmd document served as an MCP App can use tier 1
  and static posters. Tier 2 widgets that use `new Function`, and Pyodide, will
  not run there unless the host grants more than the spec's template.

## 6. `remend` as a dependency

**Answer.** Yes, use it as a dependency; porting it is not needed. `remend`
1.5.1 (Apache-2.0) has no dependencies, no install script and no OSV advisory,
and was published 2026-11-24 [verified]. API:
`remend(text, options)`, per-feature options, and `handlers` for custom steps.
I ran it on the syntax of [ADR 0007](../decisions/0007-pandoc-attribute-syntax-for-containers-spans-highlight.md)
[verified]:

| Input | Result |
|---|---|
| `::: {.columns}` / `::: columns` / `:::: columns`, with or without text | unchanged |
| attributes with underscores (`{.a_b #c_d}`, `kernel=python_3`) | unchanged, no bogus `_` |
| `:::: {.columns}\n::: {.column}\nLeft **bo` | `**bo` closed to `**bo**`, `:::` lines untouched |
| `[word]{.red}`, `[word]{.re`, `[word]` | unchanged |
| `[wor` | `[wor](streamdown:incomplete-link)` by default; `wor` with `linkMode: "text-only"` |
| `==mar`, `==mark==` | unchanged; a custom handler closed `==mar` to `==mar==` |
| code fence left open (`` ```python\nprint(1) ``) | **unchanged**: remend does not close fences |
| a `:::` line or `**x` inside a code block | unchanged |

**Three caveats.**

1. [ARCHITECTURE.md](../../ARCHITECTURE.md) said remend "closes dangling
   emphasis, links and fences". It does not close fences. This is corrected.
   An open fence is not a broken tree, but "is this block still open" must come
   from the splitter, not from remend.
2. The default `linkMode` makes a half-typed `[wor` a link to
   `streamdown:incomplete-link`. Use `linkMode: "text-only"`, or make
   `urlTransform` refuse that scheme.
3. `==` is not handled; add a handler.

Speed: 0.076 ms for 1 KB, 6.2 ms for 195 KB, per call. Only the open block goes
through it, so this is far below the cost of a render.

## 7. Isolation provider

**Local `bwrap` works.** A runner shaped like learning's `jail.ts`, but with no
network, `/usr` read-only, only `ld.so.cache` from `/etc`, and a tmpfs `/tmp`
[verified]:

| Check | Result |
|---|---|
| C program compiled and run inside the jail | `hello from C`, exit 0 |
| Python 3.14.4 cell | ran |
| Start-up of one jail | about 5 ms (mean of 20) |
| Outbound connection | `Network is unreachable` |
| `/home`, `/root`, `/etc/passwd` | not visible; only 4 processes visible |
| Write to `/usr` | read-only file system; the work folder is writable |
| Infinite loop under `prlimit --cpu=1` | killed after 1.01 s (exit 137) |
| 512 MiB allocation under `prlimit --as=256MiB` | `MemoryError` |
| `timeout 2 sleep 10` | stopped after 2.01 s |
| Endless output read through `head -c 100000` | stopped at 100,000 bytes |
| `systemd-run --user --scope -p MemoryMax=64M -p TasksMax=32` | starts (exit 0); the limits were not exercised |

**What learning's jail gives and lacks.** `src/app/main/agents/jail/jail.ts`
[verified] isolates files, processes and users, and shares
the network on purpose, because the agent CLI must reach a model. A search of
`src/app/main/agents` for `ulimit`, `prlimit`, `cgroup`, `seccomp` and
`timeout` finds nothing. playmd must add the network cut and every limit.

**Not done.** E2B and Vercel Sandbox: they need accounts and keys that only the
owner can supply. Fork bomb, disk fill and escape attempts were left for the S6
adversarial suite on purpose; they should not run on a development machine.
`bwrap` needs unprivileged user namespaces, so it is Linux only.

## 8. Engines in a Next.js Server Component

**Answer.** Shiki 4.6.1, KaTeX 0.19.1, ECharts 6.1.0 (`ssr: true`, SVG),
`@viz-js/viz` 3.31.0 and `@d2lang/d2` 0.3.0 all drew in plain Node with no DOM,
and all five drew inside a Next.js 16.5.0 Server Component with no config
(Turbopack, `next build` inside `bwrap` with the network off). The page's HTML
holds the five outputs, and none of the engines is in the client bundle (572,968
bytes of `.next/static`) [verified].

**Mermaid 12.4.1 cannot.** `mermaid.render` threw `document is not defined` in
Node [verified]. A `plugin-mermaid` must draw in the browser and show a
placeholder on the server. This is the case rule 3 of ADR 0006 asks each plugin
to state.

**Not tested:** request-time rendering (the page was prerendered at build time),
webpack, Vercel's runtimes, and D2 0.1.34 (learning's version).

**Finding outside the question: the engine output is not safe to insert.**
Engine output is made from document text, so putting it in a page is the same
kind of sink as `innerHTML`, which rule 2 of [AGENTS.md](../../AGENTS.md) forbids
reaching from document text. I fed hostile input to each engine [verified]:

| Engine | Result |
|---|---|
| Graphviz | `URL="javascript:alert(1)"` became `href="javascript:alert(1)"` in the SVG |
| D2 0.3.0 | rejected `link: "javascript:..."` at compile time; kept `icon: "https://..."` as an external `href` |
| KaTeX 0.19.1 | `\href` and `\htmlClass` are disabled by default |
| ECharts, and label text in Graphviz and D2 | markup in text is escaped; no `<script>`, no event attribute |

**Follow-up: an SVG inside `<img>` stays inert.** One SVG held a `<script>`, an
`onload` on the root, an `<image>` pointing at an outside URL and a
`javascript:` link over the whole drawing. Headless Chrome 158 loaded it twice
from a local server that logs every request: once inline in the page (the
control), once as `<img src="data:image/svg+xml;base64,...">`, and a mouse click
was sent to the middle of each. The inline copy made four requests (`script`,
`onload`, `image`, `js-link`); the `<img>` copy made none [verified]. Not tested:
other browsers, `<object>` and `<embed>`.

**Follow-up: inline SVG after a sanitizer.** Liam chose inline over `<img>`
(2026-12-08), so I built a sanitizer prototype and tested it; the design is
[ADR 0009](../decisions/0009-inline-svg-after-a-sanitizer-that-also-scopes-it.md).
Inline drawing is not safe or even correct without scoping: real D2 output has
CSS rules that are not tied to the drawing (`.shape`, `.connection`), and ECharts
ids and classes (`zr0-s0`, `.zr1-cls-2:hover`) can repeat between two charts on
a page. Results, Node 22.22.1 and Chrome 158 [verified]:

- 20 real SVGs (Graphviz 5, D2 11, ECharts 4) were all accepted, each in under
  16 ms, and are stable when parsed and serialized again.
- 31 hostile payloads, each alone on a page, hovered and clicked: raw inline, 20
  made a request to the test server; sanitized inline, 0 did. Raw, two
  payloads changed the page's CSS and one set a global through an `id`;
  sanitized, none did.
- Screenshots of 19 real SVGs, raw against sanitized: 18 identical pixel for
  pixel. The 19th has an animation and differs from itself between two raw runs.
- Not tested: Mermaid (cannot be drawn on a server; its default labels use
  `foreignObject`, which the sanitizer drops [unverified]), other browsers,
  Electron, and a React path.

Graphviz output also starts with an XML prolog and a DOCTYPE, which belong
outside an HTML fragment. **Consequence:** a poster step must sanitize the SVG
(allowed elements and attributes, URL schemes limited to `http`, `https` and
`#`, no external `href` on images unless the host allows it, no prolog) or draw
it as an `<img>` data URL, which stops scripts and links but also stops theme
variables and selectable text. This needs its own decision.

## 9. Licences, advisories and age of the packages

**Answer for the current list.** The list is the direct dependencies the plan
names for S1 to S4 (`unified`, `remark-parse`, `remark-rehype`,
`hast-util-to-jsx-runtime`, `react`, `react-dom`, `zod`, `marked`, `remend`,
`micromark-extension-directive`, `mdast-util-from-markdown`, `micromark`,
`remark-highlight-mark`, `shiki`, `katex`, `mermaid`, `@d2lang/d2`,
`@viz-js/viz`, `echarts`, `next`, `react-markdown` 10.1.0, `remark-gfm`,
`rehype-raw`, and `typescript`, `@biomejs/biome`, `vitest`, `@types/react`,
`@types/node`). pnpm resolved the whole tree without installing (`--lockfile-only
--ignore-scripts`), and every package was checked against the registry and OSV
[verified].

- **419 packages. 0 OSV advisories, 0 `MAL-` malware advisories.** None
  deprecated.
- **No version younger than 24 hours.** The youngest is 26 hours old. The
  cooldown in `pnpm-workspace.yaml` does work: `next` 16.5.1 had been out about
  20.6 hours, and pnpm chose 16.5.0 [verified].
- **One install script:** `fsevents` 2.3.3 (`node-gyp rebuild`), from `vite`,
  macOS only. Leave builds blocked.
- **Licences:** 282 MIT, 46 Apache-2.0, 36 ISC, 13 MPL-2.0 and others. Three
  need a human look:
  - `elkjs` 0.12.2, `EPL-2.0 OR GPL-3.0-or-later`, via `mermaid`. It reaches
    every consumer of `plugin-mermaid`. Decide with the licence question in S10.
  - `@img/sharp-libvips-*`, `LGPL-3.0-or-later`, via `sharp` via `next`. Only in
    `apps/docs`, which is private.
  - `khroma` 2.1.0, via `mermaid`: its registry `license` field is empty. The
    upstream repository is detected as MIT by GitHub [single source].
- **MPL-2.0 packages worth knowing:** `pyodide` and `@d2lang/d2` (file-level
  copyleft; use as unmodified dependencies).

**Not covered.** The expression-language candidates of S4 (undecided), a build
tool for the packages (undecided), and platform-specific packages for
platforms other than the one resolved. Re-run on the real lockfile when S1
creates one, and sweep it with `osv-scanner`.

## 10. A parser for fenced divs and bracketed spans

**Answer.** Yes. One micromark extension, started from
`micromark-extension-directive` 4.0.0 (MIT), parses fenced divs and bracketed
spans, and it works with `remend`, the block splitter and `remark-gfm`. I built
a prototype in a scratch folder and ran 52 checks plus 7 more with GFM; all
pass [verified]. The prototype is not in this repo.

**Size.** About 390 lines of our own code: the container construct (199, adapted
from upstream `directive-container.js`), the span construct (37, adapted from
`directive-text.js`), a line scanner (36), the block splitter (66) and the
plugin (43). Another 380 lines are copied unchanged from upstream
(`factory-attributes`, `factory-label`) or with one change (`factory-name`).
`mdast-util-directive` is reused as it is. This is far less than the cost the
ADR set as the limit, so the extension is worth owning.

**What it was tested against** (Node 22.22.1, `unified` 11.0.5, `remark-parse`
11.0.0, `marked` 18.4.0, `remend` 1.5.1, `remark-gfm` 4.0.1):

| Check | Result |
|---|---|
| Div cases (36 cases with the span cases below): bare word, `{attributes}`, closer longer or shorter than the opener, nested divs of equal and of different length, three levels, siblings, blank lines inside, `:::` inside a code fence, a div never closed, stray closer, a div in a quote and in a list, indented code | as specified |
| Spans: nested inline, nested spans, `bg-` colours, escaped, in code, in a heading, a list item and a table cell, across a soft line break | as specified |
| Plain markdown with the plugin on and off: 15 documents (12 of this repo's docs that do not show the syntax, 3 written by hand) | identical HTML |
| Ink: `{.zzz style="..." onclick="..." #id}` | only palette classes survive |
| Splitter and parser on 6,000 random documents (2,710 divs, with bad openers, fences, 4-space code and stray closers mixed in) | same top-level divs in every document, except 370 that contain a raw `<div>` line (see item 5 below) |
| Split at every character of a document with nested divs and a code fence holding `:::` (249 prefixes) | never throws; blocks always concatenate to the input; finished blocks never change; a div appears when its opener line ends and is complete when its closer line ends |
| `remend` on the last block of every prefix | never throws; no `streamdown:` link; the new syntax is left alone |
| `==mark==` with `remark-highlight-mark` 1.4.0 next to the extension | works, alone and inside a span or a div |
| Table, task list, strikethrough, autolink, footnote with `remark-gfm` | works; output with and without the plugin is the same on 3 GFM documents |
| Mutation check: remove code-fence awareness, classify a half-typed last line, let an inner `:::` close the outer div | each makes 1 to 7 of the checks fail; the original code passes all 52 |

**Four rules that the ADR did not have, found by the prototype.**

1. **The splitter must ask the parser what an opener is.** A regular expression
   for "opener line" disagreed with the real tokenizer on 473 of 30,000 random
   lines (`::: {.a}}`, `:::{#i}{#i}`). A disagreement is not harmless: the
   splitter counts an opener the parser rejects, the outer div never closes,
   and it swallows the rest of the document. The prototype's scanner calls the
   tokenizer for any line that starts with three colons (a few per document), so
   the two cannot differ. Upstream also has a bug that matters here: a tab is not
   treated as white space in a name (`:::a<TAB>x` becomes a div named `a<TAB>x`),
   because `unicodeWhitespace` does not know micromark's negative codes (checked on
   the unmodified 4.0.0: the node's name is `"a\tx"`). The
   copy of `factory-name` fixes it.
2. **A fence starts in column 0.** With one to three spaces of indent, a line may
   belong to a list item, which a line scanner cannot know. The first random
   document that broke the splitter was `- item`, `more text`, `   ::: d`: the
   parser puts the div inside the list item; the splitter cut the block there.
   With column 0 there is no such case. A div inside a list item still parses,
   because the splitter does not cut the list.
3. **A fence line is final only when its line ends.** While streaming, `:::` can
   still become `::: {.x}`, and a closing ```` ``` ```` can still grow into text.
   So the splitter does not classify a last line that has no line ending, and a
   div whose closer is still being typed stays open. This is what rule 3 of
   AGENTS.md needs ("not until its fence is closed").
4. **Nesting costs quadratic time.** Parsing nested divs: 25 levels 19 ms, 200
   levels 127 ms, 800 levels 2.2 s. This is the same for any micromark container:
   `remark-parse` on 800 nested list items takes 9 s. (Nested quotes are fast:
   7 ms.) A document from a language model is untrusted text, so the splitter
   flags a div deeper than 8 levels (`tooDeep`) and the renderer must not parse
   it. Splitting 1,500 nested divs takes 0.2 ms.

**Known differences and limits.**

5. A raw HTML block line such as `<div>` makes `:::` on the next lines literal
   text in a whole-document parse, but the splitter still opens a div there.
   Only blocks are parsed separately, so the splitter's reading wins. The two readings
   differ in 370 of the 6,000 random documents, all of which contain a `<div>` or
   `</div>` line.
6. `marked` rewrites `\r\n` to `\n` in a token's raw text, so the round trip
   breaks. The caller must normalize line endings first.
7. `remend` appends a closing `_` at the very end of a text, even after a
   half-typed attribute list (`[a _b]{.red` becomes `[a _b]{.red_`). The result is
   literal text until the real `}` arrives; the tree is never broken.
8. `==`: `remark-highlight-mark` 1.4.0 makes a node of type `highlight`, which
   `remark-rehype` turns into a `<div>`. The plugin must map it to `<mark>` (one
   line). Its `micromark-extension-highlight-mark` 1.2.0 imports `uvu/assert` at
   run time, so a test library ships to every consumer (`lib/index.js:16`
   was read) [verified]. The extension is 125 lines (MIT). Liam chose to copy it
   into `core` (ADR 0007, amendment).
9. Worst case for spans: 4,000 unclosed `[` in one paragraph takes 17 to 22 ms,
   plain `remark-parse` takes 7 to 10 ms. No blow-up was found. Parsing a
   44 KB document takes about 130 ms against about 85 ms without the extension.

**Not covered.** Anything in a browser or Electron: everything ran in Node 22,
and a bundle for the browser was not built. Spans or divs with HTML entities or
non-Latin attribute values. `rehype-raw`. Streaming through a real `<Markdown>`
component (does not exist yet). A leaf directive is not registered, so `::name`
and `:name[x]` stay literal.

## What this changes in the docs

Fixed now, because the result was plain:

- ARCHITECTURE.md: `remend` does not close fences (question 6).
- [execution-model](execution-model.md): Jupyter specification is 5.5, its field
  names differ, and the precedent in learning's `jail.ts` was read (questions 5
  and 7).
- [ADR 0007](../decisions/0007-pandoc-attribute-syntax-for-containers-spans-highlight.md):
  an amendment records rules 1 to 4 of question 10.
- [block-format](block-format.md): fences start in column 0.

Decided by Liam on 2026-12-08, and where each decision went:

1. **CSP:** the widget frame has no network; the Pyodide frame may reach only the
   origin that serves its runtime; frames are documents on their own origin, never
   `srcdoc`; an MCP App has no `unsafe-eval`. In
   [ADR 0004](../decisions/0004-sandboxed-code-and-host-trust-policy.md).
2. **SVG from engines:** drawn inline, after a sanitizer that also scopes it. In
   [ADR 0009](../decisions/0009-inline-svg-after-a-sanitizer-that-also-scopes-it.md)
   (accepted), and in rule 2 of AGENTS.md.
3. **Jupyter:** Thebe rejected; `KernelMessage` keeps its own camelCase names and
   `fromJupyter` in the `gateway` backend translates. In
   [ADR 0005](../decisions/0005-jupyter-messages-and-exec-service.md).
4. **Pipeline:** redesigned into ten stages with an owner and a host for each, and
   `plugin-mermaid` draws only in a browser, with a fallback on a server. In
   [ADR 0008](../decisions/0008-render-pipeline-stages-owners-and-hosts.md)
   (accepted) and [ARCHITECTURE.md](../../ARCHITECTURE.md).
5. **`==`:** copy the 125-line micromark extension into `core`. In the amendment of
   [ADR 0007](../decisions/0007-pandoc-attribute-syntax-for-containers-spans-highlight.md).

## Not done in S0

- Question 3, and the Electron part of questions 1 and 2: no Electron here.
- Question 7: E2B and Vercel Sandbox need accounts and keys; fork bomb, disk fill
  and escape attempts belong to the S6 adversarial suite.
- Question 9: the S4 expression-language candidates and the build tool are not
  chosen yet.
- The scripts, the question 10 prototype and the sanitizer prototype with its
  hostile suite code are in a scratch folder and are not kept in this repo. Only
  the sanitizer's inputs are (see "How it was done, and what that limits").
