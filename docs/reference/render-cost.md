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
the cheap case, and a crafted option set may be slower per byte [unverified]. The browser
suite's pathological block (100,015 B, one byte over the cap) showed the fallback in 164 to
232 ms [verified].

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
still block a page or a server render past the host's limit [unverified]. Running these
engines in a worker, as D2 already does, is the fix; it is recorded in
[tech-debt](../tech-debt.md).

## Versions

Node 24.23.0 on Windows, jsdom 31.0.1, React 19.3.1, remark-gfm 4.0.1, Chrome 158 for the
browser suite; the engines and the rest as in
[bundle-baseline](bundle-baseline.md).

## Reproduce

```bash
pnpm build
pnpm --filter @playmd/react measure:render
pnpm --filter @playmd/react measure:posters
PLAYMD_MEASURE_MERMAID=only node packages/react/test-browser/run.mjs
```

Times vary with the machine and its load; compare runs on one machine.
