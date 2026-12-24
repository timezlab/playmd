# Block format

**Partly built.** S2 parses fenced divs, spans and highlight, behind a plugin;
S3a builds the code fence info string and the static blocks: math, code,
columns and ink; S3b builds the diagrams: D2, Graphviz, ECharts and Mermaid
(below); S4 builds parameters, expressions and bound blocks. Widgets, code cells
and containers are still proposed; S5 to S7 build them. When code and this page disagree, the code is right. This
page is also the source for the instructions an agent reads to write valid
blocks (S9), so it names what is allowed and what is not.

## Forms

| Form | Example | Used for |
|---|---|---|
| Fenced code block | ```` ```metric {compare=baseline} ```` | one block with a body |
| Fenced div | `::: {.columns}` ... `:::` | grouping and layout, other blocks inside |
| Span | `[text]{.red}` | colour a few words inside a sentence |
| Highlight | `==text==` | a yellow background behind a few words |
| Inline binding | `{{ round(speed * 2) }}` | a value inside a sentence, in a document with `params` |

Fenced divs, spans and highlight follow Pandoc's syntax
([ADR 0007](../decisions/0007-pandoc-attribute-syntax-for-containers-spans-highlight.md)):
attributes are `{#id .class key=value}` after the fence or the bracket. A div
takes either attributes or a single bare word (`::: note`), and nothing after
them on the line. Its block kind is the bare word, or else its first class. A
plugin with `syntax: true` switches this syntax on; without one, `:::` lines,
`[x]{.y}` and `==x==` stay literal text.

- **Column 0.** A div's opening and closing fences start in column 0, with no
  list or quote prefix: an indented `:::`, `> ::: x` and `- ::: x` are text.
  Every div is therefore a top-level block of the document or of another div.
- **Closing.** A closing fence is any run of three or more colons with nothing
  after it but white space, and it closes the innermost open div. `:::` inside
  a code fence is code. A div with no closing fence ends at the end of the
  document.
- **Depth.** A div nested deeper than 8 levels is not parsed: the outermost
  such div renders with the syntax off, so its `:::` lines show as text and its
  inner markdown still renders ([spike S0](spike-s0.md), question 10).
- **Opener.** A tab after the bare word ends it as a space does, so `:::a<TAB>x`
  is text, not a div named `a`. `::: {.a}}` and `:::{#i}{#i}` are text.
- **What renders.** A div is a `div` with no attributes from the document; its
  kind and attributes are left in the element's `data.playmd` for plugins. A
  span keeps only palette classes: one of `red orange yellow green blue purple
  gray` and one of the same with `bg-`, the first of each. Highlight is a
  `mark`.

## Info string

````
```kind {key=value key="quoted value" flag}
````

- `kind` is the block kind: `params`, `data`, `metric`, `table`, `chart`,
  `widget`, a language name (`python`, `c`), or a diagram kind (`d2`,
  `mermaid`, `dot`, `echarts`, `math`).
- Attributes are bare tokens (`[\w.-]+`) or quoted strings. A bare key alone is
  a flag, meaning `true`.
- The info strings of diagram blocks are written into this file in S3, with the
  existing implementation as the starting point. This file, not an app, is the
  spec.
- A code fence's info string is not Pandoc's attribute syntax: the language
  comes first and a bare key is a flag. A fenced div or span uses Pandoc's form
  ([ADR 0010](../decisions/0010-code-fence-info-strings.md)).

## Block kinds

| Kind | Tier | Body | Attributes | Slice |
|---|---|---|---|---|
| `math`, code | static | TeX, or source code | code: per its kind (ADR 0010) | S3a, built |
| `d2`, `mermaid`, `dot`, `echarts` | static | source text or JSON | none | S3b, built |
| `params` | 1 | JSON object of parameter declarations | none | S4, built |
| `data` | 1 | CSV or JSON | `name`, `format` | S4, built |
| `metric` | 1 | JSON: `label`, `unit`, `value` | `bind`, `compare` | S4, built |
| `table` | 1 | JSON: columns and rows, or the name of a `data` block | `bind`, `compare` | S4, built |
| `chart` | 1 | ECharts option as JSON, with formulas | `bind`, `compare` | S4, built |
| `widget` | 2 | HTML, SVG and JS | `height` | S5 |
| `python`, `c`, other languages | 3 | source code | `run`, `kernel`, `player` | S5, S6, S7 |
| `::: {.notebook}` | 3 | cells (code blocks) | `kernel` | S7 |
| `::: columns` | static | `column` divs | `width` on each `column` | S3a, built |
| `[text]{.red}`, `==text==` | static | inline text | a palette class, a `bg-` class | S3a, built |

Bodies of tier-1 blocks are **JSON** (or CSV for `data`), never YAML: one
parser, and no silent type changes such as an unquoted `no` becoming `false`.

## Static blocks (S3a)

Built in S3a ([spec 003](../../specs/003-visual-plugins/spec.md)). Each needs its
plugin in `plugins`; without it, the block renders as plain markdown. A block
that does not parse shows an error box with its kind, line and reason; the rest
of the document still renders. Nothing is read or drawn while the text is
still streaming.

### Math (`@playmd/plugin-math`, KaTeX)

````markdown
```math
\int_0^\infty e^{-x}\,dx = 1
```

$$
e^{i\pi} + 1 = 0
$$

Inline $a + b$, and $$\sum_i x_i$$ in display mode inside a sentence.
````

- A ```` ```math ```` fence and `$$` on lines of their own are display math.
  A `$$` block may hold blank lines; it ends at the next line of `$$`.
- `$...$` is inline math, with a rule that keeps prices as text:
  - the opening `$` must be followed by a character that is not a space;
  - a `$` after a space, or followed by a digit, does not close it;
  - so `a price of $5 and $10` stays text;
  - a run of three or more `$` is text, and `\$` is a literal dollar.
- `$$...$$` inside a paragraph is typeset in display mode.
- KaTeX runs with `trust: false`, so `\href`, `\url` and `\includegraphics` are
  drawn as their names, not acted on. A formula over 20,000 characters is not
  drawn; its source shows instead.
- The page loads KaTeX's CSS and fonts (`katex/dist/katex.min.css`).

### Code (`@playmd/plugin-code`, Shiki)

- Any fence with a language the plugin knows is coloured; the text of the code
  is unchanged. The info string follows
  [ADR 0010](../decisions/0010-code-fence-info-strings.md):
  ```` ```python {run=auto} ````.
- A fence with no language, or one the plugin does not know, is a plain code
  block, not an error.
- A grammar loads only when a document uses its language. The colours come from
  the consumer's theme.
- A fence over 100,000 characters is not coloured.

### Columns (`@playmd/plugin-columns`)

```markdown
:::: columns
::: {.column width="40%"}
Left.
:::
::: {.column width="60%"}
Right.
:::
::::
```

- `columns` is a wrapping row of its `column` divs.
- `width` is a percentage from 1 to 100 (`40%`, `33.5%`). A column with no
  valid `width` shares the row's free space.
- The consumer sets two limits: `maxColumns` (default 4; more columns wrap to a
  new row) and `minColumnWidth` (default 20%; a narrower `width` is raised to
  it).
- A `column` outside `columns` is a plain `div`.

### Ink (`@playmd/plugin-ink`)

- `[word]{.red}` colours a word, `[word]{.bg-green}` puts a colour behind it,
  and both can be given together. `==word==` takes the yellow background.
- The colours come from the consumer's theme, never from the document. A colour
  the theme does not define leaves the word unstyled.
- A `style`, an event attribute or a class outside the palette never reaches
  the page.

## Diagrams (S3b)

Built in S3b ([spec 004](../../specs/004-diagram-plugins/spec.md)). One plugin per engine:
`@playmd/plugin-d2`, `@playmd/plugin-graphviz`, `@playmd/plugin-echarts` and
`@playmd/plugin-mermaid`. Each draws an SVG that the sealer checks before it reaches the page
([ADR 0009](../decisions/0009-inline-svg-after-a-sanitizer-that-also-scopes-it.md)). The colours
and font come from the consumer's theme.

| Fence | Body | Drawn on | Error box when |
|---|---|---|---|
| `d2` | D2 | server and browser (`d2Plugin({ where: "server" })`: server only) | an attribute; D2's `validate` reports an error, such as a `javascript:` link |
| `dot` | Graphviz DOT | server and browser | an attribute; more than 150 edges; a `layout` other than `dot`, `neato`, `twopi`, `osage` or `patchwork`; one of the attributes that set how long Graphviz works (`nslimit`, `nslimit1`, `mclimit`, `searchsize`, `remincross`, `maxiter`, `epsilon`); Graphviz reports a syntax error |
| `echarts` | an ECharts option as JSON | server and browser | an attribute; not JSON; a key `image`, `graphic`, `geo` or `map`, a key ending in `Url`, an `image://` string, or a `__proto__`, `constructor` or `prototype` key; more to draw than [one chart may cost](#what-one-chart-may-cost) |
| `mermaid` | Mermaid | browser only | an attribute; a diagram type off the list below; a `%%{init` directive or front matter; a class or state diagram with more than 100 relations; Mermaid's `parse` fails, as it does for a flowchart with more than 100 edges |

````markdown
```d2
reader -> cache: get
```
````

- No diagram fence takes attributes: ```` ```dot {layout=neato} ```` is an error box. Settings go in
  the body, in the engine's own syntax.
- The error box gives the document line when the engine reports one.
- A block over its size cap shows its source and never reaches the engine; the caps are in
  [render-cost](render-cost.md). A draw that does not finish within the host's time limit
  (15 s by default) shows the source too.
- On a server, a Mermaid block shows its source until the browser draws it.
- Mermaid draws `flowchart` (or `graph`), `sequenceDiagram`, `classDiagram` and
  `stateDiagram-v2`, with its labels as SVG text. The older `stateDiagram` is refused.
- The edge caps and the refused Graphviz layouts and attributes bound how long an engine that
  runs on the page's own thread can work; [render-cost](render-cost.md#s3b-diagrams) has the
  measurements behind them.
- An ECharts body is data: a `formatter` written as a string stays text, and nothing in it runs.
  The chart is 640 by 400 pixels unless the consumer sets `echartsPlugin({ width, height })`.
- Links are kept when they are `http`, `https` or `mailto`; outside images and icons are
  dropped, so a diagram makes no request.

### What one chart may cost

ECharts draws on the page's own thread, and nothing can stop it there. So an option of an `echarts` or
`chart` block that would take about a second or more is an error box that names the reason
([measurements](render-cost.md#what-one-chart-may-cost)). A chart may count **20,000**:

| What | Counts |
|---|---|
| a number, a text or an empty object in a `line`, `bar`, `scatter`, `candlestick`, `boxplot`, `heatmap`, `lines` or `parallel` series | 1; 5 when the series has a `label` |
| the same in a series of any other type, and in `markPoint`, `markLine` and `markArea` | 10; 20 in a `themeRiver` |
| a node of a `graph` with `"layout": "force"` | 50 more |
| a series that reads a `dataset` | two values for each row; the whole dataset in a `parallel` and in every type outside the first row |
| a value of a `dataset`; of any other component, such as the categories of an axis | 1; 2 |
| each series, axis, grid, title or other component | 100 |
| each tick of an axis with `interval` | 1; 3,000 ticks when `min` and `max` are not both numbers; up to 3.5 with `minorTick` or `minorSplitLine`. An axis with `alignTicks` has the ticks of the longest axis |
| each place of a category axis, up to the number in `min`, `max` or `startValue` | 2 |
| a gradient or styled labels: each entry of `colorStops` and of `rich`, for each value, label and tick that uses it | 1/15 |
| labels of an axis that hide each other (`hideOverlap`) | their number squared, over 2,000 |
| points that are kept apart (`"jitterOverlap": false`) | their number to the third power, over 40,000 |

So 19,000 points fit in a line, 3,900 with labels, 1,900 slices in a pie, and 900 points that are kept
apart. Smaller things count too: patterns, the days of a calendar, the axes of a radar, the values a median
reads, the rows a transform tries, the columns of a very wide row, and the empty cells of a table with one
wide row. Other limits:

| What | Limit |
|---|---|
| `timeline`, `baseOption`, `options`, `media`, `matrix`; `symbolRepeat`, `breaks`, `maxInterval`, `reg`, `dashArrayX`, `dashArrayY`, `maxTileWidth`, `maxTileHeight`, `svgElement` | refused |
| any other key at the root that ECharts does not document, such as `theme` | left out, as each component would inherit it |
| a list that is not data: `series`, `xAxis`, `indicator`, `pieces`, `color` | 50 items; 4 for `legend`, `visualMap`, `dataZoom` and `toolbox` |
| `data`, `nodes`, `links`, `edges`, `children`, `indicator`, `pieces`, `splitList`, `categories`, `dimensions`, `customValues`, `colorStops`, `levels` | a list, not a text or an object |
| the `symbol` of a `decal` | 4 names in all |
| `splitNumber` | 20; 10 in `axisTick` and `minorTick` |
| `layoutIterations`, `autoCurveness`, `rippleEffect.number`, `force.friction`, `squareRatio`, `percentPrecision` | a number, at most 100, 50, 10, 1, 100, 10 |
| a number, also in the data of a series, and a size written as text, such as `"90%"` | 1e+50, with either sign |
| `calendar.range` | a year, a month or dates such as `2026-01-31`, over at most 3 years |
| a text that is no name, title, formatter, data or path: a colour, a size, a choice | 1,000 characters, with at most 10 spaces in a row |
| a font | 200 characters, with at most 10 digits in a row |
| any text | at most 100 spaces in a row, and at most 100 `{` after each other without a `}` |
| the text of all labels: names, formatters and `path://` symbols, each as often as it is drawn | 2,000,000 characters, a new line counting as 20; 100,000 when it wraps (`"overflow": "break"`) or has styles (`rich`) |

The names of a dataset's columns are free: a column may be called `options` or `reg`.

## Parameters

Built in S4 ([spec 005](../../specs/005-params-expressions/spec.md)), with
[Expressions](#expressions) and [Bound blocks](#bound-blocks), by `@playmd/plugin-params` and, for
charts, `@playmd/plugin-echarts`.

````markdown
```params
{
  "speed": { "type": "range", "min": 0, "max": 120, "step": 5, "default": 60, "unit": "km/h" },
  "mass":  { "type": "range", "min": 500, "max": 3000, "step": 100, "default": 1200, "unit": "kg" }
}
```
````

The body is a JSON object with one entry per parameter. The block takes no attributes.

| Type | Required | Optional | Control | A value passes when |
|---|---|---|---|---|
| `range` | `min`, `max`, `default` | `step` (1), `unit` | slider | it lies from `min` to `max`, on a step counted from `min` |
| `number` | `default` | `min`, `max`, `unit` | numeric field | it is finite and within the bounds given |
| `select` | `options`, `default` | none | dropdown | it is one of `options` |
| `toggle` | `default` | none | switch | it is `true` or `false` |
| `text` | `default` | none | text field | it holds only the characters `[\w .\-]`, at most 64 |

- `options` is a list of 1 to 100 numbers or texts, each text at most 64 characters, no two alike when
  written as text. `unit` is a text of 1 to 20 characters.
- The `default` passes the same check as any other value. An unknown field is an error.
- **Names.** Letters, digits and `_`, not starting with a digit, at most 64 characters. A name is used
  once in a document, across all its `params` and `data` blocks; the second use is an error box and
  the first keeps working. The functions below, `true`, `false`, `__proto__`, `constructor` and
  `prototype` are not allowed.
- **Reach.** A parameter is visible in the whole document, before and after its block, and in no other
  document on the page.

A parameter's current value is reader state: in memory and, where the consumer turns it on with
`<ParamsUrlState>`, in the URL hash (`#p.speed=90`). It is never written to the document. The
declared `default` is the baseline that `compare` shows.

A value that is substituted into the source of a code cell (`{{n}}` inside a
`python` block; S5, not built) must be a number, a toggle, a `select` option, or a `text`
within the character limit above. Anything else is refused, so a text field
cannot inject code into a cell.

## Expressions

A formula appears as `{{ ... }}` in prose, or as `{ "$": "..." }` for a value inside the JSON body
of a `metric`, `table` or `chart`. It is parsed to a syntax tree and walked by an interpreter. There
is no `eval`, no `new Function`, no user-defined function, and no access to any object of the page
([ADR 0003](../decisions/0003-params-and-expressions-not-code.md)).

### In prose

- `{{ formula }}` is live only in a document whose `params` declare at least one parameter. In any
  other document `{{` is literal text.
- `\{{` is a literal `{{`.
- Code, math, link addresses, attributes and the alt text of an image are never evaluated.
- The text between the braces is taken as written: `{{ a*b*c }}` is a product, not emphasis. An opener
  with no `}}` in its paragraph shows as written.
- In a GFM table a `|` ends the cell before the formula is read, so `||` cannot stand in a formula
  there. Compute the value in a `table` or `metric` block instead.
- While a document streams, a formula shows as written. One whose `}}` has not arrived yet is ordinary
  markdown, so a half-typed `{{ a*b*` may show as emphasis for a moment.

### Values

| Type | From | Shown in prose or a metric |
|---|---|---|
| number | literals (`2`, `0.5`, `1e3`), `range`, `number` and numeric `select` parameters, data | see [Showing a number](#showing-a-number) |
| text | literals (`"a"`, `'a'`; the escapes are `\"`, `\'` and `\\`), `text` and `select` parameters, data | as it is |
| boolean | `true`, `false`, comparisons, `toggle` parameters, data | `true` or `false` |
| array | `range`, `col`, `where`, any operation on an array | an error: an array has no single value to show |
| empty | an empty cell of a `data` block, only inside an array | an error where a number is needed |

There is no array literal and no index. The name of a `data` block is not a value: it stands only as
the argument of `col` and `len`.

### Operators

From the loosest to the tightest. Brackets group.

| Operator | Takes | Element by element |
|---|---|---|
| `? :` | one boolean before the `?`; only the chosen side is evaluated | no |
| `\|\|`, then `&&` | booleans; the right side is skipped when a single left value decides | yes |
| `== !=` | two values of one type; an empty cell equals nothing | yes |
| `< <= > >=` | numbers | yes |
| `+ -` | numbers | yes |
| `* / %` | numbers; `%` keeps the sign of its left side | yes |
| `-x`, `!x` | a number, a boolean | yes |

Element by element: an array and a single value give an array, with the single value used for every
item; two arrays must have the same length. So `exp(-rate * range(50))` is 50 numbers.

### Functions

| Function | Gives |
|---|---|
| `abs(x)` `floor(x)` `ceil(x)` `sqrt(x)` `log(x)` `exp(x)` | the number function, element by element; `log` is the natural logarithm |
| `round(x)` `round(x, digits)` | halves away from zero; `digits` is a whole number from 0 to 10; element by element |
| `pow(x, y)` | `x` to the power `y`, element by element; there is no `^` |
| `min(a)` `max(a)` | the smallest or largest item of an array that is not empty |
| `min(x, y, ...)` `max(x, y, ...)` | the smallest or largest argument, element by element |
| `sum(a)` | the sum; 0 for an empty array |
| `mean(a)` | the average of an array that is not empty |
| `len(a)` `len(data)` | the number of items, or of a data block's rows |
| `range(n)` `range(start, end)` `range(start, end, step)` | the numbers from `start` (0) up to, not including, `end` |
| `col(data, "name")` | one column of a `data` block, as an array |
| `where(a, condition)` | the items of `a` whose `condition` is `true`; both have the same length |

Filter and add up: `sum(where(col(sales, "revenue"), col(sales, "year") == year))`. There are no
trigonometric functions.

### Limits

| Constant | Value | Bounds |
|---|---|---|
| `MAX_FORMULA_LENGTH` | 1,000 | characters of one formula |
| `MAX_FORMULA_DEPTH` | 32 | nesting of one formula: brackets, calls, conditions, `-x` and `!x` |
| `MAX_ARRAY_LENGTH` | 10,000 | items in one array, checked before the array is made |
| `MAX_EVAL_STEPS` | 100,000 | steps of one formula: one per part of it, one per array item made or read |
| `MAX_DOCUMENT_STEPS` | 1,000,000 | steps of one pass over the document: opening it, or one change of a parameter |
| `SHOWN_STEPS` | 200 | steps that a value shown in a sentence or a metric costs, besides its formula |
| `CELL_STEPS` | 110 | the same for one table cell |
| `MAX_TABLE_CELLS` | 4,000 | cells of one table |
| `PICTURE_STEPS` | 10,000 | steps that a chart costs, before what it shows |
| `ITEM_STEPS` | 50 | the same for each number, text or other single value in its body |
| `CHARACTER_STEPS` | 1 | the same for each character of a text in a table or a chart |
| `MAX_DATA_CELLS` | 100,000 | cells of one `data` block, with the empty ones |

A block with `compare=baseline` pays for what it shows twice, because it shows each value and its
default. A document is evaluated from top to bottom: when its steps run out, the formulas
after that point show an error, and the ones before it work. How the values were set:
[render-cost](render-cost.md#s4-parameters-and-formulas).

### Errors in a formula

A formula that fails shows its reason in its own place, and nothing else changes. `NaN` and `Infinity`
never show. The reasons name the way out; a character is counted from the one after the `{{` or the
quote, spaces included, so `{{ 2 ^ 3 }}` says character 4:

| Formula | Reason |
|---|---|
| `sped * 2` | `unknown name "sped"` |
| `{ "$": "2 ^ 3" }` | `unexpected "^" at character 3; use pow(x, y)` |
| `{ "$": "a = 5" }` | `unexpected "=" at character 3; use == to compare` |
| `"a" * 2` | `* needs numbers, got text` |
| `1 / 0` | `the result is not a finite number` |
| `range(5) + range(6)` | `arrays of 5 and 6 items cannot be combined` |
| `sum(col(sales, "revenue"))` with a bad cell | `column "revenue", row 3 is "n/a", not a number` |
| `range(1000000000)` | `an array can hold at most 10,000 items` |

### Showing a number

The same in prose, metrics and tables, and the same for every reader: no locale is read.

1. A formula that ends in `round`, `floor` or `ceil`, or in a `? :` whose two sides do, shows all its
   digits. So does a number written as it is in a body or a `data` block.
2. Any other number shows four significant digits, or as many as its whole part has: 166.666… is
   `166.7`, 1234567.8 is `1,234,568`.
3. A comma stands every three digits when the whole part has five or more: `2024`, `12,500`.
4. A difference carries its sign: `+208.3`, `-12`.
5. From 1e21 on, and below 1e-6, a number has an exponent: `1.235e25`, `1e-9`.

## Bound blocks

````markdown
```metric {compare=baseline}
{
  "label": "Kinetic energy",
  "unit": "kJ",
  "value": { "$": "0.5 * mass * pow(speed / 3.6, 2) / 1000" }
}
```

```chart {compare=baseline}
{
  "xAxis": { "type": "category", "data": { "$": "range(50)" } },
  "yAxis": { "type": "value" },
  "series": [{ "type": "line", "data": { "$": "exp(-rate * range(50))" } }]
}
```
````

`{ "$": "formula" }` may stand for any value in the body, but not for a key, and it is the only key of
its object. Body sizes: 5,000 characters for a `metric`, 20,000 for `params`, 100,000 for the others.

`metric`, `table` and `chart` take two attributes:

- `compare=baseline` also shows the result at the declared defaults, wherever it differs: struck
  through beside a metric, with the signed difference; struck through in a table's changed cells; as a
  faint series in a chart. A chart that compares may hold only `line`, `bar` and `scatter` series.
- `bind=live` (default) follows while a slider moves. `bind=commit` changes once, when the reader
  lets go. Use `commit` for a chart of thousands of points. Prose always follows live.

A redraw that a newer change has overtaken is dropped, and a picture drawn before comes back without a
draw.

### `metric`

`label` and `value` are required, `unit` is optional. `value` is a number, a text or a boolean.

### `table`

One of three bodies:

| Body | Use it for |
|---|---|
| `{ "columns": ["Year", "Owed"], "rows": [[1, { "$": "debt" }]] }` | cells written one by one; every row is as long as `columns` |
| `{ "columns": [{ "label": "Year", "values": { "$": "range(1, 11)" } }] }` | whole columns, each a list or a formula that gives an array; all of one length |
| `{ "data": "sales" }` | every column of a `data` block |

### `chart`

An [ECharts option](#diagrams-s3b) as plain JSON, with the refused keys of the `echarts` fence. It is
checked as written, and again after its formulas are evaluated, when it may hold at most 100,000
characters and [cost as much as any chart](#what-one-chart-may-cost). There are no functions in it. Without formulas, use an `echarts` fence.

### `data`

````markdown
```data {name=sales}
year,region,revenue
2024,North,120.5
2025,"South, and islands",95
```
````

It shows nothing in the page. `name` is required; `format=csv` or `format=json` is optional, and a body
that starts with `[` is JSON without it.

- **CSV** has a header row, and every row is as long as it. A cell is a number when JSON would write
  it so (`12`, `-0.5`, `1e3`; not `007` or `+1`), `true` and `false` are booleans, nothing is an
  empty cell, and the rest is text. A quoted cell is always text; `""` inside it is one quote. Spaces
  around a cell without quotes are dropped.
- **JSON** is an array of flat objects, one per row, of numbers, texts, booleans and `null` (empty). A
  name that a row leaves out is an empty cell.
- Column names are unique, 1 to 64 characters. A block holds at most 100,000 cells: its rows times its
  columns.

## Widgets

````markdown
```widget {height=240}
<svg id="plot" width="100%" height="200"></svg>
<script>
  playmd.onParams((values) => {
    document.getElementById("plot").style.opacity = values.speed / 120;
  });
</script>
```
````

The body runs in a sandboxed iframe. It sees a global `playmd` with
`params` (current values), `onParams(callback)`, and `setParam(name, value)`.
The page's theme arrives as CSS variables: `--pm-paper`, `--pm-ink`,
`--pm-accent-1` to `--pm-accent-n`, `--pm-font`. The widget has no network.
The message protocol is in
[execution-model](execution-model.md#the-widget-bridge).

## Code cells

````markdown
```python {run=auto}
import math
print(round(math.sqrt(2), 3))
```
````

- `run=auto` asks to run when the document opens; `run=manual` (default)
  shows a Run button. The attribute is a request. The host's policy decides
  ([ADR 0004](../decisions/0004-sandboxed-code-and-host-trust-policy.md)).
- `kernel=` picks one of the kernels the host configured. Without it, the host
  maps the language to a backend.
- `player` makes the cell draw its output as a step player instead of text
  (see [the frame protocol](execution-model.md#the-frame-protocol)).
- A cell never runs while its fence is open or while the stream is running.

## Containers

````markdown
::: {.notebook kernel=python3}
```python
x = 1
```

```python
x + 1
```
:::
````

All cells in a notebook share one kernel session and its state, in the order
they run.

### Columns

````markdown
:::: {.columns}
::: {.column width="40%"}
Left column
:::
::: {.column width="60%"}
Right column
:::
::::
````

`::: columns` and `::: column` mean the same. `width` is a percentage and is
optional. The most columns a row may hold, and the narrowest a column may be,
are set by the consumer's configuration, not by the syntax.

## Colour and highlight

```markdown
This is [important]{.red}, [softer]{.gray}, [on a green ground]{.bg-green},
[both]{.blue.bg-orange}, and ==marked==.
```

- The colour classes are `red`, `orange`, `yellow`, `green`, `blue`, `purple`
  and `gray`. A class with the prefix `bg-` sets the background. A span has at
  most one colour and one background.
- `==text==` is the yellow background.
- Each name maps to a theme token that the consumer supplies through
  `EngineTheme`. Nothing else passes through: a `style` attribute, an event
  attribute or a class outside the palette is dropped, and the text renders
  unstyled.
- Pandoc defines no colour classes, so this palette and the `bg-` prefix are
  playmd's own.

## Errors

A block that does not parse, or whose body fails its schema, becomes an error
box: the block kind, the line, the reason, and the original source underneath.
It never throws and never blanks the page. While a block is still streaming,
its error is held back and the block shows as loading.
