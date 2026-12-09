# Quickstart: validate S2

Run from the repo root. Each step says what proves it.

## Prerequisites

- Node 22.22 or later, pnpm 12.23.0.
- `pnpm install --frozen-lockfile` succeeds and reports that the lockfile passes the
  supply-chain policies.

## 1. Everything still passes

```bash
pnpm verify
```

Expected: lint, typecheck and every test pass, including the 87 parity cases (SC-004) and the
core gate probes (`marked`, `remend` and the copied extensions build under `lib: ["es2024"]`).

## 2. Every prefix (roadmap S2, line 1)

```bash
pnpm vitest run packages/core/test/split-blocks.test.ts packages/react/test/streaming.test.tsx
```

Expected: for each character of the fixture with a fence, a `:::` container and a table, the
blocks join to the prefix, and rendering with `isStreaming` throws nothing (SC-001). A list
never renders as a heading on any prefix.

## 3. Only the last block renders (roadmap S2, line 2)

Same test file, render-counting cases. Expected: 1 block rendered per appended character,
at most 2 when a block starts (SC-002); a parent re-rendering `Markdown` or `MarkdownHooks` 10
times with equal inline props parses once (SC-009).

## 4. Nothing draws or runs while streaming (roadmap S2, line 3)

Same test file, draw-and-execute case. Expected: `draw` and `execute` counts stay 0 while
`isStreaming` is true, then 1 per complete block (SC-003).

## 5. Plain markdown unchanged, syntax on request (roadmap S2, line 4)

```bash
pnpm vitest run packages/core/test/syntax.test.ts
```

Expected: with no plugin, `:::` lines, `[x]{.y}` and `==x==` give S1's output; with a
`syntax` plugin, containers nest, `> ::: x` and indented `:::` stay text, spans keep only
palette classes, `==x==` is a `mark`.

## 6. Splitter and parser agree (roadmap S2, line 5)

```bash
pnpm vitest run packages/core/test/split-fuzz.test.ts
```

Expected: 6,000 seeded documents; same top-level containers in every document without a raw
HTML block line; the skipped count is printed; a container deeper than 8 levels is `tooDeep`;
`\r\n` input splits into blocks that join to the normalized text (SC-005).

## 7. Cost and size

```bash
pnpm --filter @playmd/react measure:render
pnpm --filter @playmd/react measure:bundle
```

Expected: the 20 KB fixture's median per update is under 5 ms (SC-007); the long-block cases
and the bundle growth are printed and match what `docs/reference/` records (SC-008).
