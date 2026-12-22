# ECharts corpus

`corpus/*.svg` is what ECharts (echarts 6.1.0, `ssr: true`) drew from the `valid` and `hostile` sections of
`diagrams.md`, in `defaultLightTheme` and `defaultDarkTheme`, before the sealer saw it.
`dropped.json` is the approved list of what `sanitizeSvg` drops from each file (spec 004
research R6, SC-004). Redraw both with `pnpm build`, then
`pnpm --filter @playmd/plugin-echarts generate:corpus`, and review every
change to `dropped.json` by hand before committing it. `test/corpus.test.ts` draws the fixture
again and requires the same files and exactly the same lists.

Reviewed by hand on 2026-12-10:

- Every file: `version`, `baseProfile`, `xmlns`, `xmlns:xlink` and the `ecmeta_*` attributes
  ECharts writes for its own events. Nothing the picture needs.
- `hostile-1-*`: the same. The server render writes no link for `title.link`, the string
  `formatter` is shown as its text, and the labels are escaped text. The refused keys
  (`image://`, `graphic`, `geo`, a background image, a `...Url` key) never reach the
  engine: `parse` refuses them.
