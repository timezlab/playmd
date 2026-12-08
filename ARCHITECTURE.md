# Architecture

**Intended shape, 2026-12-08. No package exists yet.** Each slice in the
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
| `packages/core` | `@playmd/core` | unified pipeline, `Plugin` and `BlockKind` types, the block splitter, the `remend` wrapper, the fenced-div and bracketed-span syntax extension ([ADR 0007](docs/decisions/0007-pandoc-attribute-syntax-for-containers-spans-highlight.md)), `EngineTheme`, `RenderHost` | `react`, any DOM global |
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

1. **Split.** The source string and `isStreaming` go to the block splitter
   (`marked`'s lexer, made aware of `:::` containers and open fences). A
   finished block is memoized by its text, so a growing stream re-renders only
   the last block ([ADR 0002](docs/decisions/0002-unified-core-react-markdown-compatible.md)).
2. **Repair.** Only the block still open goes through `remend`, which closes
   dangling emphasis, links and fences so the tree is valid mid-stream.
3. **Parse.** `unified` runs the remark and rehype plugins. A plugin's
   `BlockKind.parse` validates a block body against a schema and returns a
   typed spec, or an error node that shows the line and the reason. A bad block
   never throws.
4. **Poster (server or browser).** A `RenderHost` draws a static poster for
   each block: chart as SVG, D2 and Graphviz as SVG, KaTeX as HTML, code
   highlighted. `@playmd/next` wires the server host into Server Components;
   another framework, or Electron, wires its own
   ([ADR 0006](docs/decisions/0006-neutral-shared-library-consumers-adapt.md)).
   On a server the page is readable before any JavaScript arrives. Where the
   default server host lives, in a package of its own or beside `core`, is
   decided in S3 when the first plugin draws on it.
5. **Island (client).** `@playmd/react` hydrates only the blocks that need it:
   parameters, widgets, code cells. Parameter values live in an in-memory store
   mirrored to the URL hash; bound blocks re-evaluate their expressions
   ([ADR 0003](docs/decisions/0003-params-and-expressions-not-code.md)).
6. **Execute.** A code island asks `decideRun`. If the answer is `auto` or the
   reader presses Run, it calls a `Kernel`, and the messages that come back
   are drawn as outputs ([ADR 0004](docs/decisions/0004-sandboxed-code-and-host-trust-policy.md),
   [ADR 0005](docs/decisions/0005-jupyter-messages-and-exec-service.md)).

## Trust boundaries

Three places where untrusted input crosses into something that can do harm.
Each has one owner module and one adversarial test suite.

| Boundary | Crossing | Control |
|---|---|---|
| B1: renderer and widget | `postMessage` between the page and a sandboxed iframe | `sandbox="allow-scripts"` without `allow-same-origin`, own origin, CSP with no network, every message parsed by a zod schema, heartbeat watchdog |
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
