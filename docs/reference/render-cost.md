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

## S3b: diagrams

Measured 2026-12-11 with `measure:posters` (Node, server host, the caps lifted, median of 5
after a warm-up) and the browser suite's Mermaid timing mode (headless Chrome 158, median of
3 after a warm-up). The machine was quiet (CPU load 9% before the runs). Each Node row gives
two runs, one after the other; the first was the noisier [verified].

### Graphviz, by layout and edge count

The graph is the densest case the edge cap must hold: two edges per node, each to a node far
behind it, so most edges cross (`n{i} -> n{(i·13) mod 97}`, `n{i} -> n{(i·29) mod 89}`).

| Layout | 50 | 100 | 150 | 200 | 300 edges |
|---|---|---|---|---|---|
| dot | 23 / 22 ms | 38 / 41 ms | 133 / 144 ms | 823 / 527 ms | 1,927 / 1,452 ms |
| neato | 17 / 21 ms | 47 / 51 ms | 120 / 88 ms | 112 / 74 ms | 269 / 225 ms |
| twopi | 14 / 14 ms | 19 / 17 ms | 34 / 27 ms | 43 / 47 ms | 39 / 47 ms |
| osage | 13 / 9 ms | 24 / 13 ms | 31 / 19 ms | 36 / 28 ms | 52 / 65 ms |
| patchwork | 9 / 11 ms | 19 / 15 ms | 14 / 16 ms | 17 / 13 ms | 25 / 28 ms |
| circo (refused) | 13 / 36 ms | 316 / 273 ms | 1,963 / 1,465 ms | 4,961 / 3,530 ms | not run |
| fdp (refused) | 24 / 25 ms | 388 / 310 ms | 1,253 / 978 ms | 1,714 / 1,311 ms | 4,514 / 2,878 ms |

What the plugin's `parse` refuses, before Graphviz sees the text:

- more than **150 edges**, counted from the text, with `a -> {b c}` counted as two and a
  set on both sides as their product;
- a **layout** other than dot, neato, twopi, osage or patchwork: circo and fdp grow too fast
  (the rows above), and sfdp is untested;
- the attributes that set how long Graphviz may work: `nslimit`, `nslimit1`, `mclimit`,
  `searchsize`, `remincross`, `maxiter`, `epsilon`. With `maxiter=1e7 epsilon=0`, neato
  ran 104 s on 30 nodes, and `nslimit=1e9` with its kin ran 8.5 s on 150 edges, in earlier
  runs on this machine [verified];
- more than **20,000 characters**.

Graphviz runs as wasm on the page's own thread, so the host's 15 s limit cannot stop it. In
the browser suite the largest block `parse` accepts (1,869 B, 150 dense edges, dot) drew in
226 to 398 ms [verified].

### D2

| Source | Run 1 | Run 2 |
|---|---|---|
| 1 KB | 129 ms | 71 ms |
| 5 KB | 303 ms | 173 ms |
| 10 KB | 629 ms | 290 ms |
| 20 KB | refused by D2 | refused by D2 |

At 20 KB D2's own dagre layout stops: "dagre layout object count 1118 exceeds safe limit of
1024", which gives the fallback. The plugin's cap is 20,000 characters. D2 runs in a worker,
so its own timer (`timeoutMs`) and the host's limit both stop it. In the browser suite the
pathological block (20,008 B) showed the fallback after 711 to 1,421 ms [verified].

### ECharts

| Source | Run 1 | Run 2 |
|---|---|---|
| 1 KB | 26 ms | 13 ms |
| 5 KB | 17 ms | 15 ms |
| 20 KB | 30 ms | 34 ms |
| 100 KB | 119 ms | 123 ms |
| 200 KB | 299 ms | 205 ms |

The cap is 100,000 characters. ECharts runs on the page's own thread; the line series above is
the cheap case. Crafted options were far slower, up to never ending, so since S4 a chart also has a
budget: [what one chart may cost](#what-one-chart-may-cost). In the browser suite the largest scatter series
`parse` accepts (95,596 B) shows its source after 214 to 252 ms, because its picture is longer than core
seals [verified]. The 164 to 232 ms this page gave for S3b measured no drawing: that block had no axes,
so ECharts stopped at once.

### Mermaid, in the browser

Mermaid draws only in a browser. One edge per line, median of 3:

| Type | 25 | 50 | 100 | 150 | 200 | 300 edges |
|---|---|---|---|---|---|---|
| flowchart | 198 ms | 326 ms | 553 ms | refused by Mermaid | | |
| stateDiagram-v2 | 305 ms | 552 ms | 838 ms | 1,445 ms | 1,621 ms | 2,322 ms |
| classDiagram | 386 ms | 674 ms | 986 ms | 1,591 ms | 2,008 ms | over 3 s |

The plugin sets Mermaid's own `maxEdges` to **100**, which Mermaid checks only for
flowcharts. For class and state diagrams the plugin's `parse` counts relation lines (`--`
or `..`, comments excluded) and refuses more than 100. The cap is 20,000 characters, and only
flowchart, graph, sequenceDiagram, classDiagram and stateDiagram-v2 are accepted. In the
browser suite the largest state diagram `parse` accepts (1,400 B, 100 relations) drew in 1.3
to 2.2 s [verified]. An earlier, denser flowchart took 17 s at 5 KB before these caps
[verified].

### What remains

Graphviz, ECharts and Mermaid run on the page's own thread: the caps above bound the inputs
that were measured, not every input under them. A source crafted to be slow under the caps may
still block a page or a server render past the host's limit; for ECharts one did, until S4 [verified].
Running these
engines in a worker, as D2 already does, is the fix; it is recorded in
[tech-debt](../tech-debt.md).

## S4: parameters and formulas

Measured 2026-12-22 at the end of spec 005's third story. The rule that sets the limits of
`packages/plugin-params/src/limits.ts` (research R3): the worst document they allow opens in under
200 ms and answers one change in under 50 ms, as medians on this machine. One second is the hard
bound (SC-003), which the browser suite checks on every run.

### Evaluation alone

`pnpm --filter @playmd/plugin-params measure:limits` (Node, no page). Each document repeats one
formula until the document's 1,000,000 steps are spent; the formula reads the slider that
moves. Median of 5 after a warm-up [verified].

| Formula | Blocks that fit | Open | One change |
|---|---|---|---|
| sums of arrays | 12 | 19.8 ms | 18.9 ms |
| arithmetic on arrays | 11 | 20.5 ms | 21.4 ms |
| a comparison and `where` | 12 | 12.3 ms | 10.3 ms |
| `max` of two arrays | 12 | 18.7 ms | 20.8 ms |
| `round` to 3 digits | 12 | 24.0 ms | 23.7 ms |
| `round` to 10 digits | 12 | 23.7 ms | 23.3 ms |
| `pow`, `exp` and `log` | 11 | 25.5 ms | 24.9 ms |
| no array, shortest (`x`) | 4,975 | 2.0 ms | 2.3 ms |
| no array, longest (1,000 characters) | 834 | 29.7 ms | 30.1 ms |

Parsing the longest formula takes 103 µs, and the most deeply nested one 13 µs.

### With React and the page's layout

The browser suite (headless Chrome 159). One slider moves 5 times. "Shown" is what fits in the
budget; every block after it shows an error. Two runs, one after the other [verified].

| Document | Shown | Open | First change | Later changes, median |
|---|---|---|---|---|
| 5,000 values in sentences | 4,975 | 93 / 93 ms | 48 / 48 ms | 27 / 27 ms |
| 1,666 metrics that compare | 832 values | 131 / 150 ms | 35 / 39 ms | 21 / 23 ms |
| 2 tables of 4,000 cells that compare | 1 table | 48 / 60 ms | 75 / 69 ms | 43 / 47 ms |
| 3 tables of 4,000 cells | 2 tables | 85 / 85 ms | 61 / 60 ms | 38 / 37 ms |
| 16 `round` formulas over arrays | 16 | 47 / 49 ms | 47 / 50 ms | 21 / 22 ms |
| 5,000 long array formulas | 13 | 275 / 291 ms | 51 / 50 ms | 23 / 23 ms |

What the page shows costs more than computing it, so what is shown is paid from the same budget:

- **200 steps** for a value in a sentence and for each part of a metric (`SHOWN_STEPS`). Without
  it, 10,000 values took 80 ms per change and 20,000 took 205 ms.
- **110 steps** for a table cell (`CELL_STEPS`), and at most **4,000 cells** in one table
  (`MAX_TABLE_CELLS`). The starting values, 50 steps and 5,000 cells, let three tables that
  compare take 166 to 190 ms per change.
- **Twice as much** in a block with `compare=baseline`, which shows each changed value and its
  default.
- **10,000 steps** for a picture (`PICTURE_STEPS`), **50** for each value in its body (`ITEM_STEPS`), and
  **1** for each character of a text in a table or a picture (`CHARACTER_STEPS`). 96 charts of 5 points
  fit in a document.

The last row opens in more than 200 ms because the document itself is 480 KB: 4,987 of its formulas
are not evaluated, but each still becomes an error in the page. The size of a document has no
limit in playmd: 50,000 values in one paragraph of 400 KB opened in 1.3 s and took about 370 ms
per change, with all but 4,975 refused [verified]. A consumer that shows text from strangers should cap
its length.

### Quick moves

The fixture document of spec 005, its metric and its sentence beside a chart of 500 points that is drawn
again as the slider moves. 50 moves, one after the other, from the move until the new values are painted
[verified].

| Runs | Painted within 100 ms | Median | Slowest |
|---|---|---|---|
| 6 | 50 of 50 in each | 18 to 40 ms | 34 to 81 ms |

The target is 95% within 100 ms (SC-004); the browser suite checks it on every run.

### Redrawing a chart

From the move of the slider until the new picture is laid out: evaluating the option, drawing it with
its ghost series, sealing it and React's commit. Median of 5 redraws, two runs [verified].

| Points | `line` | `bar` | `scatter` |
|---|---|---|---|
| 100 | 13 / 14 ms | 13 / 13 ms | 13 / 12 ms |
| 1,000 | 64 / 62 ms | 47 / 45 ms | 54 / 48 ms |
| 3,000 | 159 / 164 ms | 115 / 111 ms | 138 / 132 ms |

At 5,000 points a line with its ghost is longer than the 2,000,000 characters core seals, so the
block shows its source. A redraw runs on the page's own thread. After each one the page rests as long
as the redraw took, at most 250 ms, so a slider keeps moving; a chart of thousands of points still reads
better with `bind=commit`.

As many charts as fit in one document, all on one slider. They draw one after the other, with a rest after
each, so the page answers in between. "Freeze" is the longest task of the page's thread, 0 when none took
50 ms [verified].

| Charts | Open: all shown, longest freeze | After a move: all shown, longest freeze |
|---|---|---|
| 96 bars of 5 points | 197 ms, 94 ms | 537 ms, 0 ms |
| 9 pies of 1,800 slices | 628 ms, 380 ms | 988 ms, 149 ms |

### What one chart may cost

The security review of S4 found options of a few characters that kept ECharts busy for minutes or for
ever, on the server and in the page, in the `echarts` fence since S3b [verified]:
`{"yAxis":{"splitNumber":10000000}}`, a repeated symbol, a `calendar.range` over thousands of years, a
regular expression in a dataset's filter, a `squareRatio` that is no number. The plugin now counts the work
of an option and refuses what cannot be counted
([the rules](block-format.md#what-one-chart-may-cost), `packages/plugin-echarts/src/cost-limits.ts` and the
files it imports).

`pnpm --filter @playmd/plugin-echarts measure:cost` finds, for each of 88 kinds of slow option, the
largest one the plugin accepts, and draws and seals it. The target is under a second; median of 3 after a
warm-up, Node, 640 by 400 pixels [verified]:

| Slowest accepted | Draw | Seal |
|---|---|---|
| 558 medians of a line of 9,000 points | 843 ms | refused, over 2,000,000 characters |
| 12,670 bars with patterns, shadows and four colour maps | 737 ms | refused, the same |
| 50 radars of 29 axes with every label | 683 ms | refused, the same |
| 6 axes of 2,900 ticks | 547 ms | refused, the same |
| 83 styles for each label of 2,900 ticks | 507 ms | 104 ms |
| 910 points kept apart on one axis | 484 ms | 25 ms |
| a force graph of 331 nodes | 429 ms | 7 ms |
| 3,928 bars with labels | 162 ms | 166 ms |
| every other case | at most 510 ms | at most 136 ms |

At 4,000 by 4,000 pixels, the largest picture the plugin can be set to, the slowest is the first row,
953 ms.

The rules came from two searches and two reviews, not from a proof [verified]:

1. **One name at a time.** Each of 608 option names, taken from ECharts' type definitions, was set in every
   object of 34 charts that cover its series types and components, to 19 values: large, tiny, negative, huge,
   a text, a list, an object, a boolean. Without the rules this found 28 hangs for the value 10,000,000
   alone; with them, none is left that JSON can write.
2. **An independent review** of those rules still found 18 ways past them. Some needed one key: a size
   written as text (`"1e300"`), `"percentPrecision": 20`, a text where a list belongs, `"data": null`, a key
   at the root that every component inherits. Others were two things each under its limit: styles × labels,
   gradients × bars, one wide row, points kept apart, the ticks one axis takes from another, long names
   without a formatter. Each has a rule and a test. Looking for more of the same kind found formatters with
   thousands of lines on the labels an axis, a gauge or a radar has by itself.
3. **The first search again**, now with 1,622 names in 29 of the charts, and as values the longest texts, lists
   and styles that the new rules accept. No draw hung. 143 of the 145 pairs of a chart and a value ran to the
   end; the other two, on line charts, were stopped after nine minutes. About 900 draws were slow at first, in workers whose memory was nearly
   full; drawn again alone, each took under 300 ms.

Random changes to charts prove nothing here: with the rules off, 20,000 of them found none of the known
hangs. So expect another gap. A worker with a time limit is what would need no list
([tech-debt](../tech-debt.md)).

## Versions

Node 24.23.0 on Windows, jsdom 31.0.1, React 19.3.1, remark-gfm 4.0.1, Chrome 158 for the
browser suite (159 for S4); the engines and the rest as in
[bundle-baseline](bundle-baseline.md).

## Reproduce

```bash
pnpm build
pnpm --filter @playmd/react measure:render
pnpm --filter @playmd/react measure:posters
PLAYMD_MEASURE_MERMAID=only node packages/react/test-browser/run.mjs
pnpm --filter @playmd/plugin-params measure:limits
pnpm --filter @playmd/plugin-echarts measure:cost
PLAYMD_SUITE=params node packages/react/test-browser/run.mjs
```

Times vary with the machine and its load; compare runs on one machine.
