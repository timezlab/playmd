# Feature Specification: Visual plugin foundation

**Feature Branch**: `003-visual-plugins` (work happens on `main`, per `AGENTS.md`)

**Created**: 2026-12-09

**Status**: Draft

**Input**: User description: "S3a (first half of roadmap slice S3, split by the user): the
visual plugin foundation. Scope: the playmd plugin contract (BlockKind with parse via zod, draw,
fallback, where per ADR 0008 rule 2), stage 4 resolve (a block that is not closed becomes a
pending node; a parse error becomes an error node with line and reason), stage 5 posters drawn
through a RenderHost interface in core with a server host and a browser host, stage 6 seal with
sanitizeSvg passing ADR 0009's hostile suite (starting from
packages/core/test/fixtures/sanitize-svg/) and stage 7 accepting only sealed trees (type test);
the first plugins: KaTeX math, highlighted code, columns (fenced div) and ink (palette spans and
highlight); a fixture for every block written in this repo; the same fixture renders to the same
blocks through the server host and the browser host; the goal-2 bundle test (core + react +
plugin-math contains none of Pyodide, CodeMirror, ECharts). Code fence info strings keep the form
`lang {key=value flag}` (language first, bare key is a flag), recorded in a new ADR that closes
the tech-debt entry. Out of scope, for spec 004 (S3b): D2, Mermaid, Graphviz and ECharts plugins,
the engine corpus for sanitizeSvg beyond the plugins in scope, @playmd/next and apps/docs.
Nothing draws from an incomplete block (rule 3)."

## Context

S1 and S2 made `<Markdown>` a drop-in for react-markdown that also renders a streamed answer
block by block, and S2 parses `:::` containers, `[text]{.class}` spans and `==text==` when a
plugin asks. But a plugin still cannot do anything with a block: a ```` ```math ```` fence
renders as plain code, a container is an empty `div` with data attached, and a span carries a
class name with no colour behind it.

This slice gives plugins their contract and the stages that call it (ADR 0008, stages 4 to 7),
and ships the four plugins that need no diagram engine: math, highlighted code, columns and ink
(colour). It also builds the gate every engine picture passes before it reaches a page
(`sanitizeSvg`, ADR 0009), so the diagram plugins of spec 004 (S3b) start from a closed door.

The roadmap's S3 is split in two by the user's decision of 2026-12-09:

- **S3a, this spec**: the plugin contract, stages 4 to 7, the server and browser hosts, the
  sanitizer and its hostile suite, the math, code, columns and ink plugins, their fixtures, the
  "pay for what you use" bundle test.
- **S3b, spec 004**: the D2, Mermaid, Graphviz and ECharts plugins and their engine corpora,
  `@playmd/next`, and `apps/docs` rendering one document with every visual block.

## Clarifications

### Session 2026-12-09

- Q: How is S3 scoped? → A: Split in two. This spec (S3a) is the plugin contract, stages 4 to
  7, the hosts, the sanitizer and its hostile suite, and the math, code, columns and ink
  plugins; spec 004 (S3b) holds the diagram plugins, `@playmd/next` and `apps/docs`.
- Q: What form does a code fence's info string take? → A: Keep `language {key=value flag}`,
  recorded in a new ADR that closes the tech-debt entry (FR-024).
- Q: Which math syntax does the math plugin read? → A: ```` ```math ```` fences, `$$...$$`
  display math and `$...$` inline math, with a rule that keeps prices as text (FR-018).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Math and code arrive drawn (Priority: P1)

A developer renders a document that holds a formula and a code sample. On the server, the HTML
that leaves the server already holds the typeset formula and the coloured code, so a reader sees
them before any script loads and a search engine indexes them. In a browser-only app, the same
document draws the same formula and code once the page runs.

**Why this priority**: Math and code are the two visual blocks almost every technical document
and chat answer holds. They are the first proof that a plugin can turn a block into a picture.

**Independent Test**: Render the math-and-code fixture to static HTML through the server host and
check that the formula's typeset markup and the code's coloured tokens are in the HTML, with no
script run.

**Acceptance Scenarios**:

1. **Given** a document with a ```` ```math ```` block and the math plugin, **When** it is
   rendered through the server host, **Then** the static HTML holds the typeset formula, and its
   source text is kept as the formula's accessible text.
2. **Given** a document with a ```` ```python ```` block and the code plugin, **When** it is
   rendered through the server host, **Then** the static HTML holds the code with its tokens
   coloured, and the code text is unchanged and selectable.
3. **Given** a sentence with `$E = mc^2$` and a paragraph `$$\int_0^1 x\,dx$$`, with the math
   plugin, **When** it is rendered, **Then** the first is typeset inline in the sentence and the
   second as display math; "costs $5 and $10" in the same document stays text.
4. **Given** the same document and no plugins, **When** it is rendered, **Then** the output is
   S2's: the math block and the code block render as plain code blocks, and `$` stays text.
5. **Given** a code fence whose language the code plugin does not know, **When** it is rendered,
   **Then** it shows as a plain code block, not as an error.

---

### User Story 2 - An engine picture cannot attack the page (Priority: P1)

A document's author controls the text an engine turns into a picture. Whatever that picture
holds, the page that shows it makes no network request, runs no script, keeps its own styles and
globals, and keeps working. A plugin author cannot forget this, because the renderer refuses any
picture that did not pass the gate.

**Why this priority**: Rule 2 of `AGENTS.md`. The diagram plugins of S3b emit pictures made from
document text; the gate must exist and be proven before the first of them is written.

**Independent Test**: Run ADR 0009's 31 hostile pictures through the gate and draw each, alone, in
a real headless browser page; also draw them raw as the control.

**Acceptance Scenarios**:

1. **Given** each of the 31 hostile pictures in the fixtures, **When** it is drawn raw in a
   headless browser, **Then** the control shows the attacks that ADR 0009 recorded as working
   (requests made, page style changed, a global set).
2. **Given** the same 31 pictures, **When** each is drawn after the gate, through the real render
   path, **Then** no request is made, the page's style is unchanged, no global is set, and nothing
   escapes the picture.
3. **Given** the 20 real engine pictures of the S0 corpus, **When** each passes the gate, **Then**
   each is accepted, and what was removed from each matches the approved list exactly.
4. **Given** two pictures with the same ids and class names on one page, **When** both are drawn,
   **Then** neither's ids, styles, animations or fonts affect the other.
5. **Given** a plugin that returns an engine picture without the gate, **When** the code is type
   checked, **Then** the check fails.

---

### User Story 3 - The server and the browser draw the same blocks (Priority: P2)

A developer can draw pictures on the server, in the browser, or in both, and the reader gets the
same blocks either way. A kind that one place cannot draw shows its fallback there, never an
exception.

**Why this priority**: Goal 7 of the product and the S3 success metric "same result on server and
client". Without it, server rendering and client rendering are two products.

**Independent Test**: Render the full fixture through the server host and through the browser
host and compare the resulting block trees.

**Acceptance Scenarios**:

1. **Given** the fixture with every block of this slice, **When** it is rendered through the
   server host and through the browser host, **Then** the two block trees are the same.
2. **Given** a kind that a plugin declares as drawable only in the browser, **When** it is
   rendered through the server host, **Then** the plugin's fallback shows (its source in a box),
   and the browser host draws it.
3. **Given** a plugin whose drawing fails, **When** the block is rendered, **Then** the plugin's
   fallback shows and the rest of the document renders.
4. **Given** the same block drawn twice with the same theme, **When** it is rendered the second
   time, **Then** the engine is not called again.

---

### User Story 4 - Broken and unfinished blocks stay calm (Priority: P2)

A reader of a streamed answer sees a block that is still arriving as loading, not as a flicker of
errors; and once it is complete, a block whose body is wrong shows what is wrong and where.

**Why this priority**: Rule 3 of `AGENTS.md` and rule 8 of ADR 0008: nothing draws from an
incomplete block, and document content never breaks a page.

**Independent Test**: Stream the fixture one character at a time with every plugin on, count
engine calls, then render documents with invalid block bodies.

**Acceptance Scenarios**:

1. **Given** the fixture streamed one character at a time with every plugin on, **When** the
   stream runs, **Then** no engine is called; **When** the stream ends, **Then** each visual
   block is drawn once.
2. **Given** a block still being written, **When** it is shown, **Then** it shows as loading, and
   an error its unfinished body would cause is not shown.
3. **Given** a finished block whose body fails its plugin's rules (for example a formula the math
   engine rejects), **When** it is rendered, **Then** an error box shows the block kind, the line,
   the reason and the original source, and the rest of the document renders.
4. **Given** a block that names attributes its plugin does not accept, **When** it is rendered,
   **Then** the unknown attributes are ignored or reported in the error box as the plugin
   declares, never passed through to the page.

---

### User Story 5 - Columns and colour follow the theme (Priority: P2)

An author lays text out in columns with `::: columns` and marks words with `[word]{.red}` or
`==word==`; the consumer's theme decides the actual colours, fonts and the column limits, and
nothing the author writes can inject styles of its own.

**Why this priority**: Layout and emphasis are the other static blocks of
[block-format](../../docs/reference/block-format.md) for S3, and they prove the plugin contract
works for containers and inline text, not only for fences.

**Independent Test**: Render the columns-and-ink fixture with two themes and check the rendered
layout and colours against each theme.

**Acceptance Scenarios**:

1. **Given** `:::: columns` holding two `::: column` divs with `width="40%"` and `width="60%"`,
   **When** it is rendered with the columns plugin, **Then** two columns show side by side at
   those widths.
2. **Given** a `column` with a width that is not a percentage between 1 and 100, or more columns
   than the consumer allows, **When** it is rendered, **Then** the invalid width is ignored and
   the extra columns wrap, as the consumer's configuration says; nothing throws.
3. **Given** `[a]{.red}`, `[b]{.bg-green}` and `==c==` with the ink plugin and a theme, **When**
   they are rendered, **Then** each shows the theme's colour for its name; with a second theme,
   the same text shows the second theme's colours.
4. **Given** a span with a `style` attribute, an event attribute or a class outside the palette,
   **When** it is rendered, **Then** none of those reach the page.

---

### User Story 6 - A math-only page ships no heavy engine (Priority: P3)

A developer who uses only the math plugin ships no code for Python in the browser, code editing,
charts, or any plugin they did not import.

**Why this priority**: Goal 2 of the product ("pay for what you use"), measured by a bundle test.

**Independent Test**: Bundle an entry that imports the core, the React renderer and the math
plugin, and list the packages inside it.

**Acceptance Scenarios**:

1. **Given** an entry that imports the core, the React renderer and the math plugin, **When** it
   is bundled, **Then** the bundle holds no module of Pyodide, CodeMirror, ECharts, the code
   highlighter, or any other plugin of this repo.
2. **Given** an entry that imports the code plugin, **When** it is bundled, **Then** the grammars
   of languages the document does not use are not in the initial bundle.

---

### Edge Cases

- **Dollars that are not math**: "$5 and $10", "$ 5", and a `$` followed by white space stay
  text. A `$` escaped as `\$` is always text.
- **Inline math left open while streaming** (`the energy $E = mc`): the repair closes it for the
  render of the open block; the block is still pending, so nothing is typeset until it is
  complete.
- **A fence left open at the end of a static document** (no `isStreaming`): nothing more will
  arrive, so it is not pending; its source shows as the kind's fallback and nothing draws.
- **A math block that is empty, or holds only white space**: renders as an empty math block, not
  as an error.
- **A formula that uses a command the math engine disables by default** (links, HTML classes,
  `\href`): the command is refused as the engine refuses it, shown as an error inside the
  formula; no link or class reaches the page.
- **A very long formula or a very large code block** (beyond a size the plugin sets): shown as
  plain source with a note, not drawn, so one block cannot stall the page.
- **A code fence with no language, or with only attributes**: a plain code block.
- **An info string with a malformed attribute list** (`python {run=}`): the language is kept, the
  malformed list is ignored, and the block renders as code; the reason is reported in the error
  box only when the plugin requires the attribute.
- **Columns inside columns**: each level lays out on its own; the S2 depth limit of 8 still
  holds.
- **A `column` div outside a `columns` div**: renders as a plain block.
- **A theme that lacks a colour name**: the span renders unstyled, as with no ink plugin.
- **The same picture at two positions in a document**: each gets its own scope, so their ids do
  not collide.
- **An engine picture beyond the size and depth caps** (2,000,000 characters, 100 levels):
  rejected; the fallback shows.
- **A plugin that throws while reading a body**: the block shows an error box; the throw does not
  reach the caller (ADR 0008 rule 8, document-caused failure).
- **A plugin registered twice, or two plugins claiming the same block kind**: a programming error
  of the consumer, thrown at setup with a message naming both (ADR 0008 amendment).

## Requirements *(mandatory)*

### Functional Requirements

**The plugin contract**

- **FR-001**: A plugin MUST be able to declare block kinds. For each kind it declares how the
  kind is recognised (a code fence language, or a container kind), how its body and attributes
  are read and checked, where it can be drawn (server, browser or both), how it is drawn, and what
  shows when it cannot be drawn (its fallback).
- **FR-002**: Reading a block MUST give either a typed description of the block or an error that
  names the line and the reason. Reading MUST NOT draw, fetch or run anything.
- **FR-003**: A block kind claimed by two plugins, or a plugin listed twice, MUST be reported to
  the consumer as a setup error naming both.
- **FR-004**: With no plugin for a kind, the block MUST render as it does in S2.

**Resolving blocks (stage 4)**

- **FR-005**: A block that is still streaming (`isStreaming` set, or its fence or container not
  yet closed in a streamed text) MUST become a pending block, shown as loading. Its plugin MUST
  NOT be asked to draw it, and an error from reading its unfinished body MUST NOT be shown.
- **FR-006**: A complete block whose body or attributes fail its plugin's rules MUST become an
  error box showing the block kind, the line within the document, the reason, and the original
  source.
- **FR-007**: A failure caused by document content in any stage MUST end as an error box or the
  fallback, never as an exception reaching the caller (ADR 0008 rule 8).

**Drawing (stage 5)**

- **FR-008**: Pictures MUST be drawn through a host. This slice MUST provide a server host that
  draws while the page is rendered on a server, and a browser host that draws in the reader's
  browser.
- **FR-009**: A host asked to draw a kind it cannot draw, as the plugin declared, MUST show the
  plugin's fallback and MUST NOT throw.
- **FR-010**: A drawing MUST be cached by block kind, source and theme, so the same block with the
  same theme is not drawn twice by one host.
- **FR-011**: The same document with the same plugins and theme MUST give the same block tree
  through the server host and through the browser host, for every kind both can draw.

**Sealing (stage 6) and emitting (stage 7)**

- **FR-012**: Every picture an engine returns as text MUST pass the sanitizer of ADR 0009 before
  it is emitted: one root picture element, the element and attribute allowlists, the URL rules,
  the CSS rules, the caps, and a scope that prefixes every id, reference, selector, animation name
  and font name.
- **FR-013**: A picture the sanitizer rejects MUST show the plugin's fallback; its raw text MUST
  NOT be drawn.
- **FR-014**: Emitting MUST accept only sealed trees: those made by the sanitizer, or by parsing
  the output of an engine the plugin declares trusted to give structured output (the math engine
  and the code highlighter). Passing anything else MUST fail type checking.
- **FR-015**: The scope of a picture MUST be derived from its source, theme and position, so the
  server and the browser derive the same scope for the same block.
- **FR-016**: The sanitizer MUST pass ADR 0009's hostile suite in a headless browser, through the
  real render path: for each of the 31 payloads, the raw control shows the recorded attack, and
  the sealed picture makes no request, changes no page style, sets no global and does not escape
  its root.
- **FR-017**: The sanitizer MUST accept the 20 pictures of the S0 corpus, and what it removes from
  each MUST equal an approved list kept in the repo; a difference fails the test.

**The four plugins**

- **FR-018**: The math plugin MUST typeset ```` ```math ```` blocks, `$$...$$` display math and
  `$...$` inline math, with the engine's unsafe commands left disabled, and keep the formula's
  source as its accessible text. A single `$` opens inline math only when the next character is
  not white space, and closes it only when the previous character is not white space and the
  next is not a digit, so "costs $5 and $10" stays text. With the math plugin, the repair of a
  streamed block also closes a half-typed `$` or `$$`. Without the math plugin, `$` and `$$` stay
  literal text, as in S2.
- **FR-019**: The code plugin MUST colour code fences whose language it knows, leave the text of
  the code unchanged, and render a fence with an unknown or no language as a plain code block.
  Language grammars MUST load only for languages a document uses.
- **FR-020**: The columns plugin MUST lay out a `columns` container as a row of its `column`
  children, honour a `width` given as a percentage, and apply the consumer's limits on the number
  of columns and the narrowest column.
- **FR-021**: The ink plugin MUST map each palette colour of a span, its background and `==text==`
  to the consumer's theme. No style, event attribute or class outside the palette may reach the
  page.
- **FR-022**: A consumer MUST be able to supply a theme (colours of the palette, paper and ink,
  fonts, light or dark) that every plugin of this slice reads; a plugin MUST NOT carry colours of
  its own beyond a default theme. The math plugin reads no colour: typeset math takes the
  theme's ink colour from the surrounding text.

**Fixtures, syntax record and size**

- **FR-023**: The repo MUST hold a fixture document for every block kind of this slice, written
  for this repo, and one fixture that holds them all.
- **FR-024**: Code fence info strings keep the form `language {key=value flag}`: the language
  first, then an optional attribute list where a bare key is a flag. A new ADR MUST record this,
  and the tech-debt entry on info strings MUST be closed in the same change.
- **FR-025**: A bundle test MUST show that an entry importing the core, the React renderer and the
  math plugin holds no module of Pyodide, CodeMirror, ECharts, the code highlighter or another
  plugin of this repo.
- **FR-026**: The roadmap MUST show S3 split into S3a and S3b, with each "Done when" line of S3
  assigned to one of them.

### Key Entities

- **Block kind**: a named kind of block a plugin handles; what recognises it (a fence language or
  a container kind), its body and attribute rules, where it can be drawn, its drawing and its
  fallback.
- **Resolved block**: what stage 4 makes of a block: pending, an error (kind, line, reason,
  source), a fallback (unknown language, too large, open at the end of a static document), or a
  typed description ready to draw.
- **Host**: the place that draws: the server host or the browser host. It knows which kinds it
  can draw and keeps the drawing cache.
- **Poster**: a drawn picture of a block, before sealing; cached by kind, source and theme.
- **Sealed tree**: a picture that passed the sanitizer, or the parsed output of a trusted engine;
  the only input the emitter accepts.
- **Theme**: the consumer's colours, fonts and mode that plugins read.
- **Fixture**: a document in the repo used to check that the hosts agree and that every block
  renders.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The static HTML of the all-blocks fixture, rendered through the server host with
  no script run, contains the typeset formula and the coloured code of every math and code block
  in it.
- **SC-002**: The all-blocks fixture gives the same block tree through the server host and the
  browser host.
- **SC-003**: Of the 31 hostile pictures, drawn sealed in a headless browser through the real
  render path, 0 make a request, 0 change the page's style, 0 set a global and 0 escape their
  root; drawn raw, the control shows the attacks ADR 0009 recorded.
- **SC-004**: All 20 corpus pictures are accepted, and the removed items match the approved list
  exactly.
- **SC-005**: Streaming the all-blocks fixture one character at a time calls an engine 0 times
  while the stream runs, and once per visual block after it ends.
- **SC-006**: A bundle of the core, the React renderer and the math plugin contains 0 modules of
  Pyodide, CodeMirror, ECharts, the code highlighter or another plugin.
- **SC-007**: A type test fails when the emitter is handed an unsealed tree.
- **SC-008**: Every invalid block in the error fixture renders as an error box with its kind,
  line and reason, and the document around it renders in full.
- **SC-009**: The size of the core, the React renderer and the math plugin, and of each other
  plugin, is measured and recorded beside the S2 baseline.
- **SC-010**: In the math fixture, every `$...$` and `$$...$$` formula is typeset, and every
  price written with `$` (at least 5 forms) stays text.

## Assumptions

- **Consumers**: developers rendering documents and chat answers in React, on a server, in a
  browser, or both; plugin authors (including the S3b diagram plugins) who build on the contract.
- **Hosts**: the server host is any JavaScript server render (no framework required); the
  Next.js wiring is S3b's `@playmd/next`. The browser host draws after the page runs; a consumer
  with no server gets every kind the browser can draw.
- **Engines**: the math plugin uses KaTeX and the code plugin uses Shiki, both of which drew in
  plain Node with no DOM in spike S0 (question 8) [verified]. Both give structured output that is
  parsed, not inserted (ADR 0008 rule 3). KaTeX disables `\href` and `\htmlClass` by default
  (spike S0) [verified].
- **Math syntax**: the `$` rule is Pandoc's `tex_math_dollars` rule (pandoc.org user's guide)
  [single source]. `micromark-extension-math` 3.1.0, which remark-math uses, has no such rule
  and reads "$5 and $10" as math [verified], so the plan ports it and adds the rule
  (research R2).
- **Sanitizer scope**: this slice proves the sanitizer on the 31 payloads and the existing
  20-picture corpus from Graphviz, D2 and ECharts; the engines themselves, Mermaid's corpus and
  per-engine dropped lists for new engine versions arrive with S3b.
- **Headless browser**: the hostile suite needs a real browser engine, which arrives as a test
  dependency of this slice after the supply-chain checks; it runs in `pnpm verify` or in a
  separate command that `pnpm verify` names, as the plan decides.
- **Theme**: a default light theme and a default dark theme ship with the plugins; a consumer's
  theme overrides them. Columns limits default to at most 4 columns and a narrowest column of 20%.
- **Size caps**: the math and code plugins set a size beyond which a block shows as plain source;
  the values are chosen in the plan from measurements.
- **Info strings**: the form already written in `block-format.md` stays; the ADR records why
  (agents and GitHub write ```` ```lang ````), and that fenced divs and spans keep Pandoc's form.
- **Default server host location** (ADR 0008, open question): decided in the plan.
- **Out of scope**: D2, Mermaid, Graphviz and ECharts plugins; `@playmd/next`; `apps/docs`; tier
  1 to 3 blocks (S4 on); editing; any persistence.
