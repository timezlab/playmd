# Tech debt

One flat log. Add an entry when you leave a known gap on purpose; delete it
when the gap closes. Newest first.

Fields: **Where** (file or area) · **Symptom** · **Why deferred** ·
**Trigger to fix** (an observable event, not "later") · **Created**.

## Graphviz, Mermaid and ECharts block the thread they draw on

- **Where:** `packages/plugin-graphviz`, `packages/plugin-mermaid`, `packages/plugin-echarts`;
  `HostOptions.drawTimeoutMs` in `packages/core/src/host/create-host.ts`.
- **Symptom:** these engines run on the page's own thread (Graphviz as wasm), so the host's
  15 s limit cannot stop a slow draw. Only caps in each plugin's `parse` bound them: Graphviz
  150 edges, five layouts and no attribute that sets its work limits; Mermaid 100 edges or
  relations and five diagram types; a size cap on all three. The caps hold for the inputs
  measured in [render-cost](reference/render-cost.md#s3b-diagrams), not for every input under
  them: a source crafted to be slow may still block a page or a server render.
- **Why deferred:** a worker per engine (as D2 has) changes how each plugin loads and how the
  browser build bundles it; the user chose structural caps for S3b on 2026-12-11.
- **Trigger to fix:** a source under the caps that takes more than the host's limit, or the
  slice that runs untrusted documents on a shared server.
- **Created:** 2026-12-11.

## Mermaid's sequence arrowheads lose their colour in the dark theme

- **Where:** `packages/plugin-mermaid`; the sealer's CSS rules in `packages/core/src/seal/`.
- **Symptom:** in a sequence diagram the arrowheads take their fill only from Mermaid's CSS
  rule `[id$="-arrowhead"] path`, which the sealer drops (attribute selectors are refused), so
  they keep the default black, hard to see on the dark theme. The crosshead marker also has a
  hard-coded `#000000` stroke.
- **Why deferred:** cosmetic; the picture still reads in the light theme, and allowing
  attribute selectors in the sealer needs its own review (ADR 0009).
- **Trigger to fix:** a consumer ships the dark theme with sequence diagrams, or the sealer
  gains a reviewed way to keep such rules.
- **Created:** 2026-12-11.

## ECharts gives different boxes on the server and in a browser

- **Where:** `packages/plugin-echarts`; `packages/react/test-browser/diagrams.spec.mjs`
  (`comparedAs`).
- **Symptom:** ECharts sizes text from measured widths. Node estimates them, a browser measures
  the real font, so boxes around titles and legends differ by a few pixels (178.7 against
  188.1 for one title box). The same block is not the same SVG on both sides, against spec 004
  SC-006; the browser suite compares ECharts with numbers set aside.
- **Why deferred:** the user accepted the difference as an exception to SC-006 on 2026-12-11;
  matching would need the same font metrics on both sides.
- **Trigger to fix:** a page hydrates a server-drawn ECharts picture in place of a browser one
  and the shift shows, or ECharts gains a way to set text metrics.
- **Created:** 2026-12-11.

## The licence of D2's embedded fonts is not checked

- **Where:** `packages/plugin-d2`; every D2 picture carries its fonts as `@font-face` rules
  with `data:font/woff2` URLs (see `packages/plugin-d2/test/fixtures/README.md`).
- **Symptom:** each D2 picture redistributes those fonts in the page. Their licence is
  [unverified].
- **Why deferred:** D2 itself is MPL-2.0 and ships the fonts in its package; checking each
  font's licence needs the font files' own metadata.
- **Trigger to fix:** before the first npm release of `@playmd/plugin-d2`.
- **Created:** 2026-12-11.

## Harness copied from an unmerged vibe branch

- **Where:** `.claude/`, `hooks/`, `.claude/vibe-source.txt`.
- **Symptom:** the recorded source, timezlab/vibe `5d10c7e`, is on the branch
  `feat/communication-harness`, not on `main`. If that branch is rebased or
  squashed, the SHA no longer exists and the record points at nothing.
- **Why deferred:** that branch carries the communication rules the project
  wants now.
- **Trigger to fix:** vibe merges the branch into `main`. Then re-copy from
  `main`, and rewrite `vibe-source.txt` with the new SHA.
- **Created:** 2026-12-08.
