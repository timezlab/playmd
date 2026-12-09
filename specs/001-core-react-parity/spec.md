# Feature Specification: Core pipeline, React renderer and react-markdown parity

**Feature Branch**: `001-core-react-parity` (work happens on `main`, per `AGENTS.md`)

**Created**: 2026-12-09

**Status**: Draft

**Input**: User description: "S1 (rest of the slice): @playmd/core pipeline, @playmd/react
<Markdown>, and react-markdown parity. Roadmap slice S1 in docs/product/roadmap.md; the gates
are already done. Scope: core turns markdown into a hast tree with no DOM and no React (stage 0
normalize, stage 3 parse with remark-parse and the consumer's remarkPlugins, mdast to hast with
remarkRehypeOptions, rehypePlugins), plus minimal Plugin and BlockKind types (no block kinds
yet). A new packages/react exports <Markdown> with react-markdown's props and semantics
(children, remarkPlugins, rehypePlugins, components, urlTransform, allowedElements,
disallowedElements, allowElement, unwrapDisallowed, skipHtml, remarkRehypeOptions) per ADR
0002. react-markdown's MIT test suite (test.jsx at commit f9ca66e) is ported to vitest, keeps
its license header, and passes; every intentional difference (for example a stricter default
urlTransform that blocks remote images, per ADR 0002) is listed in docs/reference/. Out of
scope: streaming, block splitting with marked, remend, isStreaming (S2); visual plugins,
posters, sanitizeSvg, zod block parsing (S3). Done when: the roadmap S1 "Done when" lines hold,
and a bundle-size baseline of core + react is measured and recorded."

## Context

The users of this feature are developers who render markdown in a React app today with
react-markdown, and plugin authors who will extend playmd in later slices. playmd's promise to
the first group is that switching is a change of import, and their remark and rehype plugins
keep working ([ADR 0002](../../docs/decisions/0002-unified-core-react-markdown-compatible.md),
status: proposed). This slice makes that promise true for plain markdown, before any playmd
block exists.

react-markdown's own test suite is the parity oracle. At commit `f9ca66e` (2026-10-03),
`test.jsx` holds 87 cases [verified]: 1 on the public API, 78 on the synchronous component,
3 on the async server component and 5 on the hooks component. The roadmap's figure of 91
counted the four group lines as well.

## Clarifications

### Session 2026-12-09

- Q: Do both async variants (server-async and browser-hooks) ship in S1? → A: Yes, both.
  All 87 cases of the suite are in scope.
- Q: Is GFM on by default in the core step? → A: No. It is off, as in react-markdown; a
  consumer adds the GFM plugin. ARCHITECTURE.md's stage 3 is corrected to match.
- Q: Does the default URL rewriter empty remote image sources? → A: Yes, by default, and a
  consumer can switch that off with one setting, without writing their own rewriter.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Render plain markdown on the server (Priority: P1)

A developer replaces react-markdown with playmd in a page rendered on the server. They pass a
markdown string and get the same HTML react-markdown gave them: headings, lists, links,
images, code, block quotes, tables and footnotes when they add the GFM plugin, raw HTML shown
as text unless they add a raw-HTML plugin.

**Why this priority**: it is the drop-in promise itself. Without it nothing else in playmd has
users to build on.

**Independent Test**: render each markdown construct from react-markdown's suite through the
playmd component to static HTML, and compare the output string with the suite's expected
string.

**Acceptance Scenarios**:

1. **Given** the markdown `a`, **When** it is rendered, **Then** the HTML is `<p>a</p>`.
2. **Given** `~a~` and the GFM plugin, **When** it is rendered, **Then** the HTML is
   `<p><del>a</del></p>`.
3. **Given** a link to `javascript:alert(1)`, `vbscript:` or `file:`, **When** it is rendered,
   **Then** the link's address is empty.
4. **Given** text that is not a string (a number or a boolean), **When** it is rendered,
   **Then** rendering fails with a message that names the wrong type; `null` and `undefined`
   render nothing.

---

### User Story 2 - Keep control of the output (Priority: P1)

The same developer keeps the controls they used with react-markdown: their own components for
any element, a URL rewriter, lists of allowed or disallowed elements, a filter function,
unwrapping disallowed elements, skipping raw HTML, and options passed to the mdast-to-hast
step.

**Why this priority**: most real users set at least one of these. A renderer that drops one
silently is not a drop-in.

**Independent Test**: the suite's cases on `components`, `urlTransform`, `allowedElements`,
`disallowedElements`, `allowElement`, `unwrapDisallowed`, `skipHtml` and
`remarkRehypeOptions` pass against the playmd component.

**Acceptance Scenarios**:

1. **Given** a custom component for `h1`, **When** `# a` is rendered, **Then** the custom
   component draws the heading and receives the source node.
2. **Given** both `allowedElements` and `disallowedElements`, **When** the component renders,
   **Then** it fails with a message that says only one may be set.
3. **Given** a URL rewriter that returns nothing for an image, **When** the image is rendered,
   **Then** the image has no `src`.
4. **Given** a plugin that replaces the root of the tree, **When** the component renders,
   **Then** it does not fail.
5. **Given** `![a](https://b.com/c.png)` and no settings, **When** it is rendered, **Then**
   the image has no source; **Given** the setting that allows remote images, **Then**
   the source is `https://b.com/c.png`.

---

### User Story 3 - Use async plugins (Priority: P2)

A developer whose rehype plugins are async (syntax highlighters load grammars) renders on the
server with an async component, or in the browser with a component that shows a fallback
until the plugins finish and re-renders when its input changes.

**Why this priority**: syntax highlighting is common, and it is async. It matters for parity
but a first adopter with sync plugins does not need it.

**Independent Test**: the suite's 3 async-server and 5 hooks cases pass, including the ones
with an async highlighter, a plugin that throws, a fallback and a re-render.

**Acceptance Scenarios**:

1. **Given** an async plugin, **When** the async server component is awaited, **Then** the
   output contains the plugin's result.
2. **Given** an async plugin that has not resolved, **When** the hooks component first renders
   in a browser, **Then** it shows the fallback, and shows the result once the plugin
   resolves.

Both variants ship in this slice (Clarifications, 2026-12-09).

---

### User Story 4 - Know every difference before switching (Priority: P2)

A developer evaluating playmd reads one page that lists every place playmd behaves
differently from react-markdown, with the reason for each, before changing an import.

**Why this priority**: a silent difference is a bug report later; a listed one is a decision.

**Independent Test**: every suite case that playmd changes or skips is named on that page
with its reason, and every difference on the page has a case that shows it.

**Acceptance Scenarios**:

1. **Given** a case in the ported suite whose expected output was changed, **When** a reader
   opens the differences page, **Then** the case is listed with the old and new behaviour and
   why.
2. **Given** react-markdown's default export, **When** a developer imports from playmd,
   **Then** the page tells them to use the named export instead.

---

### User Story 5 - A core that plugin authors and later slices build on (Priority: P3)

A plugin author, or the next slice, takes the markdown-to-tree step on its own, without React,
and runs it anywhere: a server, a browser, a worker. They also find the types a playmd plugin
and a block kind will implement, even though no block kind exists yet.

**Why this priority**: it is what S2 (streaming) and S3 (visual blocks) start from, but no
end user sees it in this slice.

**Independent Test**: call the core step with markdown and plugins and inspect the returned
tree, in a test that has no DOM and no React available.

**Acceptance Scenarios**:

1. **Given** markdown with `\r\n` and `\r` line endings, **When** the core step runs, **Then**
   the tree is the same as for the same text with `\n`.
2. **Given** the core package, **When** it is built or linted, **Then** an import of React, a
   DOM global or a Node built-in in its source fails the build or the lint (the existing
   gates).

---

### Edge Cases

- Prototype-polluting identifiers as reference labels (`[__proto__]`, `[constructor]`) render
  as ordinary references and touch no shared object.
- Duplicate definitions: the first one wins.
- A URL whose first colon comes after `/`, `?` or `#` is relative, not a protocol.
- An uppercase safe protocol (`HTTPS://`) is kept as written.
- An empty URL stays empty and does not fail.
- A plugin that throws: the sync component fails as react-markdown's does; the hooks
  component surfaces the error as react-markdown's does.
- An image with a protocol-relative source (`//host/a.png`) counts as remote and loses its
  source by default; `/a.png` and `a.png` are relative and kept.
- HTML comments are dropped from the output.
- A broken `style` attribute renders without failing.
- The removed props `source` and `allowDangerousHtml` fail with react-markdown's messages,
  so an old call site is caught, not silently ignored.

## Requirements *(mandatory)*

### Functional Requirements

**Core (no React, no DOM)**

- **FR-001**: The core MUST turn a markdown string and the consumer's remark plugins, rehype
  plugins and mdast-to-hast options into an HTML-shaped tree, with the same result on a
  server, in a browser and in a worker.
- **FR-002**: The core MUST normalize `\r\n` and `\r` to `\n` before parsing (stage 0 of
  [ADR 0008](../../docs/decisions/0008-render-pipeline-stages-owners-and-hosts.md)).
- **FR-003**: The core MUST NOT import React, a DOM global or a Node built-in in its source
  (`AGENTS.md` rule 1; already enforced by the gates).
- **FR-004**: The core MUST publish the types `Plugin` and `BlockKind` that later slices
  implement, and MUST register no block kind in this slice.
- **FR-005**: The core step MUST NOT turn on GFM (tables, strikethrough, footnotes,
  autolinks, task lists) by itself: as in react-markdown, a consumer adds it as a remark
  plugin, and the output without that plugin matches react-markdown's.

**React renderer**

- **FR-006**: The React package MUST export a named component `Markdown` that accepts
  `children`, `remarkPlugins`, `rehypePlugins`, `components`, `urlTransform`,
  `allowedElements`, `disallowedElements`, `allowElement`, `unwrapDisallowed`, `skipHtml` and
  `remarkRehypeOptions`, each with react-markdown 10's meaning.
- **FR-007**: The React package MUST export `defaultUrlTransform`, the URL rewriter used when
  the consumer gives none.
- **FR-008**: The default URL rewriter MUST empty a URL whose protocol is not in its safe
  list (react-markdown's list: `http`, `https`, `irc`, `ircs`, `mailto`, `xmpp`), and MUST
  keep relative URLs.
- **FR-008a**: By default, the rewriter MUST also remove the `src` of an image that points
  to another origin (removed, not set to `''`: React 19 drops an empty `src` and logs an
  error): an absolute `http:` or `https:` URL, or a protocol-relative `//` URL.
  Links (`href`) are not affected, and neither are relative image URLs.
- **FR-008b**: A consumer MUST be able to allow remote images with one documented setting,
  without writing their own rewriter. With that setting on, the default rewriter behaves
  exactly as react-markdown's.
- **FR-008c**: A consumer who passes their own `urlTransform` replaces the default
  entirely, as in react-markdown; the remote-image rule then does not apply.
- **FR-009**: The component MUST fail with a message naming the problem for: non-string
  `children`, both `allowedElements` and `disallowedElements` set, an invalid component, and
  the removed props `source` and `allowDangerousHtml`.
- **FR-010**: The component MUST work both when rendered to static HTML on a server and when
  rendered in a browser.
- **FR-011**: The React package MUST NOT import Next.js or any playmd plugin (dependency
  direction in `ARCHITECTURE.md`), and the rule MUST be enforced by lint as rule 1 is for
  core.

**Parity suite**

- **FR-012**: react-markdown's `test.jsx` at commit `f9ca66e` MUST be ported to this repo's
  test runner, keeping its MIT license header, and react-markdown MUST be listed under Reused
  code in `docs/reference/prior-art.md` (`AGENTS.md` rule 7).
- **FR-013**: Every ported case MUST pass, or be changed or skipped with the reason written
  both next to the case and on the differences page.
- **FR-014**: A page in `docs/reference/` MUST list every intentional difference from
  react-markdown 10.1.0: at least the named export in place of the default export, and the
  remote-image rule of the default URL rewriter with the setting that turns it off.

**Measurement and records**

- **FR-015**: The size of a minimal consumer build that uses only the core and the React
  component MUST be measured (minified, and minified plus gzip) and recorded with the date,
  the versions and the command that reproduces it. This is a baseline: no budget is set in
  this slice.
- **FR-016**: When the slice closes, the roadmap's S1 status, `AGENTS.md`'s status line and
  `ARCHITECTURE.md`'s header MUST say what now exists, and `ARCHITECTURE.md`'s stage 3 MUST
  no longer list GFM as part of the core parse.

### Key Entities

- **Markdown source**: the text a consumer passes; never executed, never written back.
- **Tree**: the HTML-shaped tree the core returns; the React package draws it and nothing
  else changes it after the consumer's plugins have run.
- **Plugin (playmd)**: what a later slice implements to add block kinds; declared, not used,
  in this slice.
- **Block kind**: one kind of block a plugin adds (chart, diagram, cell); declared, none
  registered.
- **Parity case**: one case of react-markdown's suite, with its status here: passes, changed
  (with reason), or skipped (with reason).
- **Difference record**: one entry on the differences page: the behaviour in react-markdown,
  the behaviour in playmd, the reason, and the case that shows it.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: All 87 cases of react-markdown's suite at `f9ca66e` run, and each passes or is
  a recorded difference (changed or skipped with its reason). No case is skipped for lack of
  time.
- **SC-002**: The differences page lists 100% of the changed and skipped cases, and no case
  differs that the page does not list.
- **SC-003**: A developer can move an existing call site from react-markdown to playmd by
  changing only the import line, for every prop listed in FR-006 (checked by the ported cases,
  which change only their import).
- **SC-004**: The markdown-to-tree step runs and is tested in an environment with no DOM and
  no React.
- **SC-005**: The full verification (lint, typecheck, tests) passes on Linux in CI and on
  Windows locally.
- **SC-006**: A size baseline for core plus the React component exists in the docs, with a
  command that reproduces it within 1% on the same versions.

## Assumptions

- Users are developers; "user-facing" here means the public API of the two packages and the
  HTML they produce.
- Parity target is react-markdown 10.1.0, the latest release [verified], with its suite at
  commit `f9ca66e`.
- The removed-prop errors (`source`, `allowDangerousHtml`) are kept, because they are part of
  the suite and catch old call sites.
- The suite's test-only plugins (GFM, table of contents, raw HTML, an async highlighter) and
  test helpers (a DOM for the hooks cases, a React testing library) are installed as
  development dependencies only, each after the supply-chain checks; none becomes a runtime
  dependency.
- React 19 is the version tested. The supported range is set in the plan; react-markdown
  declares React 18 or later.
- Work happens on `main`, as `AGENTS.md` sets; no feature branch is created.
- ADR 0002 is still proposed. This spec relies on it; the plan names it in its Constitution
  Check, and a change to that ADR re-opens this spec.

## Out of Scope

- Streaming, the block splitter, `remend`, the `isStreaming` prop (S2).
- Fenced divs, bracketed spans and `==` highlight (S2 parser, ADR 0007).
- Visual plugins, posters, `RenderHost`, `sanitizeSvg`, schema-checked block parsing (S3).
- A Next.js-specific entry (`@playmd/next`) and the docs site (S3, S10).
- Publishing to npm (S10).
- A branch rule that blocks merging on a red CI run: the user's action on GitHub, tracked in
  the roadmap, not here.
