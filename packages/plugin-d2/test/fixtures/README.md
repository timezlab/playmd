# D2 corpus

`corpus/*.svg` is what D2 (@d2lang/d2 0.3.0) drew from the `valid` and `hostile` sections of
`diagrams.md`, in `defaultLightTheme` and `defaultDarkTheme`, before the sealer saw it.
`dropped.json` is the approved list of what `sanitizeSvg` drops from each file (spec 004
research R6, SC-004). Redraw both with `pnpm build`, then
`pnpm --filter @playmd/plugin-d2 generate:corpus`, and review every
change to `dropped.json` by hand before committing it. `test/corpus.test.ts` draws the fixture
again and requires the same files and exactly the same lists.

Reviewed by hand on 2026-12-10:

- Every file: `data-d2-version` and `xmlns`; D2's class names that are not identifiers on
  `<g>` where it writes them. No comment: the plugin asks for no XML prolog.
- `hostile-1-*`: both outside images (the `icon` and the `shape: image`), listed once as
  `element image (outside URL)`, and `xmlns:xlink`. The `https:` link is kept. The block with
  a `javascript:` link does not compile, so it has no file: it shows an error box. Labels are
  escaped text.
- Fonts: each file embeds D2's own font subsets as `@font-face` rules with `data:font/woff2`
  URLs. The sealer keeps them, and they make no request. Which font they come from, and under
  what license, is not checked yet [unverified] (as for the S3a corpus).
