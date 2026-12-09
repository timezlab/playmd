# Quickstart: validate S1

Run from the repo root. Each step says what proves it.

## Prerequisites

- Node 22.22 or later (`node --version`), pnpm 12.23.0 (`pnpm --version`).
- `pnpm install --frozen-lockfile` succeeds and reports that the lockfile passes the
  supply-chain policies.

## 1. The gates still hold

```bash
pnpm verify
```

Expected: lint, typecheck and every test pass. The gate tests include a probe that imports
`next` in `packages/react/src` and expects Biome to fail (FR-011), next to the existing
`core` probes.

## 2. The parity suite

```bash
pnpm vitest run packages/react/test/react-markdown-parity.test.tsx
```

Expected: 87 cases run; every one passes, or is marked changed or skipped with a reason.
Then check that each changed or skipped case appears on
`docs/reference/react-markdown-parity.md`, and that the page lists no difference without
a case (SC-001, SC-002).

## 3. The core runs with no DOM and no React

```bash
pnpm vitest run packages/core
```

Expected: the core tests pass in vitest's default Node environment. One of them shows that
`a\r\nb` and `a\rb` give the same tree as `a\nb` (FR-002).

## 4. Remote images

In a scratch file or a test, render `![a](https://b.com/c.png)`:

- with no props: the `img` has no `src`;
- with `urlTransform={remoteImagesUrlTransform}`: `src="https://b.com/c.png"`;
- `![a](/c.png)` keeps its `src` either way.

## 5. The size baseline

```bash
pnpm --filter @playmd/react measure:bundle
```

Expected: prints the minified and gzipped size of core + react with React external. The
numbers match `docs/reference/bundle-baseline.md` within 1% on the same versions (SC-006).

## 6. Builds

```bash
pnpm build
```

Expected: both packages emit `dist/` with `.js` and `.d.ts`, and `dist/markdown-hooks.js`
begins with `"use client"`.
