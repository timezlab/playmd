# Architecture

**Intended shape, 2026-12-22. Built so far (S1, S2, S3a, S3b, S4): `packages/core` runs stages 0 to
6: the fenced-div, span and `==` syntax behind a plugin, the plugin contract, stage 4's
blocks, a server and a browser host, the sealer with `sanitizeSvg`, and the filter before
emit. `packages/react` runs stage 7 (`Markdown`, `MarkdownAsync`, `MarkdownHooks`, posters
through `BlockSlot` and `emitSealed`) and, with `isStreaming`, renders block by block. The
plugins `math`, `code`, `columns`, `ink`, `d2`, `graphviz`, `echarts` and `mermaid` are
built. `packages/next` exists with `Markdown`, a Server Component that draws through a server
host kept per theme. `plugin-params` adds parameters and formulas: stage 4b evaluates them, and
stage 8 is real for them (`plugin-params/react`), with charts from `plugin-echarts`. `apps/docs`
renders one page with every static block and one with parameters. Everything else here
is not built yet.** Each slice in the
[roadmap](docs/product/roadmap.md) makes part of this real; when code and this
page disagree, the code is right and this page is the bug.

playmd is a pnpm monorepo. A small core turns markdown into a tree; plugins add
block kinds; a React layer draws the tree; a sandbox and a kernel layer run
code. A consumer installs only the plugins it uses.

## Packages and dependency direction

An arrow means "may import". Nothing imports against an arrow.

```
apps/docs ──▶ next ──▶ react ──▶ core
                 │
plugin-*  ───────┼──▶ core            (a plugin's /react entry may import react)
plugin-widget ───┼──▶ sandbox ──▶ core
plugin-code-run, plugin-notebook ──▶ kernel, sandbox ──▶ core
services/exec ──▶ kernel protocol types only
```

| Directory | npm name | Role | Must not import |
|---|---|---|---|
| `packages/core` | `@playmd/core` | unified pipeline, `Plugin` and `BlockKind` types, the block splitter, the `remend` wrapper, the fenced-div and bracketed-span syntax extension ([ADR 0007](docs/decisions/0007-pandoc-attribute-syntax-for-containers-spans-highlight.md)), `EngineTheme`, `RenderHost` and both hosts (`createServerHost`, `createBrowserHost`), stages 4 to 6, `sanitizeSvg` ([ADR 0009](docs/decisions/0009-inline-svg-after-a-sanitizer-that-also-scopes-it.md)) | `react`, any DOM global |
| `packages/react` | `@playmd/react` | `<Markdown>` with react-markdown's props, islands, hydration, per-block memo | `next`, any plugin |
| `packages/next` | `@playmd/next` | server entry for RSC that wires a server `RenderHost` into Server Components, helper that mints exec tokens | a plugin's browser-only entry |
| `packages/sandbox` | `@playmd/sandbox` | sandboxed iframe host, bridge message schema, heartbeat watchdog | `kernel` |
| `packages/kernel` | `@playmd/kernel` | `Kernel` interface, backends (`pyodide`, `gateway`, `runner`), the run policy | `react` |
| `packages/plugin-<name>` | `@playmd/plugin-<name>` | one capability: `math`, `code`, `mermaid`, `d2`, `graphviz`, `echarts`, `columns`, `ink`, `params`, `widget`, `code-run`, `notebook`, `directives` | another plugin |
| `services/exec` | private | HTTP and WebSocket service that runs kernels inside an isolation provider | `react`, `next` |
| `apps/docs` | private | docs site, playground, test host for every package | nothing: it is the top |

Plugins never import each other. Shared code moves down into `core`,
`sandbox` or `kernel`. Plugin directories are flat (`packages/plugin-math`),
because `pnpm-workspace.yaml` globs `packages/*` one level deep.

## How a document becomes a page

Ten stages ([ADR 0008](docs/decisions/0008-render-pipeline-stages-owners-and-hosts.md)).
Stages 0 to 4 are pure functions of text: they live in `core`, use no DOM and no
React, and give the same result on a server, in a browser and in Electron.
Stage 5 is the first that depends on where the code runs.

```
text ─▶ 0 normalize ─▶ 1 split ─▶ 2 repair ─▶ 3 parse ─▶ 4, 4b resolve, bind ─▶ 5 poster ─▶ 6 seal ─▶ 7 emit ─▶ 8 islands ─▶ 9 execute
        └───────────────────── core, runs anywhere ──────────────────────┘         host-bound    core      react     browser     iframe, exec
```

| # | Stage | Task | Owner | Runs where | If it fails |
|---|---|---|---|---|---|
| 0 | Normalize | Turn `\r\n` and `\r` into `\n`. `marked` rewrites them, which breaks the rule that blocks add up to the input. | `core` | anywhere | cannot fail |
| 1 | Split | Cut the text into blocks. A top-level div is one block however many blank lines it holds. Flag each block `closed` and `tooDeep` (more than 8 levels). A last line with no line ending is not classified, because `:::` may still become `::: {.x}`. Fences start in column 0. A text with a link definition or a footnote stays one block, so its references resolve. Each block is memoized by its text in `react`. | `core`: a line scanner that asks the tokenizer what an opener is, and `marked`'s lexer for the rest | anywhere | never throws; an open div or fence is an open block |
| 2 | Repair | In the one block that is still open, close dangling emphasis and links (`remend`, `linkMode: "text-only"`, a handler for `==`). Closed blocks are left alone. It does not close a fence. | `core` | anywhere | the text goes on unchanged |
| 3 | Parse | Block text to mdast: unified, remark-parse, the fenced-div, bracketed-span and `==` extension (on only when a plugin asks), and the consumer's `remarkPlugins`. GFM is not on by default: a consumer adds `remark-gfm`, as with react-markdown. A `tooDeep` div is parsed with the syntax off, so its `:::` lines show as text. | `core` | anywhere | a malformed construct stays literal text |
| 4 | Resolve | mdast to hast. A kind matches a fence language, a `:::` container or an mdast node. Its `parse` checks the body and returns a typed spec, or an error node with the line and the reason (a plugin may use a zod schema; core does not depend on zod). A drawn kind becomes a `playmd-block` or `playmd-inline` element that the filter props cannot remove; a layout kind (columns, ink) rewrites its element with the theme. A block that is not closed, or any block while the text streams, becomes a `pending` node: nothing draws or runs from it. Ink keeps only palette classes. | `core` and each plugin's `parse` | anywhere | an error node |
| 4b | Bind | Give the whole document to the one plugin that has a `binder`. It evaluates every formula with the parameters at their defaults: a `bound` kind gets its content, a drawn kind with `bind` gets its body with values in it. What the browser needs to evaluate again goes beside the tree as plain JSON. It never runs on incomplete text. | `core` calls it; `plugin-params` evaluates | anywhere | an error node, or a formula's reason in its place |
| 5 | Poster | Draw a static picture of a kind: chart, diagram, math, highlighted code. The plugin says where it can draw and what to show where it cannot. The result is cached, before sealing, by kind, a hash of the source, language, display and attributes, and the theme id. | each plugin's `draw`, called through a `RenderHost`; the interface and both hosts are in `core` | a server host, a browser host (a worker for D2) or Electron's renderer, as the plugin allows | the plugin's `fallback` |
| 6 | Seal | Turn each engine string into hast. For SVG: allowlist the elements, attributes, URLs and CSS, and scope ids, selectors, keyframes and font names ([ADR 0009](docs/decisions/0009-inline-svg-after-a-sanitizer-that-also-scopes-it.md)). A trusted engine's HTML or hast (KaTeX, Shiki) is parsed and checked for scripts, event attributes and unsafe URLs. The scope is a hash of the source, the theme id and the block's position in the whole text, so a block gets the same scope streamed or not, on a server or in a browser. The result is a sealed tree. | `core`: `seal`, `sanitizeSvg` | anywhere | the plugin's `fallback` |
| 7 | Emit | hast to React elements, one component per block kind. A server renders them to HTML; a browser renders or hydrates them. It accepts only sealed trees (`emitSealed`, checked by a type test). A block not drawn on the server is drawn in the browser after hydration, by `BlockSlot`. | `react`; `next` wires the server host | server (RSC, SSR) and browser | an error boundary per block |
| 8 | Islands | Hydrate only the blocks that need it: parameters now, widgets and code cells later. A plugin brings its own client components (`InteractivePlugin.islands`), and `react` places them around the document and each bound block. Parameter values live in memory and, where the consumer turns it on, in the URL hash; bound blocks evaluate their formulas again ([ADR 0003](docs/decisions/0003-params-and-expressions-not-code.md)), and a chart is drawn and sealed again through stages 5 and 6. | `react` and the plugins' `/react` entries | browser | the content at the defaults, or the last picture, stays on the page |
| 9 | Execute | `decideRun`, then a `Kernel`; the messages that come back are drawn as outputs. A widget and Pyodide run in a sandboxed iframe; a server kernel runs in the exec service ([ADR 0004](docs/decisions/0004-sandboxed-code-and-host-trust-policy.md), [ADR 0005](docs/decisions/0005-jupyter-messages-and-exec-service.md)). | `kernel`, `sandbox`, `services/exec` | browser to iframe, or browser to exec service | an error message as output |

Stages 1 and 2 run only while `isStreaming` is set; without it the whole text is parsed
once, as react-markdown does. The streaming renderer and the context that carries a block's
incomplete flag (`useIsIncomplete`) are `"use client"` modules, because React's server build
has no `createContext`. `Markdown` itself stays a plain function that renders in a server
component, and imports the streaming renderer only as a component to render.

Where a kind draws, from [spike S0](docs/reference/spike-s0.md) question 8:

| Kind | `where` | Why |
|---|---|---|
| code (Shiki), math (KaTeX), chart (ECharts `ssr`), Graphviz | `both` | each drew in plain Node, with no DOM |
| D2 | `both`, server preferred | it draws on a server; in a browser it costs about 17 MB and a worker |
| Mermaid | `browser` | `document is not defined` in Node; the fallback is its source in a box |

Example, a ```` ```mermaid ```` block in a streamed page. Stages 0 to 4 treat it
like any block: it is `pending` until the line that closes the fence has ended,
and a `pending` block draws nothing. At stage 5 a server host sees `where:
"browser"` and returns the fallback, so the HTML that arrives already shows the
source. After hydration the browser host draws the SVG, stage 6 seals it, and
stage 7 replaces the box.

KaTeX's CSS and fonts are the app's to ship: a page that uses the math plugin imports
`katex/dist/katex.min.css`. Shiki's colours come from the theme as inline styles, so code
needs no stylesheet.

The hosts live in `core`, and the `scope` of stage 6 is settled (ADR 0008's amendment of
2026-12-09). Open: whether Electron's main process also acts as a server host
([ADR 0008](docs/decisions/0008-render-pipeline-stages-owners-and-hosts.md)).

## Trust boundaries

Three places where untrusted input crosses into something that can do harm.
Each has one owner module and one adversarial test suite.

| Boundary | Crossing | Control |
|---|---|---|
| B1: renderer and widget | `postMessage` between the page and a sandboxed iframe | `sandbox="allow-scripts"` without `allow-same-origin`, own origin, CSP with no network (the Pyodide frame may reach only the origin that serves its runtime), every message parsed by a zod schema, heartbeat watchdog |
| B2: browser and exec service | WebSocket carrying code and output | short-lived signed token minted by the Next.js app, rate limits, output cap |
| B3: exec service and isolation provider | provider API that starts a sandbox | one sandbox per session, no network, caps on CPU, memory, disk, processes and time |

playmd does not build isolation. B3 wraps a provider (a local `bwrap` sandbox
for development and Electron, E2B or Vercel Sandbox for hosting). Details:
[execution-model](docs/reference/execution-model.md).

## Where the first code comes from

The learning repo already renders D2, Mermaid, Graphviz, ECharts, KaTeX,
columns and ink inside a Tiptap editor. S3 starts from that code, but the spec
in [block-format](docs/reference/block-format.md), not learning, defines what
each plugin does ([ADR 0006](docs/decisions/0006-neutral-shared-library-consumers-adapt.md)).
Learning migrates afterwards, as a consumer and not as a gate, and keeps three
things of its own: the Tiptap adapter, the adapter from its `ThemeTokens` to
`EngineTheme`, and its wiki-link plugin.
Paths below are in the learning repo, under
`src/app/renderer/src/features/book/`.

| Today (learning) | Becomes |
|---|---|
| `diagram/diagram-block.ts`, `diagram-languages.ts`, `diagram-info.ts` | `core` block kinds and the shared info-string parser |
| `diagram/engine-renderer.ts`, `drawing-cache.ts` | `RenderHost.draw` plus a cache keyed by source and theme |
| `diagram/chart-*`, `mermaid-renderer.ts` | `plugin-echarts`, `plugin-mermaid` |
| `math/*` | `plugin-math` |
| `columns.ts`, `ink.ts` | `plugin-columns`, `plugin-ink` |
| `src/app/main/diagrams/*` (engines run in the Electron main process) | a `RenderHost` that learning supplies; the browser and server hosts live here |

A rule from learning's ADR 0005 keeps holding for that consumer: its engines
take only text or JSON and run no AI-written code. playmd allows more, so
learning keeps the rule by configuration: it enables the declarative tier and
nothing else ([ADR 0004](docs/decisions/0004-sandboxed-code-and-host-trust-policy.md)).
