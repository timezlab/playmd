# Feature Specification: Diagram plugins, the Next.js wiring and the docs app

**Feature Branch**: `004-diagram-plugins` (work happens on `main`, per `AGENTS.md`)

**Created**: 2026-12-10

**Status**: Draft

**Input**: User description: "S3b: diagram plugins, @playmd/next and apps/docs. Roadmap slice
S3b in docs/product/roadmap.md, on top of S3a's plugin contract, hosts and sealer (spec 003).
Scope: (1) first, close the tech-debt entry "Every page ships the SVG sanitizer": the SVG sealer
(css-tree) loads only when the first SVG poster is sealed, so a page whose plugins draw no SVG
does not ship it, measured against bundle-baseline.md; (2) plugins for D2, Mermaid, Graphviz and
ECharts on the S3a contract, each drawing SVG that enters the page only through sanitizeSvg (ADR
0009), each with a fixture written in this repo and the where/fallback rules of ARCHITECTURE.md
(Mermaid browser-only, D2 server preferred, Graphviz and ECharts both); (3) @playmd/next wires
createServerHost into Server Components and adds only the Next.js wiring; (4) apps/docs renders
one document with every visual block, and the HTML that arrives before hydration already holds
the posters. Done when: the roadmap S3b "Done when" lines hold (apps/docs pre-hydration HTML
holds every poster; on a server host Mermaid returns its fallback and the HTML shows its
source), the bundle test still passes with each diagram engine kept out of pages that do not use
it, and sizes and draw times are recorded beside S3a's. Out of scope: parameters and expressions
(S4), migrating the learning app, changing the KaTeX size cap (kept at 20,000)."

## Context

S3a (spec 003) gave plugins their contract, drew math and code through a server or a browser
host, and built the gate every engine picture passes before it reaches a page (`sanitizeSvg`,
ADR 0009). No plugin of S3a draws an SVG yet, so that gate has only been tested on a recorded
corpus and on hostile payloads.

This slice adds the four diagram engines a document author asked for in the roadmap: D2,
Mermaid, Graphviz (`dot`) and ECharts. Each turns text from the document into an SVG, so each is
the first real user of the sealer. It also adds the two pieces a Next.js site needs to use
playmd: a package that wires the server host into Server Components, and a docs app that renders
one document with every visual block, which is the roadmap's end-to-end check.

One debt comes first. At the end of S3a, every page that renders markdown carries the SVG
sanitizer's CSS parser, about 300 KB before minification, even when nothing on the page draws an
SVG (`docs/tech-debt.md`, "Every page ships the SVG sanitizer"; trigger: S3b starts).

What the spike found (spike S0, questions 4 and 8) shapes the rules here:

- Graphviz, D2 and ECharts drew in plain Node and in a Next.js Server Component; Mermaid did not
  (`document is not defined`).
- D2 in a browser costs about 17 MB (script and wasm) and a worker.
- Graphviz copies `URL="javascript:..."` into a link, and D2 keeps an outside icon URL; the
  sanitizer drops both.

## Clarifications

### Session 2026-12-10

- Q: How is the KaTeX size cap handled? → A: Kept at 20,000 characters (S3a's recommendation,
  confirmed by the user).
- Q: When is the "every page ships the SVG sanitizer" debt fixed? → A: First, before the diagram
  plugins (user, 2026-12-10).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A page with no diagram ships no SVG sanitizer (Priority: P1)

A consumer renders chat answers and documents with plain markdown, math and code. Their page
should not carry the code that cleans diagram pictures, because nothing on it draws one.

**Why this priority**: It is a known regression of S3a, logged with S3b as its trigger, and the
diagram plugins below would otherwise grow it further. Fixing it first keeps the "pay for what
you use" goal true while four heavy engines arrive.

**Independent Test**: Build a page that imports only the renderer, and one that imports the
renderer and the math plugin; check that neither initial bundle holds the SVG sanitizer, and that
a page that draws one SVG still seals it.

**Acceptance Scenarios**:

1. **Given** a page that imports only the markdown renderer, **When** its bundle is built,
   **Then** the code that loads first holds no module of the SVG sanitizer's CSS parser.
2. **Given** a page with a plugin that draws an SVG, **When** the first SVG block is drawn,
   **Then** it is sealed by the same sanitizer as in S3a, and the hostile suite and corpus of
   S3a still pass unchanged.
3. **Given** a page with math and code only, **When** it renders, **Then** its output is the same
   as at the end of S3a, byte for byte.

---

### User Story 2 - Diagrams arrive drawn (Priority: P1)

An author writes a diagram as text in a fenced block (```` ```d2 ````, ```` ```dot ````,
```` ```echarts ````, ```` ```mermaid ````). A reader sees the picture. Where the site renders on a
server, the picture is already in the page that arrives, for every engine that can draw there.

**Why this priority**: Diagrams are the reason for the S3 slice in the roadmap, and the posters in
the server HTML are its first "Done when" line.

**Independent Test**: Render the diagram fixture through a server host and check the HTML for a
sealed picture per D2, Graphviz and ECharts block, and for Mermaid's source in its fallback box.

**Acceptance Scenarios**:

1. **Given** a ```` ```dot ```` block, a ```` ```d2 ```` block and an ```` ```echarts ```` block,
   **When** the page is rendered on a server host, **Then** the HTML holds one picture for each,
   with its labels as selectable text, before any script runs.
2. **Given** a ```` ```mermaid ```` block, **When** the page is rendered on a server host, **Then**
   the HTML shows the block's source in a box, and the browser draws the picture after
   hydration.
3. **Given** the same diagram fixture, **When** it is rendered through a server host and through
   a browser host, **Then** every block that both can draw gives the same picture, scopes
   included.
4. **Given** two diagrams of the same engine on one page, **When** both are drawn, **Then**
   neither one's styles, ids or animations change the other or the page around them.

---

### User Story 3 - A hostile diagram cannot attack the page (Priority: P1)

A document from an untrusted source holds diagrams written to attack the reader: links to
`javascript:`, outside images and fonts, styles aimed at the page, and labels that hold markup.

**Why this priority**: Engine output is made from document text, so each new engine is a new way
in (rule 2 of `AGENTS.md`, ADR 0009). The sealer exists; this story proves it holds for each real
engine.

**Independent Test**: Feed each engine the hostile inputs of the fixture, draw them in a real
browser, hover and click every element, and count requests to a test server and changes to the
page.

**Acceptance Scenarios**:

1. **Given** a Graphviz node with `URL="javascript:alert(1)"`, **When** it is drawn and clicked,
   **Then** nothing runs and no request leaves the page.
2. **Given** a D2 shape with an outside `icon` URL, **When** it is drawn, **Then** no request
   leaves the page, and the dropped icon is listed in the sealer's report.
3. **Given** labels that hold `<script>`, `<img onerror>` or a `<style>` aimed at `body`, in any
   engine, **When** they are drawn, **Then** they show as text and change nothing outside the
   picture.
4. **Given** a new engine version, **When** its corpus of real outputs is drawn again, **Then**
   the list of what the sealer drops still equals the approved list, or the test fails and names
   the difference.

---

### User Story 4 - A Next.js site uses playmd with one import (Priority: P2)

A developer of a Next.js site wants server-rendered posters without writing their own host
wiring.

**Why this priority**: It is how most consumers in the roadmap will use S3, but it is thin
wiring over S3a's server host, so it comes after the engines.

**Independent Test**: In a Next.js app, render a Server Component that uses the package with the
diagram fixture, and check the built page's HTML and its client bundle.

**Acceptance Scenarios**:

1. **Given** a Server Component that renders markdown through the package, **When** the page is
   built, **Then** its HTML holds the posters, and no diagram engine is in the client bundle.
2. **Given** the same package, **When** a block can only be drawn in the browser (Mermaid),
   **Then** the client draws it after hydration, with no hydration mismatch.
3. **Given** the package's source, **When** it is checked, **Then** it draws nothing itself and
   holds no logic that core or the React package already holds (ADR 0006: no consumer-specific
   behaviour).

---

### User Story 5 - One docs page shows every visual block (Priority: P2)

A maintainer opens the docs app and sees one document with every visual block of S3 drawn, as a
reader of a playmd site would.

**Why this priority**: It is the roadmap's first "Done when" line for S3b and the end-to-end test
of the whole slice, but it adds no new behaviour of its own.

**Independent Test**: Build the docs app, fetch the page's HTML without running scripts, and
check it for every poster.

**Acceptance Scenarios**:

1. **Given** the docs app built for production, **When** the page with every visual block is
   fetched with scripts off, **Then** its HTML holds the typeset math, the coloured code, the
   columns, the ink colours, and the D2, Graphviz and ECharts pictures, and Mermaid's source in
   its box.
2. **Given** the same page in a browser, **When** it hydrates, **Then** the Mermaid picture
   replaces its box, and the console shows no hydration error.

---

### User Story 6 - Each engine stays out of pages that do not use it (Priority: P3)

A consumer who uses only Graphviz should not ship D2's 17 MB, Mermaid or ECharts.

**Why this priority**: It extends S3a's bundle test to the four heaviest engines of the project.

**Independent Test**: Build one page per diagram plugin and check each one's code against the
other engines.

**Acceptance Scenarios**:

1. **Given** a page that imports one diagram plugin, **When** its bundle is built, **Then** it
   holds no module of the other three engines.
2. **Given** a page that imports the Mermaid or D2 plugin, **When** it loads, **Then** that engine
   is fetched only when the first block of its kind is drawn in the browser, not up front.

---

### Edge Cases

- **A diagram that does not parse** (a D2 syntax error, an unclosed `dot` graph, an ECharts body
  that is not JSON): an error box with the kind, the document line when the engine gives one, and
  the engine's reason; the rest of the document renders (FR-007 of spec 003).
- **An engine that throws, hangs or runs out of memory** on a pathological input: the block shows
  its fallback after a time limit; the page and the other blocks are not affected.
- **A diagram over the size cap**: its source shows in a box, and the engine is never called.
- **A diagram still streaming**: nothing draws until the fence is closed and the stream is done
  (rule 3).
- **An ECharts body that holds a function or a JavaScript expression** (`"formatter": "function
  ..."`): it stays a string; nothing is evaluated.
- **Mermaid labels drawn as HTML inside the SVG** (`foreignObject`): the sanitizer drops that
  element (ADR 0009), so the plugin must draw its labels as SVG text, or labels would vanish.
- **An engine that emits a picture the sanitizer rejects as a whole** (no single `svg` root,
  too deep): the fallback, with the reason in the error report, not an empty box.
- **D2 drawn in a browser** where it is too heavy for the page: see FR-012.
- **A page with many diagrams of one engine**: the engine loads once, and identical blocks are
  drawn once (the host cache of spec 003).
- **Unknown attributes on a diagram fence** (```` ```dot {layout=neato} ````): an error box naming
  the attribute, unless the plugin documents it.

## Requirements *(mandatory)*

### Functional Requirements

**The sealer loads on demand**

- **FR-001**: A page whose plugins draw no SVG MUST NOT ship the SVG sanitizer's CSS parser in the
  code it loads first.
- **FR-002**: The first SVG poster on a page MUST load the sanitizer, then seal the poster with the
  same rules as in S3a. A poster MUST NOT reach the page before it is sealed, and a failure to
  load the sanitizer MUST show the block's fallback, never the raw picture.
- **FR-003**: The tech-debt entry "Every page ships the SVG sanitizer" MUST be closed in the same
  change, with the new sizes recorded beside S3a's.
- **FR-004**: The output for math, code, columns and ink MUST stay byte for byte what S3a gives.
  Any change to the core's public functions that this needs MUST be listed in the contract, with
  the reason.

**Diagram plugins**

- **FR-005**: There MUST be one plugin per engine: D2 (```` ```d2 ````), Graphviz (```` ```dot
  ````), ECharts (```` ```echarts ````) and Mermaid (```` ```mermaid ````). A consumer installs and
  passes only the ones it uses.
- **FR-006**: Each plugin MUST declare where it can draw: Graphviz and ECharts on both sides,
  Mermaid in the browser only, D2 as decided in FR-012. On a side where it cannot draw, the block
  MUST show its source in a box, already in the server HTML.
- **FR-007**: Every picture a diagram plugin draws MUST enter the page only through the SVG
  sanitizer (ADR 0009, rule 2 of `AGENTS.md`). No plugin may mark an engine's SVG as trusted.
- **FR-008**: A block that does not parse MUST show an error box with its kind, the document line
  when the engine reports one, and the engine's reason. An engine that throws or does not finish
  within a time limit MUST show the fallback. Nothing a document holds may throw out of the
  render.
- **FR-009**: Each plugin MUST have a size cap on its source, set from measured draw times, and a
  block over it MUST show its source without calling the engine.
- **FR-010**: An ECharts body MUST be JSON. Nothing in it is evaluated: a function written as a
  string stays a string, and an option that would make the engine fetch or run something (an
  image URL, a rich-text callback) MUST be refused or dropped.
- **FR-011**: Mermaid MUST draw its labels in a form the sanitizer keeps (SVG text), so a
  sanitized Mermaid picture shows every label.
- **FR-012**: D2 draws on both sides, the server preferred (ARCHITECTURE.md, "Where a kind
  draws"). In a browser it runs off the page's main thread and loads its engine (about 17 MB)
  only when the first D2 block that the server did not draw is shown. A consumer MUST be able to
  limit D2 to the server through the plugin's options, so that a browser shows its source in a
  box and never fetches the engine.
- **FR-013**: Each plugin's colours and fonts MUST come from the consumer's theme (spec 003,
  FR-022), so the same block changes with a light or dark theme and carries no colour of its own
  beyond the default theme. One exception: D2 lays out text with the font it measures and takes
  fonts only as font files, so D2 keeps its own font unless the consumer passes font files in
  the plugin's options (plan, Deviations).
- **FR-014**: Each diagram fence MUST read its info string per ADR 0010. The attributes each kind
  accepts MUST be written into `docs/reference/block-format.md`; an attribute a kind does not
  accept MUST show an error box naming it.
- **FR-015**: Each engine's heavy code MUST load only when the first block of its kind is drawn,
  and only once per page.

**Corpus and hostile suite**

- **FR-016**: Each engine MUST have a corpus of real outputs, drawn from fixtures written in this
  repo, with an approved list of what the sealer drops. Mermaid's corpus MUST be drawn in a real
  browser, as it cannot draw on a server.
- **FR-017**: Each engine MUST have hostile inputs in its fixture (outside links and images,
  `javascript:` URLs, markup and styles in labels), drawn, hovered and clicked in a headless
  browser with 0 requests to a test server and no change outside the picture.

**Next.js and the docs app**

- **FR-018**: A Next.js package MUST let a Server Component render markdown with a server host and
  a theme in one import, and MUST hold only Next.js wiring: no drawing, no sealing, no rule that
  core or the React package already holds.
- **FR-019**: With that package, no diagram engine may reach the client bundle of a page that draws
  every diagram on the server, and Mermaid MUST load in the client only on a page that has a
  Mermaid block.
- **FR-020**: A docs app MUST render one document that holds every visual block of S3 (math, code,
  columns, ink, D2, Graphviz, ECharts, Mermaid). Its production HTML, fetched with scripts off,
  MUST hold every poster that a server can draw, and Mermaid's source in its box.
- **FR-021**: The docs app MUST hydrate that page with no hydration error, and the browser MUST then
  draw the Mermaid block.
- **FR-022**: The docs app is private and MUST NOT become a dependency of any package (rule 8 of
  `AGENTS.md`).

**Records**

- **FR-023**: Each new fixture MUST be written for this repo (spec 003, FR-023).
- **FR-024**: The bundle sizes of one page per diagram plugin, and each engine's draw time for the
  sizes used to set its cap, MUST be recorded beside S3a's.
- **FR-025**: Every new dependency MUST pass the supply-chain checks of
  `.claude/rules/common/security.md`, and every licence that needs a human look (the spike named
  `elkjs`, `EPL-2.0 OR GPL-3.0-or-later`, via Mermaid) MUST be listed in the spec's plan with its
  decision or its deferral to S10.

### Key Entities

- **Diagram plugin**: one engine's plugin. Holds the fence language it reads, where it can draw,
  its size cap, the attributes it accepts, and how it loads its engine.
- **Diagram fixture**: a document written for this repo with valid diagrams, broken ones and
  hostile ones, per engine.
- **Engine corpus**: real SVG outputs of one engine, drawn from its fixture, with the approved list
  of what the sealer drops from each.
- **Next.js wiring**: the package that gives a Server Component a server host and a theme; it
  owns no rendering rule.
- **Docs page**: the one document of the docs app that holds every visual block.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A page that renders markdown with no SVG-drawing plugin holds 0 modules of the SVG
  sanitizer's CSS parser in the code it loads first, its output is unchanged, and the size it
  saves against S3a's 801,830 bytes is recorded.
- **SC-002**: In the docs app's production HTML, fetched with scripts off, 100% of the blocks a
  server can draw show their picture, and the Mermaid block shows its source.
- **SC-003**: In a headless browser, the hostile inputs of every engine cause 0 requests to a test
  server and 0 changes to the page outside their picture, after a hover and a click on every
  element.
- **SC-004**: Each engine's corpus is accepted in full, and what the sealer drops equals the
  approved list exactly.
- **SC-005**: A page built with one diagram plugin holds 0 modules of the other three engines,
  and a page that draws every diagram on the server holds 0 modules of D2, Graphviz or ECharts in
  its client code.
- **SC-006**: The same diagram fixture gives identical pictures, scopes included, through the
  server and the browser host for every engine that draws on both.
  *Exception, accepted by the user on 2026-12-11:* ECharts sizes text from measured widths,
  which Node estimates and a browser measures, so its boxes differ by a few pixels. Its pictures
  must match in everything but numbers: the same elements, attributes and words in the same
  order (`docs/tech-debt.md`).
- **SC-007**: The docs page hydrates with 0 hydration errors, and the Mermaid picture appears
  after hydration.
- **SC-008**: Every broken diagram in the fixture shows an error box with its kind and reason, and
  the document around it renders in full; a pathological input ends in its fallback within the
  time limit.
- **SC-009**: The sizes and draw times of FR-024 are recorded, and the tech-debt entry on the
  sanitizer is closed.

## Assumptions

- **Engines and versions** start from those the spike tested: `@d2lang/d2` 0.3.0, `@viz-js/viz`
  3.31.0, `echarts` 6.1.0 (SVG server rendering) and `mermaid` 12.4.1, each re-checked against the
  supply-chain rules at install, and a newer version taken only if it passes them.
- **Diagram attributes**: S3b accepts no attributes on diagram fences unless the plan names one a
  fixture needs; layout options, themes and sizes come from the plugin's options and the
  consumer's theme, not from the document.
- **The docs app** is a minimal Next.js app: the page with every block, and what a test needs.
  The public docs site, a playground and migration guides are S10.
- **ECharts here** is the static `echarts` kind: a fixed option drawn once. The bindable `chart`
  kind of `block-format.md` is S4.
- **Electron**: the hosts of S3a already work in Electron's renderer; whether Electron's main
  process acts as a server host stays open (ADR 0008).
- **Licences**: a licence that needs a human look is recorded and, unless the plan finds a reason
  otherwise, deferred to the licence decision of S10 (product doc, open question 1).
- **The learning app** migrates after S3 as a separate task; nothing here depends on its tests
  (ADR 0006).
- **The KaTeX size cap** stays at 20,000 characters.
