# Render cost of a streamed answer

**Measured:** 2026-12-09, at the end of S2 (spec 002, SC-007). A record, not a budget, except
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

## Versions

Node 24.23.0 on Windows, jsdom 31.0.1, React 19.3.1, remark-gfm 4.0.1; the rest as in
[bundle-baseline](bundle-baseline.md).

## Reproduce

```bash
pnpm build
pnpm --filter @playmd/react measure:render
```

Times vary with the machine and its load; compare runs on one machine.
