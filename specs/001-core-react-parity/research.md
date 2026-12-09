# Research: Core pipeline, React renderer and react-markdown parity

Phase 0 of [plan.md](plan.md). Each entry: decision, rationale, alternatives. Sources read
on 2026-12-09 carry an evidence label (`AGENTS.md`).

Sources:

- react-markdown `lib/index.js` (456 lines) and `test.jsx` (1307 lines) at commit
  `f9ca66e` (2026-10-03), the head the roadmap names; `license` is MIT, "Copyright (c) Espen
  Hovlandsdal" [verified].
- npm registry metadata for every candidate package (version, publish time, license,
  scripts), and OSV `querybatch` for those versions [verified].

## R1. What is ported, and where each part lives

**Decision.** Port react-markdown's `lib/index.js` to TypeScript and split it along
ADR 0008's line between pure stages and emit:

| react-markdown function | Goes to | Why |
|---|---|---|
| `createProcessor` (remark-parse, remarkPlugins, remark-rehype with `allowDangerousHtml: true` forced, rehypePlugins) | `@playmd/core` | stage 3 and the mdast-to-hast step: pure, no React |
| `createFile` (children must be a string; `null`/`undefined` mean empty) plus a new stage 0 that turns `\r\n` and `\r` into `\n` | `@playmd/core` | stage 0 of ADR 0008 |
| `post` minus its last line: the deprecated-prop check, the `allowedElements` + `disallowedElements` check, and the visitor that turns `raw` into text or drops it (`skipHtml`), rewrites URL attributes, and removes or unwraps elements | `@playmd/core`, as a function on the hast tree | pure tree work, so it is tested without React, and server and client share it |
| `defaultUrlTransform` | `@playmd/core`, re-exported by `@playmd/react` (FR-007) | pure |
| the last line of `post`: `toJsxRuntime(tree, {Fragment, jsx, jsxs, components, ignoreInvalidStyle: true, passKeys: true, passNode: true})` | `@playmd/react` | stage 7, the only stage that imports React |
| `Markdown`, `MarkdownAsync`, `MarkdownHooks` | `@playmd/react` | components |

**Rationale.** Everything up to the hast tree is the same work on a server and in a browser,
and later slices (S2 block memo, S3 posters) slot in before emit. Testing the filter without
React keeps those tests fast and keeps rule 1 honest.

**Alternatives.** Keep react-markdown's single module in `@playmd/react`: rejected, it puts
pure tree logic behind React and S2 would move it anyway. Depend on react-markdown and wrap
it: rejected, ADR 0002 makes playmd the implementation, and S2 must change the pipeline
inside.

**License.** The ported files keep react-markdown's MIT header (rule 7), and react-markdown
10.1.0 is added under Reused code in `docs/reference/prior-art.md`.

## R2. Turning remote images off and on (FR-008a, FR-008b)

**Decision.** `defaultUrlTransform` in playmd is react-markdown's function plus one rule:
for `src` on `img`, a URL that starts with `//`, or whose protocol is `http` or `https`,
is removed (the function returns `undefined`). A second export, `remoteImagesUrlTransform`, is react-markdown's function
unchanged. A consumer allows remote images with
`<Markdown urlTransform={remoteImagesUrlTransform}>`.

**Rationale.** It is one setting (FR-008b) and adds no prop: ADR 0002 lists the props, and a
new boolean prop would be a second way to configure URLs next to `urlTransform`. A consumer
who passes their own `urlTransform` replaces the default, as in react-markdown (FR-008c).

**Alternatives.** A boolean prop `allowRemoteImages`: rejected, a prop outside ADR 0002's
list, and its meaning when a custom `urlTransform` is also given needs a rule of its own. A
factory `createUrlTransform({remoteImages})`: rejected for now, one boolean does not need a
factory; revisit if a second option appears.

**Effect on the suite.** Only one case uses a remote image (`urlTransform` (`src` on
`img`), `https://b.com`), and it passes its own transform [verified]. Expected change to
the suite: none from this rule. The rule gets its own cases outside the ported file.

## R3. The `plugins` prop name

**Finding.** react-markdown throws on 17 removed props; one is `plugins` ("use
`remarkPlugins` instead") [verified]. ADR 0002 gives `plugins` to the playmd `Plugin` list.

**Decision.** S1 keeps react-markdown's error for all 17, `plugins` included. S1 declares the
`Plugin` type but no `<Markdown>` prop takes it: no plugin kind exists yet, so a prop would
do nothing. The slice that adds the first block kind (S3) adds the `plugins` prop, drops
that one error, and records the change on the differences page.

**Alternatives.** Accept `plugins` now as a list of `{remarkPlugins, rehypePlugins}`
bundles: rejected as speculative; the shape a block kind needs is S3's question.

## R4. Errors versus ADR 0008 rule 8

**Finding.** ADR 0008 (accepted) rule 8: "A failure in any stage is a node in the tree (an
error node or the fallback), never an exception that reaches the caller." The suite expects
exceptions for: `children` that is not a string (2 cases), a removed prop (2), both
`allowedElements` and `disallowedElements`, an invalid component, `MarkdownAsync` rendered
synchronously, and a plugin that throws inside `MarkdownHooks` [verified].

**Decision (confirmed by the user on 2026-12-09; recorded as an amendment to ADR 0008).**
Read rule 8 as covering failures caused by
document content, which is untrusted and must never break a page; markdown has no syntax
error, so S1 produces none. Failures caused by the consumer's own code and props (a wrong
prop type, contradictory props, a plugin that throws, an invalid component) are programming
errors and are thrown, as react-markdown throws them. Record this reading as a dated
amendment note under ADR 0008, as ADR 0007's amendment was recorded, so S3 inherits it.

**Alternatives.** Turn every consumer error into an error node: rejected, it breaks 8
parity cases and hides bugs in the consumer's code. Supersede rule 8 with a new ADR:
heavier than needed if the reading above is accepted.

## R5. `MarkdownHooks` and React Server Components

**Decision.** `MarkdownHooks` lives in its own module whose first line is `"use client"`;
`Markdown` and `MarkdownAsync` live in modules without it, so a Server Component can import
the package entry. The package entry re-exports all three.

**Rationale.** A Server Component cannot call `useState` or `useEffect`. A `"use client"`
module re-exported from a server-safe entry becomes a client reference in the React Server
Components bundlers [unverified]. Next.js arrives with `apps/docs` in S3; S1 records the
check as an open item for S3 rather than installing Next.js now.

## R6. Test setup for the ported suite

**Decision.** One test file, `packages/react/test/react-markdown-parity.test.tsx`, with
vitest's per-file `// @vitest-environment jsdom` (the hooks cases need a DOM). The suite's
`global-jsdom/register` import is replaced by that comment, `node:test` + `node:assert` by
vitest's `test`/`expect` or by `node:assert` kept as is (decided while porting; either keeps
the expected strings byte for byte). Core tests stay in the default Node environment with no
DOM (SC-004). vitest's `include` gains `*.test.tsx`.

**Test-only packages**, all as root or `@playmd/react` devDependencies, versions as of
2026-12-09 [verified]:

| Package | Version | Age | License | Install script | OSV |
|---|---|---|---|---|---|
| `react`, `react-dom` | 19.3.1 | 55 d | MIT | none | none |
| `@types/react` | 19.3.3 | 13 d | MIT | none | none |
| `@types/react-dom` | 19.3.0 | 90 d | MIT | none | none |
| `remark-gfm` | 4.0.1 | 666 d | MIT | none | none |
| `remark-toc` | 9.0.0 | 1175 d | MIT | none | none |
| `rehype-raw` | 7.0.0 | 1200 d | MIT | none | none |
| `rehype-starry-night` | 2.2.0 | 788 d | MIT | none | none |
| `jsdom` | 31.0.1 | 26 d | MIT | `prepare` only (does not run on a registry install) | none |
| `@testing-library/react` | 16.3.3 | 103 d | MIT | `install:csb` (not a lifecycle script) | none |
| `@testing-library/dom` | 10.4.2 | 86 d | MIT | none (its required peer, found at install) | none |

`global-jsdom` is not needed with the per-file environment. Transitive packages are checked
when the lockfile changes (OSV on every new lockfile entry, and pnpm's
`minimumReleaseAge: 1440`).

## R7. Runtime dependencies

**Decision.** Exactly react-markdown 10.1.0's runtime set [verified], split by package:

| Package | Goes to | Version | Age | OSV |
|---|---|---|---|---|
| `unified` | core | 11.0.5 | 902 d | none |
| `remark-parse` | core | 11.0.0 | 1177 d | none |
| `remark-rehype` | core | 11.1.2 | 615 d | none |
| `unist-util-visit` | core | 5.2.0 | 45 d | none |
| `vfile` | core | 6.0.3 | 833 d | none |
| `html-url-attributes` | core (the URL visitor) | 3.0.1 | 802 d | none |
| `@types/hast`, `@types/mdast` | core (public types) | 3.0.5, 4.0.4 | 152 d, 939 d | none |
| `hast-util-to-jsx-runtime` | react | 2.3.7 | 39 d | none |
| `react` | react, peer `^19` | 19.3.1 | 55 d | none |

`devlop` (react-markdown's `unreachable`) is dropped: a plain `throw new Error(...)` does
the same with one less package. `mdast-util-to-hast` comes in through `remark-rehype` and
needs no direct entry.

## R8. Supported React versions

**Decision.** Peer range `^19`, tested on 19.3.1. react-markdown declares `>=18`; the
narrower range is a recorded difference.

**Rationale.** `MarkdownAsync` is an async Server Component, a React 19 feature, and only
React 19 is tested; claiming 18 untested is a claim without evidence. Revisit if a consumer
on React 18 asks and a CI job for 18 is added.

## R9. Build and the size baseline (FR-015)

**Decision.** Both packages build with `tsc`, as `core` does now. The baseline uses `vite`
8.4.1, already in the lockfile through vitest (8.4.2 was one day old on 2026-12-09): a
library build of a one-line entry that renders `<Markdown>`, with `react`, `react-dom` and
`react/jsx-runtime` external, minified, and the size reported raw and gzipped. A script in
`packages/react/scripts/` runs it; the numbers, date, versions and command go to
`docs/reference/bundle-baseline.md`.

**Alternatives.** esbuild or rollup: rejected, each is a new package when vite is already
installed. Measure `dist/` file sizes: rejected, it leaves out the dependencies, which are
most of the weight.

## R10. Lint boundary for `@playmd/react` (FR-011)

**Decision.** A Biome override for `packages/react/**` with `noRestrictedImports`: `next`,
`next/*` and `@playmd/plugin-*` are errors. A gate test like `gates.test.ts` probes it,
with a passing control.

## Open items carried to later slices

- R5: check the `"use client"` re-export in a real Next.js build (S3, `apps/docs`).
- R3: the `plugins` prop and the removal of its error (S3).
