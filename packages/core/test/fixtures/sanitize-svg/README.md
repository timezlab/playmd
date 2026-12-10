# Fixtures for `sanitizeSvg`

Inputs for the test suite of `sanitizeSvg`
([ADR 0009](../../../../../docs/decisions/0009-inline-svg-after-a-sanitizer-that-also-scopes-it.md)).
They come from spike S0 ([question 8 follow-up](../../../../../docs/reference/spike-s0.md))
and are kept here so S3 starts from the same 20 SVGs and 31 payloads that the
design was checked against. There is no package here yet: S1 creates
`packages/core`, and these files wait in its `test/` folder.

## `corpus/`: real engine output

20 SVG files, written by `generate-corpus.mjs` from the sources listed in that
script. The stored files were made with:

| Engine | Version | Files |
|---|---|---|
| `@viz-js/viz` (Graphviz) | 3.31.0 | `gv-*.svg`, 5 files |
| `@d2lang/d2` | 0.3.0 | `d2-*.svg`, 11 files |
| `echarts` (`ssr: true`) | 6.1.0 | `ec-*.svg`, 4 files |

Rerunning the script with these versions gives the same bytes for all 20 files
[verified]. The test must accept every file, and must compare what the sanitizer
drops from each one against an approved list, so a new engine version that emits
something new fails the test instead of losing part of a drawing quietly.

D2 0.3.0 warns that `sequence_diagram`, `sql_table` and `primary_key` are
deprecated and will go in D2 1.0. The sources in the script use the old spelling,
which 0.3.0 still accepts. I did not try the new spelling; change the sources with
the D2 upgrade.

`d2-icon.svg` has an `<image>` that points at `icons.terrastruct.com`, and
`gv-url.svg` and `d2-link.svg` have `https:` links. They are here on purpose:
the S0 prototype drops the first and keeps the other two [verified].

The D2 files embed two small `woff2` font subsets (about 700 bytes each). I did
not find which font they come from or under what license [unverified]; check
before the repository goes public.

What the S0 prototype dropped from these 20 files, as the starting point of the
approved list: `xmlns` and `xmlns:xlink` on the root (all three engines); comments
and `xlink:title` on links (Graphviz); `data-d2-version`, D2's `class` names on
`<g>`, and the outside `<image>` (D2); `version`, `baseProfile` and the
`ecmeta_*` attributes (ECharts), and one `fill:[object Object]` that ECharts wrote
itself.

`dropped.json` is the approved list that S3a's `sanitizeSvg` is tested against (spec 003,
research R14). Beside the items above it has two more, checked by hand against the files:

- `comment` in the D2 files: their XML prolog, which the HTML parser reads as a comment and
  ADR 0009 rule 1 drops.
- 12 custom properties (`--color-fg-default` and the rest) in `d2-md.svg`. Their values are
  not parsed, so they cannot be checked, and `var()` is not an allowed function. The file never
  reads them: it has no `var(`.

## `payloads.mjs`: hostile SVG

`payloads` has 31 entries, one attack idea each (scripts, event handlers,
`javascript:` links in four spellings, `foreignObject`, outside images, CSS
`@import` and `url()`, SMIL, parser tricks, an `id` that clobbers a global).
`benignChecks` has 4 harmless SVGs that must survive.

Each attack, if it runs, makes a request to the test server at `HIT` with its
label. The suite loads each payload alone on its own page in a headless browser,
hovers and clicks it, and reads which labels the server saw:

- raw inline, expect hits (20 of 31 made one in S0; this is the control that shows
  the attacks are real in that browser);
- sanitized inline, expect none, and an unchanged page CSS and no new global.

The payloads are text. They do nothing unless a browser draws them, so keep them out
of any page that is not the test page, and give that page no access to anything
but the test server.
