# Quickstart: validating S4

How to check that the slice works, end to end. Shapes are in
[data-model.md](data-model.md), signatures in [contracts/public-api.md](contracts/public-api.md), the
language in [contracts/expression-language.md](contracts/expression-language.md).

## Prerequisites

- Node 22.22 or later, and pnpm 12.23.0 (`packageManager`).
- Chrome or Edge, for `pnpm test:browser` and `pnpm test:docs` (or `PLAYMD_BROWSER`).

## Run everything

```sh
pnpm verify          # lint, typecheck, vitest, test:browser, test:docs
pnpm build
pnpm --filter @playmd/react measure:bundle
pnpm --filter @playmd/plugin-params measure:limits
pnpm --filter @playmd/plugin-echarts measure:cost
```

## Scenarios

| # | What | Command or test | Expected |
|---|---|---|---|
| 1 | Comparison first (FR-001, SC-011) | [research.md](research.md) R1; `git log` | The commit that adds it is older than `packages/plugin-params/src/expression/`. |
| 2 | The language (FR-007 to FR-010, FR-012) | `packages/plugin-params/test/expression.test.ts` | Every row of the language contract: grammar, operators, functions, limits, reasons. |
| 3 | Values are right (SC-008) | `packages/plugin-params/test/values.test.ts` | Every metric, cell and chart point of the fixture equals `params-values.json`. |
| 4 | Number format (FR-013, FR-017) | `packages/plugin-params/test/format-number.test.ts` | The contract's five rules, with the process in another locale too. |
| 5 | Prose syntax (FR-014) | `packages/plugin-params/test/binding-syntax.test.ts` | `{{ a*b*c }}` is one formula; `\{{` is literal; code, math, addresses and alt text are untouched; without `params` the text is as written. |
| 6 | The README example (US1, SC-001) | `packages/plugin-params/test/react/kinetic-energy.test.tsx` | 166.7 at the start; at 90: 375, ghost 166.7, +208.3. Back at 60: no ghost. |
| 7 | Only the sentence re-renders (US1 scenario 3, FR-021) | `packages/plugin-params/test/react/islands.test.tsx` | A render counter: the block that reads the value, and no other. |
| 8 | Two documents (FR-005) | same file | Each `speed` moves its own document. |
| 9 | Hostile formulas (US2, SC-002) | `packages/plugin-params/test/adversarial.test.ts` | Every case of `adversarial.json` gives its refusal; `Object.prototype` and `globalThis` are unchanged. |
| 10 | Hostile document stays usable (SC-003) | `pnpm test:browser` | The worst document the limits allow opens, and answers a change, within 1 second each; as many charts as fit never keep the page busy for longer. |
| 11 | Values stay text (FR-016) | `packages/plugin-params/test/react/islands.test.tsx` | `<img onerror>`, `**x**` and `{{ y }}` from data show as text. |
| 12 | Chart, table, data (US3) | `packages/plugin-echarts/test/chart.test.ts`; `packages/plugin-params/test/{table,data}.test.ts` | Bound series and cells; ghosts; the error boxes of the contract. |
| 13 | Every redraw is sealed (FR-020) | `pnpm test:browser` | A hostile `chart` drawn 20 times: 0 requests, nothing outside the picture changes. |
| 14 | URL (US4) | `packages/plugin-params/test/react/url-state.test.tsx`; `pnpm test:docs` | Restores; ignores bad values; `history.length` unchanged; other segments kept; the heading is scrolled to. |
| 15 | Server HTML and hydration (US5, SC-006) | `pnpm test:docs` | Scripts off: controls, values, table and curve at the defaults. In Chromium, with and without values in the address: 0 hydration messages. |
| 16 | Bundle (FR-030, FR-031, SC-009) | `packages/react/test/bundle.test.ts`, `measure:bundle` | `params-only` holds no ECharts module in any chunk; `markdown-only` starts at 330,722 bytes or less (327,448 plus 1%). |
| 17 | Slow redraws (US6, SC-005) | `packages/plugin-params/test/react/slow-redraw.test.tsx`, with a drawn kind that takes 500 ms | 20 quick moves: the last value's picture stays; with `bind=commit`, one draw; a value seen before draws 0 times. |
| 18 | The slider keeps up (SC-004) | `pnpm test:browser` | 50 moves on the fixture: metric and sentence follow within 100 ms in at least 95%. |
| 19 | Streaming (US7, SC-007) | `packages/plugin-params/test/react/streaming.test.tsx` | Character by character: 0 evaluations, 0 draws, 0 error boxes; then the same page as the whole text. |
| 20 | Keyboard (FR-004, SC-010) | `pnpm test:browser` | Tab and arrow keys do all of scenario 6; the accessibility tree holds name, value and unit of each control. |
| 21 | No React without the `/react` entry | `packages/core/test/gates.test.ts` | A React import fails lint in `src/`, and passes in `src/react/`. |
| 22 | No code from text (FR-009) | `packages/core/test/no-code-from-text.test.ts` | No `eval`, `new Function` or `Function(` in any package's `src/`. |
