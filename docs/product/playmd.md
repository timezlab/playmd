# playmd

**Status:** in progress (S1 to S4 built)
**Owner:** Liam
**Last updated:** 2026-12-22

## Problem

Markdown renderers draw text. When an author wants a reader to change a
parameter and watch what changes, or to run a snippet and see the output, or to
step through an algorithm, the choices today are:

- **react-markdown** and **Streamdown**: static output. Streamdown targets
  chat, but is client-only (`"use client"` at its entry) and its default link
  and image filter allows every prefix ([prior-art](../reference/prior-art.md)).
- **MDX**: runs JavaScript that the author wrote and trusts. It does not fit a
  document an agent just generated, or one a stranger wrote.
- **Quarto and Jupyter**: give the behaviour, but as a notebook product, not a
  renderer that drops into a Next.js app or an Electron app.

The owner has the same need in three places:

1. The learning app renders books with diagrams, charts and formulas inside a
   Tiptap editor; that engine is coupled to the app and cannot be reused.
2. A Next.js project needs the same rendering on the web.
3. Chat answers from agents are plain markdown. An agent that could emit a
   slider, a chart or a runnable cell, and be sure it is safe, would explain
   far more.

## Goals

1. **Drop-in.** Replacing react-markdown with `<Markdown>` changes no output
   for plain markdown. Measured by porting react-markdown's MIT test suite (S1).
2. **Plugins, pay for what you use.** A consumer that imports `core`, `react`
   and `plugin-math` ships no Pyodide, no CodeMirror, no ECharts. Checked by a
   bundle test (S3).
3. **Interactive without code.** Parameters, expressions, bound metrics,
   tables and charts, and a baseline comparison, all declarative and safe by
   construction (S4).
4. **Executable under a trust policy.** Sandboxed widgets, Python in the
   browser, and real kernels for Python, C and other languages, all behind one
   `Kernel` interface. What auto-runs depends on where the document came from
   (S5, S6).
5. **Step visualization.** A program in any language prints frames; a player
   with scrubber, play and speed shows them (S7).
6. **Streaming-safe.** A half-streamed chat answer never executes and never
   throws (S2, S9).
7. **Server and client, on any framework.** Static posters can be drawn on the
   server (a Server Component in Next.js) or in the browser, and only
   interactive blocks hydrate. Electron works too (S3,
   [ADR 0006](../decisions/0006-neutral-shared-library-consumers-adapt.md)).
8. **Documents and chat from one engine.** Plus a package of instructions that
   an agent reads to write valid blocks ([block-format](../reference/block-format.md)
   is its source; S9 ships the prompt form).
9. **Consumers adapt, the spec does not bend.** The learning app is the first
   to migrate, after S3, as a check that the extension points are enough. It is
   not a gate for any slice
   ([ADR 0006](../decisions/0006-neutral-shared-library-consumers-adapt.md)).

## Non-goals

- **Not a Jupyter replacement.** No notebook server, no kernel management UI,
  no file browser. A `::: {.notebook}` block is a multi-cell session inside a page.
- **Not MDX.** No `import`, `export` or JavaScript expressions in a document,
  by design. Embedding a component with props is done by a directive and a
  registry ([roadmap](roadmap.md), S8).
- **Not an agent-UI protocol.** playmd renders documents. Carrying a document
  inside A2UI, MCP Apps or another protocol is an adapter, not the core.
- **No isolation technology of its own.** The exec service wraps a provider.
- **No chart library of its own.** ECharts, D2, Mermaid and Graphviz do the
  drawing.
- **No persistence of reader state.** Parameter values live in memory and the
  URL hash. The document is never rewritten.
- **No collaborative editing** and no hosted service.

## Solution sketch

Three tiers of interactivity, each with its own trust level:

| Tier | What it is | Runs where | Safe for |
|---|---|---|---|
| 1 Declarative | `params`, `data`, `metric`, `table`, `chart`, and `{{expr}}` bindings | a small interpreter in the page; no `eval` | every source |
| 2 Widget | HTML, SVG and JS the author writes | a sandboxed iframe with no network | every source, because the sandbox holds |
| 3 Code | Python in the browser, or C, Python and others on a real kernel | Pyodide in a sandbox, or a server kernel | decided by the host policy |

Around the tiers: a unified (remark, rehype) core with react-markdown's plugin
model; a block splitter and `remend` for streaming; a server entry for Next.js
with static posters; a policy that turns "run on open" from a request into a
decision. The reasons are in the five ADRs; the shape is in
[ARCHITECTURE](../../ARCHITECTURE.md).

## Success metrics

| Metric | Check | Slice |
|---|---|---|
| react-markdown parity | the ported test suite passes; every difference is listed in docs | S1 |
| No work on a half-block | test: split a fenced block at every character; `execute` is called 0 times and no engine draws before the fence closes | S2 |
| Same result on server and client | one fixture document renders to the same blocks through a server host and a browser host | S3 |
| Extension points are enough | learning renders its books through playmd using public extension points only; not a gate for any slice | after S3 |
| Pay for what you use | bundle test: a `core` + `react` + `plugin-math` build contains none of Pyodide, CodeMirror, ECharts | S3 |
| Expression language is closed | adversarial suite: no access to prototypes or globals, a step budget stops runaway loops | S4 |
| Widget sandbox holds | adversarial widgets (network, `parent.document`, navigating the top frame, infinite loop) all fail or are killed | S5 |
| Exec service holds | adversarial suite (fork bomb, memory, output flood, network, escape attempts) passes, and a `security-audit` review is recorded | S6 |

Not measured here, by choice: page speed targets and bundle sizes in kilobytes.
S1 measures a baseline first; numbers are set then, from data.

## Open questions

Each could change the approach. Owner for all: Liam.

1. **Repo visibility and license.** Default: private under `timezlab`;
   decide at S10, before the first publish.
2. **Where the Next.js app deploys** (Vercel or self-hosted). It decides
   which isolation provider and WebSocket path S6 uses.
3. **The auto-run matrix** in [ADR 0004](../decisions/0004-sandboxed-code-and-host-trust-policy.md)
   is proposed; Liam has not confirmed it.
4. **Role of `marked`.** Recommended: block splitter only
   ([ADR 0002](../decisions/0002-unified-core-react-markdown-compatible.md)).
5. **Can one micromark extension parse Pandoc-style fenced divs and bracketed
   spans,** and sit beside `remend` and the block splitter? remark-directive
   cannot read them, and
   [ADR 0007](../decisions/0007-pandoc-attribute-syntax-for-containers-spans-highlight.md)
   chose that syntax anyway. Whether the extension is feasible is S0
   question 10.
6. **Is `{{expr}}` in prose live everywhere?** Closed by S4 (2026-12-22): only in
   a document whose `params` declare a parameter, so `{{` in ordinary text stays
   literal ([block-format](../reference/block-format.md#in-prose)).
7. **Names to secure** before S1 publishes anything: npm org `playmd`, GitHub
   repo `timezlab/playmd`. The GitHub user `playmd` already exists (0 public
   repos), which does not block a repo under `timezlab`.
