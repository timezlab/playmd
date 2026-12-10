# Render cost of a streamed answer

**Measured:** 2026-12-09, at the end of S2 (spec 002, SC-007); drawing and sealing on 2026-12-10, at the end of S3a (below). A record, not a budget, except
for the 20 KB chat document, where SC-007 sets one: under 5 ms per update.

## What is measured

`packages/react/scripts/measure-render.mjs` renders `<Markdown>` into a jsdom root with
`remark-gfm`, from the built `dist/` of both packages, with production React. It renders the
text less its last 320 characters, then appends 8 characters per update, 40 times, and prints
the median time of one update (`flushSync` of the render, parse and DOM commit included). Each
document is measured twice:

- **isStreaming**: the S2 path. The text is split into blocks, only the block that changed
  re-renders, the last block is repaired.
- **whole text**: the S1 path, `isStreaming` absent. The whole document is parsed on each
  update.

## Result

Two runs; the medians of both are shown.

| Document | Size | isStreaming | Whole text |
|---|---|---|---|
| `chat-20kb.md`: paragraphs, lists, code, tables | 20,606 B | 3.01 / 2.80 ms | 59.50 / 57.45 ms |
| One list of 800 items, still open | 22,290 B | 47.49 / 52.17 ms | 51.29 / 46.20 ms |
| One paragraph of 25 KB, still open | 25,000 B | 12.37 / 12.72 ms | 12.71 / 12.21 ms |
| One open code fence of 54 KB | 54,010 B | 12.93 / 13.01 ms | 10.73 / 9.60 ms |

SC-007 holds: the 20 KB document costs about 3 ms per update, against about 58 ms for parsing
it whole [verified].

When the text is one long block that is still open, splitting saves nothing: that block is
parsed whole on every update either way, and the streaming path adds the split and the repair,
about 3 ms for the 54 KB fence. No limit is set for these cases (spec 002, SC-007).

## Where the 3 ms goes

Measured on the same 20 KB text in Node, outside React, as the median of 200 calls after 300
warm-up calls, in two runs: `splitBlocks` 1.05 / 1.26 ms (most of it `marked`'s lexer over the
whole text), `repairBlock` on the last block 0.01 / 0.02 ms, the last block's parse 0.13 /
0.17 ms [verified]. The rest, about 1.5 ms, is React comparing the 277 block memos and
committing the changed block. The split runs over the whole text on each update; reusing the
finished prefix, as Streamdown does, is the next step if a longer document needs it.

With the development build of React the same update costs about 15 ms: the development
runtime checks every element. Measure with production React.


## S3a: drawing and sealing

**Measured:** 2026-12-10, at the end of S3a (spec 003, T054), with
`packages/react/scripts/measure-posters.mjs` (`pnpm --filter @playmd/react measure:posters`)
from the built `dist/` of core and the plugins. Each time is the median of 5 runs after one
warm-up run, and each run's source differs at its end, so no memo or cache serves it. Two runs
of the script; both medians are shown.

### One block through a server host (parse, draw and seal)

The math block repeats `x_{1} + \frac{a}{b} + ` and the code block a line of Python, in whole
copies up to the size, with the size caps lifted.

| Size | KaTeX (`$$` block) | Shiki (`python` fence) |
|---|---|---|
| 1 KB | 25.4 / 21.1 ms | 3.1 / 4.0 ms |
| 5 KB | 73.7 / 88.9 ms | 10.7 / 9.7 ms |
| 20 KB | 327.5 / 346.1 ms | 28.3 / 25.4 ms |
| 100 KB | 1,971.2 / 2,114.9 ms | 120.0 / 101.4 ms |

The caps of research R11 stay as they were: 20,000 characters for a formula and 100,000 for a
code block. At the caps one block costs about 340 ms (KaTeX) and about 110 ms (Shiki) on this
machine [verified]. KaTeX's time grows a little faster than the size. A consumer that wants
a smaller cap sets it in one option
(`mathPlugin({ maxSourceLength })`). A block over its cap is never handed to the engine: it
shows its source.

### `sanitizeSvg` on the corpus

All 20 files of `packages/core/test/fixtures/sanitize-svg/corpus/` (D2, ECharts, Graphviz).
The slowest is `d2-basic.svg` (4,821 B) at 2.35 / 2.18 ms; the largest, `d2-dark-sketch.svg`
(18,763 B), takes 2.73 / 1.49 ms; every other file is under 2 ms [verified]. ADR 0008's
target of under 16 ms per file holds with room to spare.

### The S2 path with no plugin

S3a must not make a page with no plugin slower than S2 by more than 10%. The S2 code (commit
`0cdaa91`, built in a temporary worktree) and the S3a code were measured in turn on the same
machine, five times each, on `chat-20kb.md` with `isStreaming`:

| Code | Five runs (ms) | Median |
|---|---|---|
| S2 | 4.71, 4.24, 3.57, 4.11, 2.87 | 4.11 ms |
| S3a | 4.11, 3.53, 3.88, 3.91, 2.85 | 3.88 ms |

No slowdown shows above the noise between runs [verified]. The machine was busier than for
the S2 measurement above, so these times are higher than that table's; compare within one
table only. The worktree checked the fixture out with CRLF line endings (21,656 B against
20,606 B); stage 0 normalizes both to the same text.

## Versions

Node 24.23.0 on Windows, jsdom 31.0.1, React 19.3.1, remark-gfm 4.0.1; the rest as in
[bundle-baseline](bundle-baseline.md).

## Reproduce

```bash
pnpm build
pnpm --filter @playmd/react measure:render
pnpm --filter @playmd/react measure:posters
```

Times vary with the machine and its load; compare runs on one machine.
