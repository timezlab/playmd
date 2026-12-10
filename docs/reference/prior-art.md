# Prior art

What playmd takes from other projects and what it leaves, with how far each
claim was checked (labels: see [AGENTS.md](../../AGENTS.md#evidence-labels)).
Checked 2026-12-08. Projects marked "read" were cloned and read at the commit
shown; the rest were not opened this session. The entries added for
[ADR 0007](../decisions/0007-pandoc-attribute-syntax-for-containers-spans-highlight.md)
(Pandoc to the npm candidates, below) are single files fetched from the
branch named, not clones; the SHA is the branch head read right after the
fetch.

## Read in source

### react-markdown

- Version 10.1.0, MIT, commit `f9ca66e` (2026-10-03) [verified: `package.json`].
- Exports `MarkdownAsync` for server rendering (`lib/index.js:194`) and a
  `MarkdownHooks` variant [verified].
- **Takes:** the prop names and plugin model (`remarkPlugins`, `rehypePlugins`,
  `components`, `urlTransform`, `allowedElements`, `disallowedElements`,
  `skipHtml`, `remarkRehypeOptions`), and the test suite as the parity oracle
  ([ADR 0002](../decisions/0002-unified-core-react-markdown-compatible.md)).
- **Leaves:** nothing. It has no streaming and no interactive blocks; those are
  what playmd adds.

### Streamdown

- Version 2.8.1, Apache-2.0, commit `167e32f` (2026-12-07) [verified:
  `packages/streamdown/package.json`, `LICENSE`].
- The entry file starts with `"use client"` [verified: `index.tsx:1`], so the
  main component is a client component.
- Its default `rehype-harden` config sets `allowedImagePrefixes: ["*"]` and
  `allowedLinkPrefixes: ["*"]` [verified: `index.tsx:545-551`]: every link and
  image prefix is allowed unless the app narrows it.
- It splits the stream into blocks with `marked`'s `Lexer`
  (`lib/parse-blocks.tsx`; dependency `marked ^18.2.1`) and renders blocks
  separately [verified].
- `remend` 1.5.1, Apache-2.0, is its own workspace package that repairs
  incomplete markdown [verified: package.json]. Plugin packages
  `@streamdown/cjk`, `code`, `math`, `mermaid` exist [verified: directory
  listing].
- **Takes:** `marked` as a block splitter only, `remend` for the open block,
  and the idea of memoizing finished blocks. S2 built these (spec 002): a line
  pass first keeps code fences and `:::` containers whole, then `marked`'s
  block tokens cut the rest; `remend` 1.5.1 runs on the last block only, with
  `linkMode: "text-only"` so no `streamdown:` placeholder URL is made.
- **Leaves, in S2:** merging raw HTML blocks across blank lines, and reusing the
  finished prefix of the split; a text with a link definition or a footnote is
  kept as one block instead (option D of spec 002's clarification). Its
  transition-based render path is not used: Streamdown removed it for starving
  updates (issue #550 comment) [verified].
- **Leaves:** the client-only entry, the permissive link and image defaults,
  and its built-in controls. playmd's `harden` defaults are closed, and server
  rendering is the first path, not an afterthought.

### remark-directive

- Version 4.0.0, MIT, commit `23b8f41` (2025-02-27) [verified].
- Its README, "When should I use this?" (lines 45 to 57), says the mechanism
  works well when you control who authors the content, and does not work well
  when you do not know who authors it [verified].
- Its Security section says the plugin itself opens no XSS hole because it does
  not involve rehype or user content [verified]. That is about the parser
  alone: what a directive is turned into is the consumer's job.
- **Takes:** nothing for containers any more: its parser requires a name, so it
  cannot read the Pandoc form that
  [ADR 0007](../decisions/0007-pandoc-attribute-syntax-for-containers-spans-highlight.md)
  chose. Its `::name` leaf and `:name[]` inline forms stay a candidate for S8.
- **Consequence:** chat content is by definition from an author you do not
  control, so playmd validates every directive against a registry with a zod
  schema before it renders anything
  ([ADR 0003](../decisions/0003-params-and-expressions-not-code.md), S8 in the
  [roadmap](../product/roadmap.md)). The README also lists `remark-mdx` as
  "ESM, JSX, expressions" [verified], which is the MDX capability playmd leaves
  out.

### Thebe

- `thebe` 0.9.3 BSD-3-Clause; `thebe-core`, `thebe-lite`, `thebe-react` 0.5.0
  MIT; commit `0e0c687` (2026-06-23) [verified: package.json files].
- It connects a static page to a Jupyter server, and `thebe-lite` to an
  in-browser kernel [unverified: from the package names and memory, not from
  its code].
- **Rejected 2026-12-08** as the Jupyter client ([ADR 0005](../decisions/0005-jupyter-messages-and-exec-service.md)):
  `thebe-core` 0.5.0 resolves to 828 packages with 7 OSV advisories in 3 of
  them ([spike S0](spike-s0.md), question 5) [verified].

### Pandoc, Djot and Quarto

- Pandoc `MANUAL.txt` on `main`, head `4377782` (2026-12-07). Sections read:
  `fenced_divs`, `bracketed_spans`, `mark`, `header_attributes`,
  `fenced_code_attributes` and "Columns" [verified]. Nothing copied.
- Djot `doc/syntax.md` on `main`, head `d77f8a0` (2026-07-01). Sections read:
  Div, Span, Inline attributes, Highlighted [verified]. Nothing copied.
- Quarto: `_columns-reveal.md` in `quarto-web` `main`, head `36eb004`, shows the
  `.columns` and `.column width="40%"` form [verified]. `article-layout.qmd`
  uses `.column-*` classes for page layout, not for side-by-side columns
  [verified]. The rest of the Quarto docs was not read.
- **Takes:** the syntax for fenced divs, bracketed spans and `==`
  ([ADR 0007](../decisions/0007-pandoc-attribute-syntax-for-containers-spans-highlight.md)).
- **Leaves:** Pandoc's writers and filters. Pandoc defines no colour classes, so
  the palette is playmd's own.

### micromark-extension-directive

- Version 4.0.0, MIT (from the registry), `main` head `75da8c5` (2026-09-24).
  Its README "Syntax" section was read [verified]: the name is required, no
  whitespace is allowed between the colons and the name, `{.class}` and `{#id}`
  are shortcuts, and a closing fence needs the same number of colons or more.
- **Takes:** the starting point for playmd's fenced-div and span parser, with
  the license header kept. S2 ported five files from its `dev/lib` (listed
  under Reused code) and changed the rules as ADR 0007 and its amendment say: no
  name needed, column 1 only, any closer of three or more colons closes the
  innermost container, a tab ends a name.

### CommonMark spec and the directives thread

- `spec.txt` 0.31.2 in `commonmark-spec` `master`, head `8a5f764`. The whole
  text was searched for "directive", highlight and `==` syntax and has none
  [verified].
- The forum thread "Generic directives/plugins syntax" opened 2014-09-06; its
  last post is 2025-04-03 and it has 173 posts. 20 were read [single source].
  One reply calls Pandoc the inspiration.

### Obsidian, pymdownx.mark and Sphinx Design

- Obsidian's "Basic formatting syntax" page: `==text==` highlight, and six
  colours chosen by an emoji after the opening `==` [verified]. The pymdownx
  `mark` docs page: `==text==` [verified].
- Sphinx Design `docs/grids.md` (`main`, head `fcaa5b3`): `::::{grid}` holding
  `:::{grid-item}`, the MyST form with the name in braces [verified]. The MyST
  specification itself was not read.
- **Takes:** `==` as the highlight syntax. **Leaves:** Obsidian's colour emoji
  and MyST's brace form.

### Parser candidates on npm

- `remark-fenced-divs` 2.0.1 (MIT, depends on `micromark ~2.10.0`, no release
  since 2020), `remark-bracketed-spans` 3.0.0 (ISC, 2017) and
  `remark-highlight-mark` 1.4.0 (MIT, 2024-08, one maintainer). Registry
  metadata only; none was installed or run [single source]. S0 later installed
  and ran `remark-highlight-mark` ([spike S0](spike-s0.md), question 10) [verified].
  **Takes** (decision 2026-12-08): its micromark extension, copied into `core`;
  not the package, which imports `uvu/assert` at run time.

## Not opened this session

All `[unverified]` unless a label says otherwise. Read the primary source
before relying on any line here.

| Project | Why it matters | Action |
|---|---|---|
| MDX (`@mdx-js/mdx`) | Executes JavaScript from the document: the capability playmd deliberately leaves out. | None; the remark-directive README above is the verified part. |
| Quarto: Python computations and Observable JS (`{ojs}`) | Source of the cell and reactive-cell ideas; playmd's widget may accept `ojs` syntax later. | Read when S5 starts. |
| A2UI (Google) | One authored by Google, per its repository [single source]. Adoption by other products was not checked. | Read before the S9 adapter. |
| MCP Apps, OpenAI Apps SDK | Widgets shown in sandboxed frames inside a host. | S0 question 5. |
| Markdown UI (BlueprintLabIO) | Markdown with interactive widgets. | Read before writing `fromMarkdownUi` (S10). |
| Jupyter messaging protocol 5.x | The message shape the `Kernel` interface copies a subset of. | Confirm the version and fields in S0 question 5. |
| E2B, Vercel Sandbox | Hosted isolation providers (microVMs). | S0 question 7. |
| Livebook | Uses `.livemd` for its markdown notebooks [single source: search results quoting its README]. This ruled out the name `livemd`. | None. |

### Two families of agent UI

A split worth keeping in mind, as analysis and not as a claim about any
product: one family gives the agent a **catalog of declared components** that
the host draws (A2UI is of this kind); the other lets the agent write **code
that runs in a sandbox** (widgets in a frame). Which product uses which was not
checked. playmd's tier 1 is the first family, tier 2 the second, and tier 3
(kernels) goes past both ([playmd](../product/playmd.md)).

## Reused code

When code is copied or ported, add a row: project, version, license, files, and
where it lives here. The license header stays in the copied file.

| Project | Version | License | Files | Where it lives here |
|---|---|---|---|---|
| [react-markdown](https://github.com/remarkjs/react-markdown) | 10.1.0, commit `f9ca66e` | MIT, Copyright (c) Espen Hovlandsdal | `lib/index.js` | ported to TypeScript and split: `packages/core/src/` `types.ts`, `create-file.ts`, `create-processor.ts`, `filter-tree.ts`, `url-transform.ts`; `packages/react/src/` `to-react.ts`, `markdown-hooks.ts` |
| react-markdown | same | same | `test.jsx` (87 cases) | `packages/react/test/react-markdown-parity.test.tsx` |
| [micromark-extension-directive](https://github.com/micromark/micromark-extension-directive) | 4.0.0 | MIT, Copyright (c) Titus Wormer | `dev/lib/` `directive-container.js`, `directive-text.js`, `factory-attributes.js`, `factory-label.js`, `factory-name.js` | ported to TypeScript: `packages/core/src/syntax/` `directive-container.ts`, `directive-span.ts`, `factory-attributes.ts`, `factory-label.ts`, `factory-name.ts` |
| [micromark-extension-math](https://github.com/micromark/micromark-extension-math) | 3.1.0 (tarball integrity checked against the npm registry) | MIT, Copyright (c) 2020 Titus Wormer | `dev/lib/` `math-text.js`, `math-flow.js` | ported to TypeScript: `packages/plugin-math/src/syntax/` `math-text.ts` (with Pandoc's dollar rule, spec 003 research R2), `math-flow.ts` |
| [micromark-extension-highlight-mark](https://github.com/shlroland/remark-highlight-mark) | 1.2.0 | MIT per its `package.json` (author shlroland); the package ships no LICENSE file, so the standard MIT text is used | `src/syntax.ts` | `packages/core/src/syntax/highlight.ts`, without `uvu/assert` |

Each file carries the full MIT notice and says what changed. Differences in behaviour are
listed in [react-markdown-parity](react-markdown-parity.md).
