# Feature Specification: Parameters, expressions and bound blocks

**Feature Branch**: `005-params-expressions` (work happens on `main`, per `AGENTS.md`)

**Created**: 2026-12-22

**Status**: Draft

**Input**: User description: "S4: parameters and expressions. Roadmap slice S4 in
docs/product/roadmap.md, with the design unchanged from docs/reference/block-format.md
(Parameters, Expressions, Bound blocks) and ADR 0003. Scope: the params, data, metric, table and
chart blocks, {{ expr }} bindings in prose, { "$": "expr" } inside JSON bodies, the expression
interpreter, bind modes live and commit, compare=baseline, a "latest wins" cache for slow
redraws, reader state in memory and the URL hash. Done when: the three S4 "Done when" lines of
the roadmap hold (the kinetic-energy example works, with ghost, difference and reload from the
URL hash; the adversarial suite passes; the first task is a one-page comparison with an existing
expression language). Out of scope: a submit action that sends values to a chat or a tool, a
frame that groups blocks into one widget, a relaxed text type, A2UI, sandboxed widgets and code
cells (S5), chat and MCP Apps (S9)."

## Context

S1 to S3 render a document: text, math, code and diagrams, drawn on a server or in the reader's
browser. Everything in it is fixed. This slice adds the product's headline: a reader changes a
number and sees what changes.

It does so without running code. A `params` block declares controls (a slider, a field, a
dropdown, a switch). Other blocks and sentences hold small formulas that use those values. The
formulas belong to a closed language that can compute and nothing else, so a document written by
an agent, or by someone the site does not know, is as safe to open as one the owner wrote
([ADR 0003](../../docs/decisions/0003-params-and-expressions-not-code.md)). The syntax is in
[block-format](../../docs/reference/block-format.md).

Two lessons of S3b shape the rules here. A limit on the length of a text did not bound the work
it caused, so limits here are on the work. And a picture drawn in the page must be checked
before it enters the page every time, which now means on every change of a slider.

## Clarifications

### Session 2026-12-22

- Q: Should S4 grow a submit action (values sent to a chat or a tool), a frame that groups
  blocks into one widget, or a freer text field, or be built on A2UI? → A: No. The design stays as
  it is in `block-format.md` and ADR 0003 (user, 2026-12-22).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A reader moves a slider and the result follows (Priority: P1)

A reader opens a document about kinetic energy. It has a slider for speed, a slider for mass, a
large number for the energy, and a sentence that mentions the speed. They drag the speed. The
number and the sentence change as they drag, the value the author chose stays visible as a ghost,
and the difference stands beside the new value.

**Why this priority**: It is the product's headline and the first "Done when" line of S4. With
only this story, a document already does something react-markdown cannot.

**Independent Test**: Open the README's example, move `speed` from 60 to 90 km/h, and read the
number, the ghost, the difference and the sentence.

**Acceptance Scenarios**:

1. **Given** the README's example, **When** it opens, **Then** `speed` shows 60 km/h, `mass`
   shows 1200 kg, and the metric reads 166.7 kJ with no difference beside it.
2. **Given** the same document, **When** the reader moves `speed` to 90, **Then** the metric reads
   375 kJ, 166.7 shows as the ghost, and the difference reads +208.3.
3. **Given** a sentence with `{{ round(speed * 2) }}`, **When** `speed` changes, **Then** the
   sentence shows the new value and the rest of the paragraph does not move or re-render.
4. **Given** a document that declares no `params`, **When** its text holds `{{ name }}`, **Then**
   it shows as written.
5. **Given** a reader who uses only a keyboard or a screen reader, **When** they reach a control,
   **Then** they can read its name, value and unit, and change it.

---

### User Story 2 - A hostile document cannot use a formula as a way in (Priority: P1)

A document from an untrusted source holds formulas written to reach the page's objects, to run
forever, or to use up memory, and values written to put markup into the page.

**Why this priority**: These blocks run on open for every source, with no prompt (ADR 0004), so the
language has to be closed by construction. It is the second "Done when" line of S4.

**Independent Test**: Run the adversarial set of formulas, declarations, data and URL values, and
check that each gives an error value or a refusal, that nothing outside the document changes, and
that the page stays usable.

**Acceptance Scenarios**:

1. **Given** formulas that name `constructor`, `__proto__`, `prototype`, `window`, `globalThis` or
   `document`, directly or through a parameter, a data column or a string, **When** they are
   evaluated, **Then** each gives an error value and none reaches an object of the page.
2. **Given** a formula that would take more steps than the limit, **When** it is evaluated,
   **Then** it stops at the limit and shows an error value.
3. **Given** a formula that asks for an array longer than the limit (`range(1000000000)`), **When**
   it is evaluated, **Then** it shows an error value and the array is never made.
4. **Given** a document with thousands of formulas, each just under the limit, **When** a slider
   moves, **Then** the page stays usable: the total work of one change is bounded too.
5. **Given** a value or a data cell that holds `<img onerror>`, `{{ ... }}` or markdown, **When** it
   is shown, **Then** it shows as plain text and is not evaluated again.

---

### User Story 3 - Charts and tables follow the parameters (Priority: P1)

An author writes a chart of exponential decay and a loan table, both driven by a `rate` slider, and
a small CSV of measurements that a formula sums. A reader moves the slider and the curve and the
rows change; the curve for the author's rate stays as a faint line behind.

**Why this priority**: A single number shows one point; most explanations need the shape of a
curve. It needs the language of story 1, so it comes after it.

**Independent Test**: Render the chart, table and data example of the fixture, change `rate`, and
compare the drawn points and cells with values computed by hand.

**Acceptance Scenarios**:

1. **Given** a `chart` whose series is `exp(-rate * range(50))`, **When** `rate` changes, **Then** the
   curve shows the new 50 points, and with `compare=baseline` the curve at the default `rate`
   stays as a faint series.
2. **Given** a `data` block named `sales` with columns `year` and `revenue`, **When** a formula sums
   the revenue of one year, **Then** the result equals the sum by hand.
3. **Given** a `table` whose rows hold formulas, **When** a parameter changes, **Then** the cells
   show the new values, and with `compare=baseline` a changed cell also shows its value at the
   defaults.
4. **Given** a chart redrawn while the reader drags, **When** each new picture arrives, **Then** it
   passed the same check as any other engine picture (ADR 0009), and the page around it does not
   jump.

---

### User Story 4 - A link opens the document as the reader left it (Priority: P2)

A reader finds an interesting setting, copies the address and sends it to a colleague. The
colleague opens it and sees the same values. Neither of them has changed the document.

**Why this priority**: It is part of the first "Done when" line, but the page is already useful
without it.

**Independent Test**: Set two parameters, reload the page from its address, and check the values,
the results and the document's source.

**Acceptance Scenarios**:

1. **Given** a page where the reader set `speed` to 90, **When** the page is reloaded from its
   address, **Then** `speed` is 90, and the metric, ghost and difference match.
2. **Given** an address whose value is out of range, of the wrong type, or names no parameter,
   **When** the page opens, **Then** that value is ignored, the default is used, and nothing
   breaks.
3. **Given** a reader who dragged a slider many times, **When** they press Back, **Then** they leave
   the page as they would have without touching the slider.
4. **Given** an address that already points to a heading, **When** a parameter changes, **Then** the
   link to the heading still works.

---

### User Story 5 - The page arrives with its results already in it (Priority: P2)

A reader on a slow connection, a search engine, or someone with scripts off opens the page. The
numbers, tables and curves at the author's defaults are already there.

**Why this priority**: It keeps the promise of S3 (posters in the server's HTML) for the new blocks.

**Independent Test**: Fetch the docs page with scripts off and check it for the metric, the table,
the curve and the sentence at the defaults; then open it in a browser and check the console.

**Acceptance Scenarios**:

1. **Given** a page rendered on a server, **When** its HTML is read before any script runs, **Then**
   it holds every control at its default and every bound value, table and chart at the defaults.
2. **Given** the same page in a browser, **When** it becomes interactive, **Then** there is no
   hydration error, also when the address carries other values.
3. **Given** a page whose blocks are only `params` and `metric`, **When** it loads, **Then** it
   carries no chart engine; and a page with a chart loads the engine only when a chart must be
   redrawn.

---

### User Story 6 - Slow blocks do not make the slider stick (Priority: P2)

A document has a heavy chart. While the reader drags, the slider keeps up with the hand, and the
chart ends on the picture for where the slider stopped, never on an older one.

**Why this priority**: Without it, story 3 is unpleasant on real documents; with it, S5's code cells
can depend on parameters too.

**Independent Test**: Bind a block to a test engine that takes 500 ms, move the slider quickly
through many values, and count the draws and check the last picture.

**Acceptance Scenarios**:

1. **Given** a block with `bind=commit`, **When** the reader drags, **Then** it does not change until
   they let go, and then it changes once.
2. **Given** a block with `bind=live` whose redraw is slow, **When** the reader moves through 20
   values faster than it can draw, **Then** older redraws are dropped, and the picture that stays is
   the one for the last value.
3. **Given** a value the block was already drawn for, **When** the reader returns to it, **Then** the
   picture appears without a new draw.

---

### User Story 7 - A document that is still arriving stays calm (Priority: P2)

A chat answer with sliders and formulas streams in. Half-written blocks never show an error, and
nothing is computed or drawn before the answer is complete.

**Why this priority**: Rule 3 of `AGENTS.md` holds in every slice; agents are the most likely authors
of these blocks.

**Independent Test**: Stream the fixture one character at a time, count evaluations and draws, and
look for error boxes on the way.

**Acceptance Scenarios**:

1. **Given** the fixture streamed one character at a time, **When** any part of it is shown,
   **Then** there is no error box, no evaluation and no draw until the stream is done.
2. **Given** a formula that uses a parameter declared later in the document, **When** the stream ends,
   **Then** it resolves; and one that uses a name never declared shows an error naming it.

---

### Edge Cases

- **A `params` block that is wrong** (not JSON, an unknown type, `min` above `max`, a default out of
  range, an empty `select`): an error box naming the parameter and the field; formulas that use its
  parameters show an error value naming the missing parameter.
- **Two declarations with one name**, across `params` and `data` blocks: the second one shows an
  error box naming both places; the first one keeps working.
- **A name that is reserved** (a function of the language, or `__proto__`, `constructor`,
  `prototype`): an error box.
- **A formula that does not parse, names something unknown, or mixes types** (`"a" * 2`): an error
  value where the result would stand, with the reason; the rest of the block and page render.
- **A result that is not a finite number** (`1 / 0`, `log(-1)`): an error value, never `NaN` or
  `Infinity` in the page.
- **Arrays of different lengths** in one operation: an error value naming both lengths.
- **An empty data block, a missing column, a cell that is not a number** in a sum: an error value that
  names the column and the row.
- **`{ "$": ... }` with other keys beside it, or whose value is not a string**: an error box naming
  the place in the body.
- **`{{` inside code, math, a link's address or an attribute**: never evaluated.
- **`\{{`** in a document with `params`: a literal `{{`.
- **`{{ ... }}` never closed in a paragraph**: shows as written.
- **A formula nested thousands of levels deep, or a megabyte long**: an error value, not a crash.
- **Two documents on one page that both declare `speed`** (two chat messages): each keeps its own
  value.
- **A document edited or replaced while the reader has moved a slider**: a parameter that still
  exists and still allows the value keeps it; any other takes its default.
- **`compare=` or `bind=` with an unknown value, or an attribute a block does not take**: an error
  box naming it.
- **A chart body with a key the chart engine refuses** (`image`, `graphic`, an outside URL), also when
  a formula produces it: refused as in S3b.
- **`{{ ... }}` in a document that is still arriving**: shows as written, and becomes its value once the
  document is complete.
- **A page whose consumer did not pass the plugin**: the blocks show as plain code and `{{` as text.

## Requirements *(mandatory)*

### Functional Requirements

**Before the interpreter**

- **FR-001**: Before any interpreter is written, a one-page comparison MUST weigh at least JSONLogic,
  CEL and a jsep-based evaluator against ADR 0003's requirements (closed set of functions, a limit
  on steps, no access to the host, readable by a person), and record the choice. If one meets them
  all, it is used instead of a new one.

**Parameters**

- **FR-002**: A `params` block MUST declare one or more named parameters of the types `range`,
  `number`, `select`, `toggle` and `text`, with the fields `block-format.md` lists, and show one
  control per parameter with its name, current value and unit.
- **FR-003**: A `text` value MUST hold only letters, digits, underscore, space, dot and hyphen, at most
  64 characters. Every value, whatever its source, MUST be checked against its declaration, and one
  that fails MUST NOT become the parameter's value.
- **FR-004**: Every control MUST be usable by keyboard alone and expose its name, value and unit to
  assistive technology.
- **FR-005**: Parameters MUST be visible to the whole document they are declared in, before and after
  their block, and to no other document on the page.
- **FR-006**: A name MUST be unique in a document across parameters and data blocks, and MUST NOT be a
  function of the language or a name reserved by the host language.

**The language**

- **FR-007**: A formula MUST be able to use numbers, strings, booleans and arrays; the operators and
  the functions listed in `block-format.md`; parameters; and `data` blocks by name. It MUST NOT be
  able to assign, loop, define a function, or name anything else.
- **FR-008**: Arithmetic, comparisons, logic (`&& || !`) and the number functions MUST apply element
  by element when an operand is an array, so that `exp(-rate * range(50))` gives 50 numbers and a
  filter can join two conditions.
- **FR-009**: No part of a document MUST ever be run as code by the host (rule 2 of `AGENTS.md`), and
  only one place in the repo evaluates formulas (ADR 0003).
- **FR-010**: Evaluation steps, array length, and the length and nesting of a formula MUST each have a
  named limit, set from measurements. Passing one gives an error value, never a hang, a throw or a
  crash.
- **FR-011**: The work of one change across the whole document MUST be bounded as well. What does not
  fit in the bound shows an error value that says so.
- **FR-012**: A failed formula MUST show an error value in its own place, with a reason a reader can
  get to, and MUST NOT affect any other block. A result that is not finite is a failure.
- **FR-013**: The same formula with the same values MUST give the same shown text on a server and in
  any browser, whatever the reader's language settings.

**Where formulas appear**

- **FR-014**: In a document that declares at least one parameter, `{{ formula }}` in prose MUST show its
  result; in any other document `{{` MUST stay literal. `\{{` is a literal `{{` in the first case.
  Code, math, link addresses and attributes are never evaluated.
- **FR-015**: `{ "$": "formula" }` MUST be accepted wherever a value may stand in the body of a `metric`,
  `table` or `chart`.
- **FR-016**: A result MUST enter the page as text or as checked data, never as markup, markdown or
  another formula.
- **FR-017**: A `metric` MUST show its label, value and unit. A number the formula did not round itself
  MUST be shown rounded to four significant digits, but never to fewer than its whole digits:
  166.666… reads 166.7, 0.012345 reads 0.01235, and 1234567.8 reads 1,234,568. Thousands are
  grouped from five digits on, so a year reads 2024. The same rules hold in prose, tables and
  differences.
- **FR-018**: A `data` block MUST hold CSV or JSON under a `name`, and show nothing in the page unless it
  is wrong, in which case it shows an error box.
- **FR-019**: A `table` MUST show columns and rows given in its body, by formulas, or from a `data`
  block.
- **FR-020**: A `chart` MUST take the same option format and refuse the same keys as the static
  `echarts` block, checked after its formulas are evaluated, and every picture, first or redrawn,
  MUST pass the SVG sanitizer before it enters the page.

**Reacting to change**

- **FR-021**: A change of a parameter MUST re-evaluate only what depends on it.
- **FR-022**: `metric`, `table` and `chart` MUST accept `bind=live` (default: follows while the reader
  moves the control) and `bind=commit` (changes once, when the reader lets go or confirms). Prose
  follows live.
- **FR-023**: When a newer change arrives before a redraw is finished, the older redraw's result MUST
  NOT appear. Results already drawn MUST be reused when the reader returns to the same values, up to
  a fixed number.
- **FR-024**: `compare=baseline` MUST show, beside the live value, the value at the declared defaults as
  a ghost: for a metric the default and the signed difference, for a table the default in each
  changed cell, for a chart a faint series. When the values equal the defaults, no ghost or
  difference shows.

**Reader state**

- **FR-025**: The reader's values MUST live in memory and, where the consumer switches it on, in the
  URL hash; never in the document, in cookies or in the browser's storage (rule 6 of `AGENTS.md`).
- **FR-026**: With the hash on, opening the address MUST restore the values that pass FR-003 and ignore
  the rest. Only values that differ from their defaults are written. Writing MUST NOT add an entry
  to the browser's history or remove other content of the hash.
- **FR-027**: When a page holds more than one document, the consumer MUST be able to give each its own
  key in the hash.

**Server, streaming, cost**

- **FR-028**: On a server, the HTML MUST hold every control, bound value, table and chart at the
  defaults. In the browser the page MUST become interactive with no hydration error, and then apply
  the values of the address.
- **FR-029**: Nothing MUST be evaluated or drawn while the document is still arriving, and no error may
  show before it is complete (rule 3 of `AGENTS.md`).
- **FR-030**: A page without a `chart` MUST NOT carry the chart engine, and a page with one MUST load it
  only when a chart must be drawn in the browser.
- **FR-031**: A page that does not use these blocks MUST keep its output and its initial size of S3b;
  the size and render cost of a page that does MUST be recorded beside the earlier slices'.

**Records**

- **FR-032**: `block-format.md` MUST state the language as built, with the signatures of `col` and
  `where` and the limits, and `docs/product/playmd.md`'s open question on `{{` in prose MUST be
  closed.
- **FR-033**: The docs app MUST show every block of this slice, and its test MUST cover the first "Done
  when" line in a real browser.

### Key Entities

- **Parameter**: a named value a reader can change. It has a type, the limits of its type, a default,
  and optionally a unit.
- **Reader state**: the current values of one document's parameters, on one page, for one reader. It
  starts at the defaults, may be restored from the address, and is never part of the document.
- **Formula**: a short text in the closed language that gives a value from parameters and data. It
  belongs to a place: a sentence, or a value in a body.
- **Error value**: what a formula gives when it fails: a mark in the page with a reason.
- **Data set**: named rows from CSV or JSON that formulas read. Fixed for the life of the document.
- **Bound block**: a metric, table or chart whose content depends on formulas, with its bind mode and
  whether it shows the baseline.
- **Baseline**: the results of the same formulas at the declared defaults.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In the README's example, moving `speed` from 60 to 90 shows 375 kJ, the ghost 166.7 and
  the difference +208.3; reloading from the address shows the same three values.
- **SC-002**: Every case of the adversarial set ends in an error value or a refusal: 0 reach an object
  of the page, 0 change anything outside the document, 0 throw.
- **SC-003**: No document of the adversarial set keeps the page from responding for more than 1 second,
  on open or on a change, on the development machine.
- **SC-004**: On the fixture document, a reader sees a metric and a sentence follow the slider within
  100 ms of a move, in 95% of moves.
- **SC-005**: After 20 quick moves over a block that takes 500 ms to draw, the picture that stays is the
  one for the last value in 100% of runs, and with `bind=commit` it was drawn once.
- **SC-006**: Fetched with scripts off, the docs page shows 100% of the controls, bound values, tables and
  charts at their defaults; in a browser it gives 0 hydration errors, with and without values in the
  address.
- **SC-007**: Streamed one character at a time, the fixture gives 0 evaluations, 0 draws and 0 error
  boxes before its end, and the same page as the whole document after it.
- **SC-008**: 100% of the values in the fixture's metrics, tables and charts equal values computed
  independently of the product.
- **SC-009**: A page that uses none of these blocks has the same output as at the end of S3b, and its
  initial size grows by no more than 1%.
- **SC-010**: Every task of story 1 can be done with a keyboard alone.
- **SC-011**: The comparison of FR-001 is recorded before the first line of an interpreter is written.

## Assumptions

- **The design is settled**: ADR 0003 is marked "proposed", and the user kept it unchanged on
  2026-12-22. The plan names it in its Constitution Check.
- **The whitelist of functions** is the one in `block-format.md`: `min max abs round floor ceil sqrt pow
  log exp sum mean range len col where`. Trigonometric functions stay out of this slice; adding one
  later is a small, compatible change.
- **`col` and `where`**: `col(data, "name")` gives a column as an array, and `where(array, condition)`
  keeps the items whose condition holds, so the revenue of one year is
  `sum(where(col(sales, "revenue"), col(sales, "year") == 2024))`. The plan may change the
  signatures if the comparison of FR-001 suggests better ones.
- **While streaming, everything waits**, controls included. S9 wants a slider that works as soon as
  its fence closes; relaxing the wait is S9's decision, since rule 3 today counts every block of a
  running stream as incomplete.
- **The URL hash is off until the consumer turns it on**, because a chat page or an Electron app may
  not own its address. The docs app turns it on.
- **A parameter's label is its name**, as `block-format.md` has no label field.
- **Numbers show in one fixed format** (a comma for thousands from five digits on, a point for
  decimals) for every reader. A consumer's own number format can come later as an option.
- **No named results**: a formula cannot use another block's result. An author repeats the formula.
- **Values in code cells** (`{{n}}` inside a `python` block) arrive with code cells in S5; this slice
  only keeps the rule that makes them safe (FR-003).
- **Out of scope** (user, 2026-12-22, and the roadmap): a submit action, a frame around a group of
  blocks, a freer `text` type, A2UI, widgets and code cells (S5), the chat demo and MCP Apps (S9).
- **Consumers** adapt through plugins and options; nothing here depends on the tests of any of them
  (ADR 0006).
