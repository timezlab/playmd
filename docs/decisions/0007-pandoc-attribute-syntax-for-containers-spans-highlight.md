# Use Pandoc's attribute syntax for containers, spans and highlight

**Status:** accepted
**Date:** 2026-12-08
**Deciders:** Liam

## Context

The plan needs syntax for three things plain markdown does not have: a
container that holds blocks (columns, a notebook), a span that colours a few
words (ink), and a highlight. [ADR 0006](0006-neutral-shared-library-consumers-adapt.md)
says the spec uses a published syntax wherever one exists. What was found on
2026-12-08, with sources and labels in [prior-art](../reference/prior-art.md):

- CommonMark 0.31.2 has no directive and no highlight syntax [verified].
- Pandoc defines fenced divs (`::: {.columns}`), bracketed spans
  (`[text]{.red}`) and `==mark==`. Djot defines divs and spans the same way and
  writes highlight as `{=mark=}`. Quarto uses Pandoc's `.columns` and `.column`
  [verified].
- remark-directive's `:::name{attrs}` follows the "generic directives"
  proposal, open on the CommonMark forum since 2014 (20 of 173 posts seen)
  [single source]. Its parser requires a name and forbids whitespace between the
  colons and the name, so it cannot read `::: columns` or `::: {.columns}`
  [verified].
- The learning app already writes `:::: columns`, `::: column` and
  `[word]{.red}`. All three are valid Pandoc [verified]. That is a consequence
  of Pandoc being a standard, not the reason for choosing it.
- On current unified there is no maintained parser for fenced divs or
  bracketed spans: `remark-fenced-divs` 2.0.1 pins `micromark ~2.10.0` and
  `remark-bracketed-spans` 3.0.0 dates from 2017 (registry metadata only;
  neither was installed or run) [single source]. For `==` there is
  `remark-highlight-mark` 1.4.0 (MIT, 2024-08), from a single maintainer
  [single source].

## Decision

**Containers** are Pandoc fenced divs. An opening fence is three or more
colons followed by attributes, `{#id .class key=value}`, or by a single bare
word that counts as a class. A line of three or more colons with no attributes
closes the div, and its length need not match the opening fence. Divs nest. The
first class is the block kind: `::: {.columns}` and `::: columns` are the same
block, and a notebook is `::: {.notebook kernel=python3}`.

**Spans** are Pandoc bracketed spans: `[text]{.red}`.

**Highlight** is `==text==`, drawn as `<mark>`.

**Columns:** a `.columns` div that holds `.column` divs. A `.column` may carry
`width` as a percentage. The largest number of columns and the narrowest width
are configuration that the consumer sets, not part of the syntax.

**Ink:** a span whose classes come from a fixed palette: `red`, `orange`,
`yellow`, `green`, `blue`, `purple`, `gray`. A class with the prefix `bg-` is
the background. A span has at most one colour and one background. Each name
maps to a theme token supplied through `EngineTheme`. No `style` attribute and
no other attribute passes through; a class outside the palette is dropped and
the text renders unstyled. `==text==` is the yellow background. Pandoc defines
no colour classes [verified], so the palette and the `bg-` prefix are playmd's
own and are specified in [block-format](../reference/block-format.md).

**Parser.** playmd owns one micromark extension for fenced divs and bracketed
spans, in `packages/core`. It starts from `micromark-extension-directive`
4.0.0 (MIT, from the registry [verified]) with its license header kept and its rules
relaxed: the name is not required, whitespace is allowed, an opener may carry
only attributes. For `==`, S0 question 9 checks `remark-highlight-mark`; the
alternative is a small extension of our own. Plugins that use the syntax switch
the extension on (`plugin-columns`, `plugin-ink`, `plugin-notebook`,
`plugin-directives`). Without one of them, `:::` lines, `[x]{.y}` and `==x==`
stay literal text, so goal 1 of [playmd](../product/playmd.md) (parity with
react-markdown) holds.

remark-directive is no longer the syntax for containers. Whether S8 still wants
its `::name` leaf and `:name[]` inline forms is decided in S8.

**Not decided here.** Code fence info strings keep their form
(`python {run=auto}`, a bare key is a flag). Pandoc's attribute grammar has no
bare flag, and Pandoc takes the language as a class [verified], so the spec
holds two attribute forms until that is revisited
([tech-debt](../tech-debt.md)). An unclosed div at the end of the stream is
left to S2: Djot ends it at the end of the document [verified]; the
`fenced_divs` section of Pandoc's manual does not say.

## Alternatives considered

- **remark-directive syntax as the standard** — rejected: its parser exists,
  which makes it cheaper to start, but it is in no specification, it refuses
  `::: columns`, learning's stored books would need an adapter, and inline
  colour reads `:ink[word]{.red}` instead of `[word]{.red}`.
- **Both syntaxes** — rejected: two dialects, and the spec and the agent prompt
  would have to teach both.
- **MyST's `:::{name}` form** — rejected: a third dialect, built for Sphinx;
  only one page of its docs was read [single source].
- **Obsidian's colour emoji after `==`** (`==🔴text==`) — rejected: specific to
  one editor (Obsidian's help page) [verified].

## Consequences

**Better:**

- Every construct has a published specification (Pandoc's manual, Djot's
  spec), and Quarto uses the same columns.
- The learning app's columns and ink sources should parse without an adapter,
  to be shown by the fixtures below.
- One attribute grammar for containers and spans.
- A renderer that does not know the syntax shows the text as written. A
  document that uses only these constructs should also read in Pandoc
  (not run through Pandoc) [unverified].

**Worse:**

- playmd owns and maintains a parser. Its size is unknown until S0 question 10
  is answered.
- Pandoc's closing-fence rule (any length closes) differs from
  remark-directive's (the same length or longer). The block splitter of
  [ADR 0002](0002-unified-core-react-markdown-compatible.md) and the parser
  can disagree about where a div ends, so they share one rule and one test.
- Until the info-string question is settled, a document uses two attribute
  forms.
- S8 loses a ready parser if it wants leaf and inline components.

**Must now be true:**

- The extension lives in `packages/core`. A test parses fixtures that use
  `:::: columns`, `::: column`, `::: {.column width="40%"}`, `[x]{.red}`,
  `[x]{.blue.bg-orange}` and `==x==`. The fixtures are written in this repo;
  none comes from learning's books ([ADR 0001](0001-own-monorepo-named-playmd.md)).
- With no plugin that enables it, the same inputs stay literal text, and the
  ported react-markdown suite is unchanged.
- A `:::` line or `[x]{.y}` inside a fenced code block is never parsed.
- An ink span can produce only palette classes. A test feeds `{style="..."}`,
  `{onclick=...}` and an unknown class, and each is dropped.
- The "split at every character" test of ADR 0002 includes a div with nested
  divs.

## Revisit if

S0 question 10 shows the extension cannot work with `remend` and the splitter,
or costs more than the adapter it saves; or a maintained parser for fenced divs
appears on current unified; or CommonMark adopts directives into its core.

## Amendment, 2026-12-08: results of S0 question 10

The decision stands. A prototype in the S0 spike ([spike S0](../reference/spike-s0.md),
question 10) parsed fenced divs and bracketed spans with one micromark extension
started from `micromark-extension-directive` 4.0.0. It used about 390 lines of
our own code and 380 copied from upstream, and it worked with `remend`, the
block splitter and `remark-gfm`. This answers "its size is unknown" under
"Worse". The prototype found four rules the decision did not state:

- **Fences start in column 0.** An indented `:::` line is text. A line indented
  one to three spaces can belong to a list item, which the splitter cannot know.
- **The splitter asks the tokenizer what an opener is.** A hand-written pattern
  disagreed with the tokenizer on 473 of 30,000 random lines, and a disagreement
  makes a div swallow the rest of the document. The two share one rule, as the
  "Worse" list already required.
- **A fence line counts only when its line has ended.** While streaming, `:::`
  may still become `::: {.x}`, so a div is complete when its closing line has a
  line ending, not before.
- **A div nested deeper than 8 levels is not parsed.** Nesting costs time that
  grows with the square of the depth.

Added to "Must now be true": a test compares the splitter with the parser on
random documents; an indented `:::` stays text; a div deeper than the limit is
flagged and not parsed; line endings are normalized to `\n` before splitting.

Known difference: a raw HTML block line (`<div>`) makes `:::` literal in a
whole-document parse, but the splitter still opens a div. `==` through
`remark-highlight-mark` 1.4.0 works, but its node needs a `<mark>` mapping and the
package imports a test library (`uvu/assert`) at run time; copying its
125-line extension is the alternative.

**Decision on `==` (Liam, 2026-12-08):** copy the micromark extension of
`remark-highlight-mark` 1.4.0 into `packages/core` and write the mdast handler
ourselves, instead of depending on the package. The source is
`micromark-extension-highlight-mark` 1.2.0 (MIT, 125 lines). The copy keeps its
license header, drops the `uvu/assert` import, and is listed under Reused code in
[prior-art](../reference/prior-art.md) when S2 adds it. The node type and the
syntax are the ones the prototype tested, so nothing else changes.
