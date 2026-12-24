# Roadmap

**Status:** in progress. **Last updated:** 2026-12-22. S0 is answered in part; S1 is built and waits for CI on a push; S2 is built
([spec 002](../../specs/002-streaming/spec.md)); S3a is built ([spec 003](../../specs/003-visual-plugins/spec.md)); S3b is built
([spec 004](../../specs/004-diagram-plugins/spec.md)); S4 is built
([spec 005](../../specs/005-params-expressions/spec.md)), S5 is next.

Eleven slices. A slice is done when its "Done when" lines are observable, not
when the code is written. Slices run in order except where the dependency
column says otherwise.

| Slice | Goal | Needs |
|---|---|---|
| S0 | Spike: answer ten questions before building | none |
| S1 | Repo gates, `core`, `react`, react-markdown parity | S0 |
| S2 | Streaming | S1 |
| S3 | Visual plugins, server posters, a fixture for every block: S3a (contract, hosts, sealing, static plugins), then S3b (diagrams, `@playmd/next`, `apps/docs`) | S2 |
| S4 | Parameters, expressions, bindings, compare | S3 |
| S5 | Sandbox, widgets, Pyodide, run policy, consent UI | S4 |
| S6 | Exec service, kernel client, isolation providers | S5 |
| S7 | Editor, notebook, step player | S6 for real kernels; the player UI can start on Pyodide |
| S8 | Directive registry and the MDX bridge | S3 |
| S9 | Chat integration and an MCP App | S2, S5 |
| S10 | Publish, docs site, migration guides, adapters | all |

Migrating a consumer such as the learning app is a separate task after S3. It
is not part of any slice's "Done when"
([ADR 0006](../decisions/0006-neutral-shared-library-consumers-adapt.md)).

## S0: spike

**Status (2026-12-08):** seven of ten answered, two in part, one not started;
see [spike-s0](../reference/spike-s0.md).

No product code. Each question gets an answer with an evidence label, written
to `docs/reference/spike-s0.md`, and the ADRs are amended where an answer
changes them.

1. Does a sandboxed iframe (`allow-scripts`, no `allow-same-origin`) with the
   intended CSP work in Electron, including Pyodide and `new Function` inside
   it?
2. Does an iframe given `srcdoc` inherit the parent's CSP, or can it have its
   own?
3. Does an iframe work on a page of the 3D open book in the learning app?
4. Does D2 run in a browser worker?
5. What do MCP Apps require of a host and a widget? Which Jupyter client do we
   use: Thebe, `@jupyterlab/services`, or a thin client of our own?
6. `remend` 1.5.1 is Apache-2.0 [verified]. Is its API enough as a dependency,
   and does it leave `:::` containers alone?
7. Which isolation provider for S6? Run a C hello-world and a Python cell
   through a local `bwrap` runner, E2B and Vercel Sandbox, and compare. Read
   learning's `src/app/main/agents/jail/jail.ts` first.
8. Do Shiki, D2, Graphviz, ECharts and KaTeX render in a Next.js Server
   Component?
9. License, OSV advisories and release age of every package that S1 to S4 will
   install, including `remark-highlight-mark` for `==` and
   `micromark-extension-directive` as the base of the parser in question 10.
10. Can one micromark extension, started from `micromark-extension-directive`
    4.0.0 (MIT), parse fenced divs and bracketed spans, and does it work with
    `remend` and the block splitter, including nested divs and a div that is
    never closed? ([ADR 0007](../decisions/0007-pandoc-attribute-syntax-for-containers-spans-highlight.md))

**Done when:** all ten are answered, and no open question in
[playmd](playmd.md) depends on an unanswered spike question.

## S1: repo gates, `core`, `react`

**Status (2026-12-08):** the gates are done, and `pnpm verify` is green locally
and in CI: Biome, `tsc` 7, vitest, and a test that proves rule 1 (no React, no
DOM, no `node:` import in `packages/core/src`). CI is
`.github/workflows/verify.yml` on `timezlab/playmd`; a pull request that imports
React in `core` made it fail at the lint step, and a push to `main` made it pass
[verified].

**Status (2026-12-09):** `core` (stages 0 and 3, the filter, `Plugin` and
`BlockKind` types) and `react` (`Markdown`, `MarkdownAsync`, `MarkdownHooks`)
are built from [spec 001](../../specs/001-core-react-parity/spec.md).
react-markdown's suite is ported: 87 cases, 86 pass unchanged and 1 is a listed
difference ([react-markdown-parity](../reference/react-markdown-parity.md)).
`pnpm verify` is green on Windows [verified]; CI runs after the next push. The
size baseline is in [bundle-baseline](../reference/bundle-baseline.md). Not
done: a branch rule that blocks merging when CI is red (the owner's action on
GitHub). The lockfile of the gates (96 entries)
has no OSV advisory and no package that needs a build script [verified];
`osv-scanner` is not installed, so the check queried the OSV API.

Gates first: formatter, linter (`noRestrictedImports` per directory),
type-checker, test runner, `pnpm verify`. Then `core` (pipeline, `Plugin`,
`BlockKind`) and `react` (`<Markdown>` with react-markdown's props).

**Done when:**

- `pnpm verify` is green in CI and locally, and `AGENTS.md` lists the real
  commands.
- react-markdown's MIT test suite is ported (`test.jsx` at commit `f9ca66e`
  has 87 cases [verified]; the 91 lines containing `test(` counted the four group
  lines too) and passes, with every intentional difference listed in
  `docs/reference/`.
- `core` builds with `lib: ["es2024"]` and a lint rule that fails on a `react`
  or DOM import.

## S2: streaming

`remend` for the open block, a block splitter on `marked`'s lexer that knows
fenced divs, the micromark extension for fenced divs and bracketed spans
([ADR 0007](../decisions/0007-pandoc-attribute-syntax-for-containers-spans-highlight.md)),
per-block memo, the `isIncomplete` signal.

**Done when:**

- A test splits a document containing a fence, a `:::` container and a table
  at every character; no partial output throws.
- A render-counter test shows that appending text re-renders only the last
  block.
- Nothing calls `execute` or draws an engine while `isStreaming` is true.
- Plain markdown that contains `:::` lines, `[x]{.y}` and `==x==` renders
  unchanged when no plugin switches the extension on.
- A fuzz test compares the splitter with the parser on random documents and
  finds the same top-level divs (the S0 prototype: 6,000 documents, no
  difference outside raw HTML blocks). A div deeper than 8 levels is flagged
  `tooDeep` and not parsed. Line endings are normalized before the split.

**Built (2026-12-09).** Each line above has its test: every prefix of
`fence-container-table.md` in `packages/core/test/split-blocks.test.ts` and
`packages/react/test/streaming.test.tsx`; the render counter and the draw/execute guard in
`streaming.test.tsx`; plain syntax in `packages/core/test/syntax.test.ts`; the 6,000-document
fuzz test in `packages/core/test/split-fuzz.test.ts`, which compares the start and end of every
top-level div and skips documents with a raw HTML line. The incomplete signal is
`useIsIncomplete()`. Render cost: [render-cost](../reference/render-cost.md); size:
[bundle-baseline](../reference/bundle-baseline.md).

## S3: visual plugins, posters, a fixture for every block

Build the D2, Mermaid, Graphviz, ECharts, KaTeX, columns and ink plugins from
the spec in [block-format](../reference/block-format.md), starting from the
code in the learning app where that helps. Posters are drawn through
`RenderHost`; `@playmd/next` wires the server host into Server Components
([ADR 0006](../decisions/0006-neutral-shared-library-consumers-adapt.md)).
Migrating learning to these packages is a separate task, not part of this
slice.

S3 is built in two parts (clarified on 2026-12-09, spec 003 FR-026). Each "Done
when" line of S3 belongs to one of them.

### S3a: the plugin contract, stages 4 to 7, the static plugins

The plugin contract, ADR 0008's stages 4 to 7, both hosts, `sanitizeSvg` and its
hostile suite, and the math, code, columns and ink plugins
([spec 003](../../specs/003-visual-plugins/spec.md)).

**Done when:**

- The same fixture document renders to the same blocks through a server host
  and through a browser host. The fixtures are written in this repo.
- The bundle test for goal 2 in [playmd](playmd.md) passes.
- `sanitizeSvg` passes the hostile suite of [ADR 0009](../decisions/0009-inline-svg-after-a-sanitizer-that-also-scopes-it.md)
  in a headless browser, and the corpus of every engine with an approved list of
  what is dropped. Both start from the files in
  `packages/core/test/fixtures/sanitize-svg/`; Mermaid has no corpus yet. Stage 7 accepts only sealed trees, checked by a type test.

**Built (2026-12-10).** Each line above has its test: both hosts give equal trees in
`packages/core/test/hosts.test.ts` (test kinds) and `packages/react/test/same-tree.test.ts`
(math and code, two themes); the bundle test in `packages/react/test/bundle.test.ts`;
`sanitizeSvg` against ADR 0009's hostile suite in headless Chrome (`pnpm test:browser`) and
against the 20-file corpus with its approved dropped list in
`packages/core/test/sanitize-svg.test.ts`; the type test in
`packages/react/test/emit-sealed.test-d.ts`. Cost: [render-cost](../reference/render-cost.md);
size: [bundle-baseline](../reference/bundle-baseline.md), where every page now carries the
SVG sanitizer although no S3a plugin draws SVG.

### S3b: the diagram plugins, `@playmd/next`, `apps/docs`

The D2, Mermaid, Graphviz and ECharts plugins, `@playmd/next` and `apps/docs`.

**Done when:**

- `apps/docs` renders one document with every visual block, and the HTML
  that arrives before hydration already contains the posters.
- On a server host, a kind with `where: "browser"` (Mermaid) returns its
  fallback and the HTML already shows its source. S3a proves the mechanism with
  a test kind (`packages/core/test/hosts.test.ts`); S3b shows it with Mermaid.

**Built (2026-12-11).** `pnpm test:docs` builds `apps/docs` with `next build`, serves it, and
reads the HTML before any script runs: typeset math, coloured code, the columns, the ink marks
and one sealed `svg` each for D2, Graphviz and ECharts are in it, and Mermaid's source is in
its box. In Chromium the Mermaid picture then replaces the box, with no hydration message, and
the page's client chunks hold no code of the three server engines. The Mermaid line also has
`packages/plugin-mermaid/test/mermaid.test.ts`. Each engine has a corpus with an approved list
of what the sealer drops and a hostile fixture (`pnpm test:browser`); the bundle test now
checks one entry per diagram plugin. The sealers load on first use, which closed the S3a debt of
every page carrying the SVG sanitizer. Graphviz, Mermaid and ECharts run on the page's thread,
bounded by caps in their `parse` (see [render-cost](../reference/render-cost.md#s3b-diagrams)
and [tech-debt](../tech-debt.md)).

## S4: parameters and expressions

`params`, `data`, `metric`, `table`, `chart` bindings, the expression
interpreter, bind modes (`live`, `commit`), `compare`, a "latest wins" cache
for slow redraws, state in memory and the URL hash.

**Done when:**

- The kinetic-energy example in the [README](../../README.md) works: dragging
  `speed` updates the metric, shows the baseline as a ghost with the
  difference, and a reload from the URL hash restores the values.
- The adversarial suite passes: no access to `constructor`, `__proto__` or
  globals; a loop-shaped expression stops at the step budget; an oversized
  array stops at the array cap.
- First task of the slice, before writing the interpreter: a one-page
  comparison with an existing expression language ([ADR 0003](../decisions/0003-params-and-expressions-not-code.md)).

**Built (2026-12-22).** Each line above has its test.

- The README's example: `packages/plugin-params/test/react/kinetic-energy.test.tsx` reads 375 kJ, the
  ghost 166.7 and +208.3 at 90 km/h; `pnpm test:docs` does the same with the arrow keys on a
  production Next.js build, reloads from the address, and finds the values restored with no hydration
  message. With scripts off, the page already holds every control, value, table and curve at the
  defaults.
- The adversarial suite: `packages/plugin-params/test/adversarial.test.ts` with
  `test/fixtures/adversarial.json`; the hostile chart redraws and the worst documents the limits allow
  are in `pnpm test:browser`.
- The comparison found no language that fits, so the interpreter is our own (ADR 0003's amendment of
  2026-12-22).

Limits and times: [render-cost](../reference/render-cost.md#s4-parameters-and-formulas); size:
[bundle-baseline](../reference/bundle-baseline.md). The syntax as built:
[block-format](../reference/block-format.md#parameters).

## S5: sandbox, widgets, Pyodide, policy

`@playmd/sandbox`, `plugin-widget`, Pyodide in a sandbox, `decideRun`, the
one-time consent UI for agent-written documents.

**Done when:**

- Adversarial widgets (a `fetch`, a read of `parent.document`, navigating
  `top`, a `while(true)`) all fail or are killed by the watchdog.
- A table-driven test covers every cell of the policy matrix in
  [ADR 0004](../decisions/0004-sandboxed-code-and-host-trust-policy.md).
- A `python {run=auto}` cell in an author document runs on open and draws its
  output; the same cell in an anonymous document waits for a click.

## S6: exec service, kernel client, providers

`services/exec`, the `gateway` and `runner` backends, one provider adapter
(chosen in S0), signed tokens, limits.

> **Warning:** do not expose `services/exec` to the internet until the
> adversarial suite below passes and a `security-audit` review is recorded.
> Until then it listens on localhost only.

**Done when:**

- A C program and a Python cell run through the service on the chosen
  provider and return `stream`, `display_data` and `error` messages.
- The suite passes: fork bomb, memory exhaustion, output flood, outbound
  network attempt, reading another session's files, running past the time cap.
- The review is written down and its findings are closed or listed in
  [tech-debt](../tech-debt.md).

## S7: editor, notebook, step player

CodeMirror 6 loaded lazily, `::: {.notebook}` sessions, `.ipynb` import later, the
frame protocol and player.

**Done when:**

- A bubble sort in C prints frames, and the player shows the array with a
  scrubber, play and speed, highlighting the source line of each frame.
- A `::: {.notebook kernel=python3}` session keeps state between cells.
- CodeMirror is absent from the initial bundle (the bundle test fails if it
  appears).

## S8: directive registry and the MDX bridge

`plugin-directives` with a registry of components, each with a zod schema for
its props. A fenced div or span whose first class names a registered component
renders it ([ADR 0007](../decisions/0007-pandoc-attribute-syntax-for-containers-spans-highlight.md));
remark-directive's `::name` and `:name[]` forms are added only if this slice
needs them. Blocks also exported as React components for MDX users.

**Done when:**

- A directive with invalid props renders an error box naming the prop, and
  does not crash the page.
- One MDX file in `apps/docs` uses a playmd block as a React component.

## S9: chat and an MCP App

A streaming chat demo in `apps/docs`, the prompt form of the block spec for
agents, and a wrapper that serves a playmd document as an MCP App (spec read
in S0).

**Done when:**

- The chat demo streams a document with a slider and a Python cell; the slider
  works as soon as its fence closes, and the cell does not run until the
  stream is done and the policy allows it.
- The MCP App renders the same document in a host that supports MCP Apps.

## S10: publish

**Done when:**

- Packages are published under `@playmd`, and the license and repo visibility
  are decided and recorded in an ADR.
- The docs site is live, with migration guides from react-markdown and
  Streamdown.
- The adapters `fromStreamdown` and `fromMarkdownUi` exist and are tested.
