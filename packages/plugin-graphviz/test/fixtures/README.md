# Graphviz corpus

`corpus/*.svg` is what Graphviz (@viz-js/viz 3.31.0) drew from the `valid` and `hostile` sections of
`diagrams.md`, in `defaultLightTheme` and `defaultDarkTheme`, before the sealer saw it.
`dropped.json` is the approved list of what `sanitizeSvg` drops from each file (spec 004
research R6, SC-004). Redraw both with `pnpm build`, then
`pnpm --filter @playmd/plugin-graphviz generate:corpus`, and review every
change to `dropped.json` by hand before committing it. `test/corpus.test.ts` draws the fixture
again and requires the same files and exactly the same lists.

Reviewed by hand on 2026-12-10:

- Every file: `xmlns`, `xmlns:xlink` and the comments Graphviz writes. Nothing the picture
  needs.
- `hostile-1-*`: the `javascript:` link (`href on a (unsafe URL)`), `target` and the
  `xlink:title` that held the tooltip injection. The `https:` link is kept. `image=` draws
  nothing: Viz has no file or network access, so there is no `<image>` to drop. Labels with
  `<script>`, `<img onerror>` and `<style>` are escaped text.
