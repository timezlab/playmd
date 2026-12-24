# Research: Parameters, expressions and bound blocks

Phase 0 of [plan.md](plan.md). Each decision names what was read and how far it was checked, with
the labels of `AGENTS.md`. Registry dates, OSV results and probes are from 2026-12-22, on Node
24.23.0.

## R1. No existing expression language fits (FR-001, SC-011)

**Decision.** Write a small interpreter in `packages/plugin-params/src/expression/`: a tokenizer, a
precedence parser and a tree walker, with no dependency.

**What a language must do** (ADR 0003 and the spec): a person can read it; only the whitelist can be
named; steps and array length are limited while it runs; no access to the host's objects;
arithmetic applies element by element.

**What was compared.** Each package was installed in a scratch folder with `--ignore-scripts`,
its source searched for `new Function`, and the same formulas run through it [verified]:

| Package (license) | `0.5 * mass * pow(speed / 3.6, 2) / 1000` | `exp(-rate * range(50))` | Host access | Bound on work while running | Verdict |
|---|---|---|---|---|---|
| `json-logic-engine` 5.0.10 (MIT) | right, but written as a JSON tree of 6 objects | no; `map` with `{ "var": "" }` | none found: `var: "constructor"` gives null | none: 13 M steps from four nested `reduce` in 723 ms | fails "readable" and "limit" |
| `json-logic-js` 2.0.5 (MIT) | same format | same | two advisories on older versions, none on this one (OSV) | none read | same format, same verdict; not probed |
| `@marcbachmann/cel-js` 8.0.0 (MIT), CEL | refused: `pow(double, int)`; needs `2.0` and `1000.0` | refused; `range(50).map(t, ...)` works | closed: `speed.constructor` is an error | limits on the parsed tree only (`maxAstNodes`, `maxDepth`); four nested `map` ran 13 M steps in 892 ms | fails "readable" (`speed * 2` is a type error, `1 / 2` is `0`) and "limit" |
| `jse-eval` 1.5.2 on `jsep` (MIT) | right | `null` | reaches it: `constructor` returns a function, `range(5).map` returns a method, `'ab'.repeat(1e8)` makes 200 MB of text | none | fails "host access" and "limit" |
| `expr-eval-fork` 3.0.3 (MIT) | right | `null` | `toString` returns a function; `toJSFunction` uses `new Function` | none: a document can define `f(n)`, and `f(32)` ran 10.2 s | fails all but "readable" |
| `expr-eval` 2.0.2 (MIT) | not run | not run | three advisories on the latest version (OSV) | not run | refused |
| `filtrex` 3.1.0 (MIT) | right | an error | compiles with `new Function` (`src/filtrex.mjs:414`) | none | breaks rule 2 of `AGENTS.md` |

`mathjs` 15.3.0 is 9.3 MB unpacked with nine dependencies and parses assignments and function
definitions [single source]: not probed, as it is the opposite of a closed whitelist.

**Why not `jsep` as the parser only.** `jsep` 1.6.0 (MIT, no dependency, 10.8 KB minified) accepts
member access, calls on any value, `this`, arrays and `a; b`, each of which would have to be
refused again, and it overflows the stack on 20,000 parentheses [verified]. The grammar here has
six precedence levels; a parser that cannot produce those nodes is smaller than the filter that
would refuse them.

**Consequence.** ADR 0003's fallback ("write one in `plugin-params`") applies. Its outcome is
recorded there as a dated amendment (tasks).

## R2. The language (FR-007 to FR-012)

**Decision.** The grammar, types, functions and error texts are in
[contracts/expression-language.md](contracts/expression-language.md). Points that were open in
`block-format.md`:

- **Element by element**: every arithmetic, comparison and logic operator, `pow`, `round` and the
  one-argument number functions. A scalar goes with every element; two arrays need equal length.
- **`min` and `max`**: one argument is an array to reduce; two or more are compared element by
  element, so `max(0, x)` clamps a series.
- **`round(x)` and `round(x, digits)`**; **`range(n)`, `range(start, end)`,
  `range(start, end, step)`**, with the end left out, as in Python.
- **`col(data, "name")`, `where(array, condition)`, `len(array or data)`** as in the spec.
- **`+` adds numbers only.** Text can be compared, chosen and shown, not joined: joining is the one
  operation that grows text without a bound, and nothing in the spec needs it.
- **No array literal and no indexing**: `block-format.md` lists neither.
- **No trigonometry** (spec, Assumptions).

**Safety by construction.** Names are looked up in `Map`s made from the declarations and the
whitelist, never as properties of an object, so `constructor` and `__proto__` are unknown names
like any other. The tree has no node for assignment, member access, or a call on a value. Results
are numbers, text, booleans and arrays of those.

**Errors are values.** The evaluator returns `{ ok: false, reason }` and never throws across its
border.

## R3. Five limits, all on work (FR-010, FR-011, SC-003)

| Constant | What it bounds | Starting value |
|---|---|---|
| `MAX_FORMULA_LENGTH` | characters of one formula | 1,000 |
| `MAX_FORMULA_DEPTH` | nesting while parsing, so no input overflows the stack | 32 |
| `MAX_EVAL_STEPS` | steps of one evaluation: one per tree node, one per array element made or read | 100,000 |
| `MAX_ARRAY_LENGTH` | items in one array, checked before the array is made | 10,000 |
| `MAX_DOCUMENT_STEPS` | steps of one pass over the document: opening it, or one change | 1,000,000 |

A table cell that is shown costs `CELL_STEPS` (starting value 50) of the document's steps, because
drawing a cell in the page costs far more than computing it.

**Measured on 2026-12-22** ([render-cost](../../docs/reference/render-cost.md), "S4"). The five values
above stay. Three changes, because what the page shows costs more than the formulas:

- `SHOWN_STEPS` (200) is new: a value in a sentence, and each part of a metric, costs that many steps.
- `CELL_STEPS` is 110, and `MAX_TABLE_CELLS` 4,000 (it started at 5,000).
- A block with `compare=baseline` pays twice, because it shows each value and its default.

**After the security review** (T064), four more, for what the first version did not charge:

- `PICTURE_STEPS` (10,000) for each picture and `ITEM_STEPS` (50) for each single value in its body,
  written by hand or not: 1,500 small charts opened for free.
- `CHARACTER_STEPS` (1) for each character of a text in a table or a picture: a formula can repeat one
  long cell without making it.
- `MAX_DATA_CELLS` (100,000) for one `data` block: in JSON each row may name columns of its own, so
  100 KB of text could make tens of millions of empty cells.

How long one picture may take is bounded by the plugin that draws it (R9).

**Decision on values.** They are starting values, not results. A task measures the worst document
the limits allow, and sets each to the largest round number with which opening stays under 200 ms
and one change under 50 ms (median, development machine). SC-003's 1 second is the hard bound.

**Decision on who counts.** One pass evaluates every affected block in document order against one
budget, so which block runs out does not depend on the order the page draws in. That is why
evaluation is central (R5), not in each block's component.

## R4. `{{ ... }}` is micromark syntax, not a search in the text (FR-014)

**Decision.** `plugin-params` brings a micromark text construct on `{`, and a from-markdown extension
that makes a `playmdBinding` node, through the existing `Plugin.markdown` contract, as
`plugin-math` does for `$`. The node's `value` is the text as written, braces included.

**Why.** A search over the finished tree fails twice [verified by reading the pipeline]:
`{{ a*b*c }}` has already become emphasis, and `\{{` has already lost its backslash. As syntax,
both work by micromark's own rules: a construct takes its text raw, and an escaped `{` never
starts one. Code, math, link addresses and attributes are not text content, so the construct never
sees them. An image's alt text keeps the braces, because it is made from `value`.

**In a document with no `params`** the node is shown as its text, as written. The one difference from a
page without the plugin: markdown inside the braces stays literal there too.

**Known limit.** In a GFM table a `|` splits the cell first, so `||` cannot stand in a formula there.
Recorded in `block-format.md`.

## R5. A document pass between stage 4 and stage 5 (FR-005, FR-021, FR-028)

**Problem.** Today every block is resolved alone, and a kind has exactly `draw` or `layout`. A
parameter is visible in the whole document, before and after its block, and a chart belongs to
`plugin-echarts` while the language belongs to `plugin-params`; plugins never import each other
(`ARCHITECTURE.md`).

**Decision.** Three additive changes to the plugin contract, all in
[contracts/public-api.md](contracts/public-api.md):

- `Plugin.binder`: at most one plugin has it. After stage 4, core hands it every matched block in
  document order and gets back what each bound block shows at the defaults, plus plain JSON for the
  browser.
- A kind with `bound: true` in place of `draw` or `layout`: its content comes from the binder
  (`params`, `data`, `metric`, `table`, the prose binding).
- An optional `bind` on a drawn kind (`chart`): its body goes through the binder first, then `bind`
  checks the values and makes the spec `draw` gets. The host, its cache, its time limit and the
  sealer stay as they are.

**Evaluated at the defaults in core, on every side.** So a server's HTML holds the results (FR-028),
`toHast` with no React gives a complete static document, and the browser evaluates nothing until a
value changes.

**Alternatives considered**

- *Everything in `plugin-params`, with ECharts injected* (`paramsPlugin({ chart: echartsPlugin() })`):
  the document pass is still needed, and S5's code cells would need the same trick again.
- *Each block evaluates itself in its component*: no fixed order for the budget (R3), and nothing for
  a server without React.
- *A remark plugin that rewrites the text first*: the values would enter as markdown (breaks
  FR-016).

## R6. Interaction lives in `@playmd/plugin-params/react` (FR-002, FR-021, FR-031)

**Decision.** The package has two entries:

| Entry | Exports | Imports React |
|---|---|---|
| `@playmd/plugin-params` | `staticParamsPlugin()`: the document at its defaults, controls disabled | no |
| `@playmd/plugin-params/react` | `paramsPlugin()`: the same, plus `islands`; `ParamsUrlState` | yes |

`ARCHITECTURE.md` already allows a plugin's `/react` entry. `paramsPlugin()` carries two client
components, `islands.Document` (holds the reader's values) and `islands.Block` (one bound block).
`@playmd/react` finds them on the plugin and never imports the package, so a page without the
plugin pays only for the lookup (SC-009).

**Server Components.** The components are in `"use client"` files, so a server page that calls
`paramsPlugin()` holds references to them, and they receive plain JSON: the pattern `BlockSlot` and
`StreamingMarkdown` use today [verified in this repo by `pnpm test:docs`]. No function crosses. A
chart redrawn in the browser needs the `echarts` plugin there, through `PlaymdHostProvider`, as
Mermaid does. Without it the chart keeps the picture for the defaults and says so below it; it
never looks current when it is not.

**No hydration difference.** A block shows its server children while the values it reads equal the
defaults, and its own result only after a change. The first render in the browser is always at the
defaults; the URL is read after it.

**One markup.** The controls are built once, as hast, by the static plugin; the island renders that
hast and only adds behaviour to its `input` and `select` elements.

## R7. State: a store per document (FR-005, FR-021, FR-022, FR-025)

**Decision.** `ParamsStore`, plain TypeScript with no React: the live values and the committed values,
a pass over the document on each change (R3), and a subscription per block. `islands.Block` reads it
with `useSyncExternalStore`, so a sentence re-renders alone (US1 scenario 3).

- A block depends on the names in its formulas. If none of their values changed, its last result is
  kept.
- `bind=live` blocks read the live values, `bind=commit` blocks the committed ones. A control commits
  on the native `change` event, which a slider fires on release and on each arrow key. React's
  `onChange` is the `input` event, so the listener is added by hand [unverified; the browser suite
  checks it].
- When the document changes, a value that its new declaration still allows is kept.

## R8. The URL hash (FR-025 to FR-027)

**Decision.** Off by default. `<ParamsUrlState prefix="p">` around a document turns it on; each document
on a page gets its own prefix.

- **Form**: `#kinetic-energy&p.speed=90`. Segments are split at `&`; those that start with the prefix
  and a dot are ours, every other one is kept as it was, in its place.
- **Written** on commit, only for values that differ from the default, with
  `history.replaceState`: no new history entry. Next.js documents that it works with the native call
  [verified, Next.js 16.5.1 docs, linking and navigating]. The state passed is `history.state` without
  `__NA`: Next.js takes a state with that mark for its own call, does not learn the address, and its next
  refresh writes the old one back [verified, `client/components/app-router.js` of 16.5.1].
- **At most one write per 400 ms**, the last value always written: an arrow key held down commits about
  30 times a second, and Safari throws after 100 calls in 30 seconds [unverified].
- **Read** once after hydration and on `hashchange`; each value goes through the same check as a
  control's, or is ignored, and a parameter the address leaves out goes to its default. After an edit of
  the document's text, the values the reader has win over the address. A `hashchange` without our segments is a click on a heading link: the
  values stay, and the segments are written back.
- **Headings**: a browser looks for an id equal to the whole fragment, so with our segments it finds
  none. After reading, the document scrolls to the element named by the first foreign segment, if
  there is one (US4 scenario 4).

**Alternative rejected**: the query string. It reaches the server and its logs, and in Next.js a
change would re-render the page.

## R9. Charts (FR-020, FR-023, FR-024)

**Decision.** `plugin-echarts` gains a second kind, `chart`, that shares the option parser, the
refused keys, the theme and the drawing of `echarts`.

- The body is checked twice: as written (JSON, refused keys, `$` objects alone) and after
  evaluation, when a formula may have made an `image://` text.
- The evaluated option, as JSON text, is held to the 100,000 characters `echarts` already has,
  measured at about 120 ms (`docs/reference/render-cost.md`) [verified].
- It replaces the block's `source` for the host's cache key and the scope, so a value seen before
  comes from the cache, and every picture is sealed as today.
- `compare=baseline` adds, for each `line`, `bar` or `scatter` series that changed, a copy with the
  default data, 30% opacity and no interaction, on the live axes. Any other series type with
  `compare` is an error box: a pie has no place for a ghost. The copy keeps the series' name, so the
  colour and the legend entry are shared; a stack with one changed series is copied whole, as a stack
  of its own.

**Redraw.** ECharts runs on the page's thread, so starting a draw per move would freeze the slider.
`LatestDraw` runs one draw at a time, keeps only the newest waiting request, drops a finished draw
when a newer request exists, and after every draw of `d` ms waits `min(d, 250)` ms before the next. The
last picture stays until the next arrives.

**Many charts** (T064): `DrawTurns` is one queue for the page. The pictures draw one at a time, in the
order they asked, each with its rest, so ten charts that follow one slider do not hold the page for the
sum of their draws.

**What one chart may cost** (T064, [block-format](../../docs/reference/block-format.md#what-one-chart-may-cost)).
The security review found options of a few characters that kept ECharts busy without an end, in `echarts`
since S3b and, through a value in the address, in `chart`. Each option now has one budget: every value,
label, tick and component counts, and what cannot be counted is refused. One budget and not a cap for
each thing, because a cap for each lets an option use all of them at once. A second, independent review
then broke the first version of this budget in 18 ways
([what it found](../../docs/reference/render-cost.md#what-one-chart-may-cost)); each is now a rule with a
test. A list of rules has no proof that it is complete. A worker with a time limit would bound every case;
it stays in [tech-debt](../../docs/tech-debt.md), as the user chose structural caps for S3b.

## R10. Showing numbers (FR-013, FR-017)

**Decision.** An own formatter on `Number.prototype.toPrecision`, not `Intl`: `toPrecision(4)`, or as many
digits as the whole part has; commas from five whole digits on; a value whose formula ends in
`round`, `floor` or `ceil` is shown with all its digits. No locale is read, so a server and a
browser agree.

**Known limit.** `Math.exp`, `log` and `pow` may differ in the last bit between engines [unverified].
Four digits hide that except on an exact tie; the page never compares the two, as the browser
keeps the server's text until a value changes (R6).

## R11. Data blocks (FR-018)

**Decision.** `name` is required; `format=csv` or `format=json` is optional, and by default a body that
starts with `[` is JSON. JSON is an array of flat objects. CSV is RFC 4180 with a header row, read by
about 60 lines of our own: a parser package would be a new dependency for quotes and commas. A CSV
cell that reads as a number is one; `true` and `false` are booleans; an empty cell is empty.

Settled while building it: a number is one only as JSON writes numbers, so `007`, `1.`, `+1` and `1e999`
stay text; a quoted cell is always text; spaces and tabs around a cell without quotes are dropped, and
so are blank lines at the end. In JSON, a name that one row leaves out is an empty cell.

An array from `col` remembers its column and rows, so a failed sum can say `column "revenue", row 3
is "n/a", not a number`. A block holds at most `MAX_DATA_CELLS` cells (R3).

## R12. Dependencies

No package enters the lockfile that is not there already [verified against `pnpm-lock.yaml`]: `zod`
4.6.7 (`zod/mini`, as `plugin-columns`), `mdast-util-from-markdown` 2.1.0 and the `micromark-util-*`
packages of `plugin-math`, `hast-util-to-jsx-runtime` 2.3.7. The lockfile comparison still runs after
the install, to prove it.

## R13. What was not settled here

- The values of R3's limits: measured in a task, recorded in `docs/reference/render-cost.md`.
- Whether controls may work before a stream ends: S9 (spec, Assumptions).
- Values in code cells: S5. `ParamsStore` and `Plugin.binder` are what it will build on.
