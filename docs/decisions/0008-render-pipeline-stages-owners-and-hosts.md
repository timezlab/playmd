# Fix the markdown-to-DOM pipeline: ten stages, each with one owner and one place to run

**Status:** accepted
**Date:** 2026-12-08
**Deciders:** Liam (asked for the redesign and accepted this ADR on 2026-12-08)

## Context

[ARCHITECTURE.md](../../ARCHITECTURE.md) described six steps. The S0 spike
([spike S0](../reference/spike-s0.md)) showed what that list left open:

- Mermaid cannot draw on a server (`document is not defined`), while Shiki,
  KaTeX, ECharts, Graphviz and D2 can. The "poster" step said "server or
  browser" and did not say who decides, or what a host does that cannot draw a
  kind (question 8).
- Engine output is made from document text and needs a gate before the DOM
  ([ADR 0009](0009-inline-svg-after-a-sanitizer-that-also-scopes-it.md)). The
  list had no place for it.
- The step from hast to the DOM was implicit.
- The splitter and the parser must agree on where a div ends, and a fence line
  counts only once its line has ended (question 10, [ADR 0007](0007-pandoc-attribute-syntax-for-containers-spans-highlight.md)).
- D2 in a browser costs 17 MB, and a page should be readable before JavaScript
  arrives ([ADR 0006](0006-neutral-shared-library-consumers-adapt.md)).

## Decision

Ten stages. The table of tasks, owners and hosts is in
[ARCHITECTURE.md](../../ARCHITECTURE.md#how-a-document-becomes-a-page) and is
the reference; this ADR fixes the rules that hold across it.

1. **Stages 0 to 4 are pure functions of text**, in `packages/core`: normalize,
   split, repair, parse, resolve. They use no DOM and no React and give the same
   result on a server, in a browser and in Electron.
2. **Stage 5 (poster) is the first stage that depends on the host.** A plugin
   declares, for each block kind, `where` (`server`, `browser` or `both`) and a
   `fallback`. A host that cannot draw a kind where it is asked shows the
   fallback. It does not throw.
3. **A poster is a hast tree, never a string for `innerHTML`.** An engine that
   returns an SVG string goes through stage 6. An engine that can give hast
   (Shiki, KaTeX through a parser) is parsed, not inserted.
4. **Stage 6 (seal) cannot be skipped.** Stage 7 accepts only a sealed tree, and
   `sanitizeSvg` is the only way to make one from an engine string.
5. **Stage 7 (emit) is the only stage that imports React.** `@playmd/next` wires
   a server host and mints exec tokens; it draws nothing itself.
6. **Caches.** A finished block is memoized by its text (stages 1 to 4). A poster
   is cached by kind, hash of the source and theme, and the cache holds the
   engine output before sealing. Sealing runs at each emit, because the scope
   depends on where the block sits.
7. **A block that is not closed is `pending` from stage 4 on.** Stages 5 and 9
   refuse it (rule 3 of [AGENTS.md](../../AGENTS.md)).
8. **A failure in any stage is a node in the tree** (an error node or the
   fallback), never an exception that reaches the caller.

## Alternatives considered

- **Keep the six steps** — rejected: it hides who decides where a poster is
  drawn, and the gate in front of the DOM has no place in it.
- **Draw every poster on the server** — rejected: Mermaid cannot, and a consumer
  with no server has no posters.
- **Draw every poster in the browser** — rejected: D2 alone is 17 MB, and nothing
  is readable before JavaScript arrives.
- **Each plugin sanitizes its own output** — rejected: one forgotten call is a
  hole ([ADR 0009](0009-inline-svg-after-a-sanitizer-that-also-scopes-it.md)).

## Consequences

**Better:**

- Each stage has one owner and one place to run, so "where does this code live"
  and "can it run on a server" have an answer before the code is written.
- Server and browser share stages 0 to 4 and 6 to 7 unchanged; only stage 5
  differs, and only for kinds whose plugin says so.
- The gate in front of the DOM is a type, not a convention.

**Worse:**

- The plugin API grows by `where` and `fallback`.
- Two hosts must give the same result for a kind both can draw; a fixture test
  keeps them equal.
- Sealing at each emit costs time: under 16 ms for each of the 20 SVGs of the S0
  corpus [verified].

**Must now be true:**

- One fixture document renders to the same blocks through a server host and a
  browser host (S3); a kind with `where: "browser"` gives its fallback on the
  server host.
- A type test fails if stage 7 is given a tree that stage 6 did not make.
- Appending text re-renders only the last block (S2).
- Nothing draws or runs from a block that is not closed: a test streams a
  document one character at a time and counts calls to stages 5 and 9 (S2, S3).

**Open:**

- Where the default server host lives, in a package of its own or beside `core`
  (decided in S3).
- Whether Electron's main process also serves as a server host, through IPC, or
  only its renderer draws.
- The inputs of `scope`: source hash, theme and position are the proposal.

## Revisit if

A kind needs a stage the ten do not name, or the cost of two hosts is higher
than the posters they save.

## Amendment, 2026-12-09: what rule 8 covers

The decision stands. Porting react-markdown's test suite in S1
([spec 001](../../specs/001-core-react-parity/spec.md), research R4) showed that rule 8
did not say whose failure it means. The suite expects eight thrown errors, all caused by
the consumer's code: `children` that is not a string, a removed prop, both
`allowedElements` and `disallowedElements`, an invalid component, `MarkdownAsync`
rendered synchronously, and a plugin that throws.

- **Rule 8 covers failures caused by document content.** A document is untrusted input
  and must never break a page, so whatever it holds ends as an error node or the
  fallback.
- **A failure caused by the consumer's own code or props is thrown**, as react-markdown
  throws it: a wrong prop type, contradictory props, an invalid component, a remark or
  rehype plugin that throws. These are programming errors, and turning them into nodes
  would hide them.

Decided by the user on 2026-12-09.

## Amendment, 2026-12-09: where the hosts live, and the scope inputs

The decision stands. Building S3a ([spec 003](../../specs/003-visual-plugins/spec.md),
research R5) settled two of the questions left open above.

- **The hosts live in `@playmd/core`.** `createServerHost` and `createBrowserHost` are
  built on one internal host and differ only in their side (for `where`) and in where
  their cache lives. Both call pure engines and import no DOM and no `node:` module, so a
  separate host package would hold one function. `@playmd/next` (S3b) imports
  `createServerHost` and adds only the Next.js wiring.
- **The scope inputs are the block's source, the theme id and its absolute position**
  (its start offset in the normalized document):
  `"pm-" + base36(cyrb53(source + "\0" + themeId + "\0" + position))`. The streaming
  renderer adds each block's start to the positions inside it, so a block gets the same
  scope streamed or not, on the server or in the browser. The hash is not a security
  hash: a collision only makes two blocks share a cached poster.
- **The poster cache key** is the kind (its name and a per-instance id), a hash of the
  source, the language, the display and the attributes, and the theme id. Rule 6 holds:
  the cache holds the poster before sealing.
- **Still open:** whether Electron's main process also serves as a server host.

Recorded with spec 003 on 2026-12-09.

## Amendment, 2026-12-10: a time limit in stage 5, sources an engine refuses, and sealers loaded on first use

The decision stands. Building S3b ([spec 004](../../specs/004-diagram-plugins/spec.md),
research R1 to R3) added four things to stages 5 and 6.

- **Stage 5 has a time limit.** `HostOptions.drawTimeoutMs`, 15,000 ms by default: a draw that
  has not settled by then shows the kind's fallback with the reason "took longer than N ms",
  and is not cached. A timer cannot stop an engine that runs on the page's own thread; for
  those, the size cap of each kind is the bound (see `render-cost.md` for what that bound is
  worth per engine).
- **A draw can say the source is invalid.** `draw` returns a `Poster` or an `InvalidSource`
  (`{ format: "invalid", reason, line? }`). An invalid source is an error box with its line, as
  a `parse` error is, and it is cached like a poster: the same text gives the same answer. A
  draw that throws still shows the fallback, and is not cached.
- **Stage 6 loads each sealer when a poster first needs it.** The SVG sanitizer and the
  trusted-HTML parser are dynamic imports keyed by the poster's format, so a page with no
  poster of that format never loads them. The public `seal` and `sanitizeSvg` stay
  synchronous; only the pipeline's own path loads lazily. A sealer that fails to load gives the
  fallback, never an unsealed picture.
- **A block of the other side stays ready.** A server host given a kind with `where:
  "browser"` (Mermaid) does not draw it and shows its fallback, as before, but the block keeps
  its `ready` state with no poster. Stage 7 then hands it to the browser's block component,
  which draws it after hydration. Before, the block became `fallback` on the server, and a
  Server Components page never drew it.

Recorded with spec 004 on 2026-12-10.

## Amendment, 2026-12-22: stage 4b, bound kinds, and what stage 8 is

The decision stands. Building S4 ([spec 005](../../specs/005-params-expressions/spec.md), research
R5, R6 and R9) added one step between stages 4 and 5, and made stage 8 real for parameters.

- **Stage 4b (bind) sees the whole document.** Stages 0 to 4 treat a block by itself, but a formula
  needs the parameters and data declared anywhere in the text. After every block is resolved, core
  calls the one plugin that has a `binder` (`DocumentBinder.bind`), once per tree, with all blocks in
  document order. The binder is pure and synchronous, so stage 4b runs wherever stages 0 to 4 do. A
  list with two binders is refused at setup.
- **Two ways to be bound.** A kind with `bound: true` (`params`, `metric`, `table`, a formula in a
  sentence) gets its content from the binder as hast and draws nothing. A drawn kind with
  `bind(body)` (`chart`) gets its body back with every formula replaced by its value, checks it again,
  and then goes through stages 5 and 6 like any other. So a drawn kind needs no knowledge of formulas,
  and the plugin that evaluates them needs none of engines.
- **Rule 7 covers it.** Stage 4b does not run while the text is incomplete: no formula is evaluated
  then, and one in a sentence shows as its text.
- **Rule 8 covers it.** A binder that throws makes each bound block an error box. A list with a kind
  that needs a binder and no binder shows that block's source.
- **The document's own data travels with the tree.** What the browser needs to evaluate again
  (parameters, data and formulas, as plain JSON) is on `root.data.playmdDocument`. The browser parses
  the formulas again and trusts none of it.
- **Stage 8 (islands) belongs to the plugin; stage 7 only places them.** An `InteractivePlugin` brings
  two client components: `Document`, around a document that has parameters, and `Block`, around each
  bound block, with the server's content as its children. `@playmd/react` finds them on the plugin and
  imports none. The server's HTML is the state at the defaults, so a page is complete before scripts
  run and hydrates without a difference.
- **A redraw goes back through stages 5 and 6.** The island asks the page's host for the new picture,
  under the same cache key as stage 5 would use, and gets a sealed tree. There is no path from an
  engine to the page that skips the sealer. One draw runs at a time and a newer value replaces the one
  that waits.

Recorded with spec 005 on 2026-12-22.
