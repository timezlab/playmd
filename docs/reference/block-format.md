# Block format

**Partly built.** S2 parses fenced divs, spans and highlight, behind a plugin;
S3a builds the code fence info string and the static blocks: math, code,
columns and ink; S3b builds the diagrams: D2, Graphviz, ECharts and Mermaid
(below). The tier-1 to tier-3 kinds and inline bindings are still proposed;
S4 to S7 build them. When code and this page disagree, the code is right. This
page is also the source for the instructions an agent reads to write valid
blocks (S9), so it names what is allowed and what is not.

## Forms

| Form | Example | Used for |
|---|---|---|
| Fenced code block | ```` ```metric {compare=baseline} ```` | one block with a body |
| Fenced div | `::: {.columns}` ... `:::` | grouping and layout, other blocks inside |
| Span | `[text]{.red}` | colour a few words inside a sentence |
| Highlight | `==text==` | a yellow background behind a few words |
| Inline binding | `{{ round(speed * 2) }}` | a value inside a sentence |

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
| `params` | 1 | JSON object of parameter declarations | none | S4 |
| `data` | 1 | CSV or JSON | `name` | S4 |
| `metric` | 1 | JSON: `label`, `unit`, `value` | `bind`, `compare` | S4 |
| `table` | 1 | JSON: columns and rows, bindable | `bind`, `compare` | S4 |
| `chart` | 1 | ECharts option as JSON, bindable | `bind`, `compare` | S4 |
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
| `echarts` | an ECharts option as JSON | server and browser | an attribute; not JSON; a key `image`, `graphic`, `geo` or `map`, a key ending in `Url`, an `image://` string, or a `__proto__`, `constructor` or `prototype` key |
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

## Parameters

```params
{
  "speed": { "type": "range", "min": 0, "max": 120, "step": 5, "default": 60, "unit": "km/h" },
  "mass":  { "type": "range", "min": 500, "max": 3000, "step": 100, "default": 1200, "unit": "kg" }
}
```

| Type | Fields | Control |
|---|---|---|
| `range` | `min`, `max`, `step`, `default`, `unit` | slider |
| `number` | `min`, `max`, `default`, `unit` | numeric field |
| `select` | `options`, `default` | dropdown |
| `toggle` | `default` | switch |
| `text` | `default` | text field, limited to the characters `[\w .\-]`, at most 64 |

A parameter's current value is reader state: in memory and in the URL hash,
never written to the document. The declared `default` is the baseline that
`compare` shows.

A value that is substituted into the source of a code cell (`{{n}}` inside a
`python` block) must be a number, a toggle, a `select` option, or a `text`
within the character limit above. Anything else is refused, so a text field
cannot inject code into a cell.

## Expressions

An expression appears as `{{ ... }}` in prose, or as `{ "$": "..." }` for a
value inside a JSON body. It is parsed to a syntax tree and walked by an
interpreter. There is no `eval`, no `new Function`, no user-defined function,
no property access on host objects.

Proposed contents (settled in S4, after the comparison in
[ADR 0003](../decisions/0003-params-and-expressions-not-code.md)):

- Values: numbers, strings, booleans, arrays.
- Operators: `+ - * / %`, comparisons, `&& || !`, `? :`, parentheses.
- Names: parameters, and `data` blocks by their `name`.
- Functions, a fixed whitelist: `min max abs round floor ceil sqrt pow log exp
  sum mean range len col where`.
- Two limits, both named constants (`MAX_EVAL_STEPS`, `MAX_ARRAY_LENGTH`), with
  values set in S4: a count of evaluation steps per expression, and a cap on
  array length. Exceeding either gives an error value, not a hang.

Open for S4: whether arithmetic between a number and an array, and functions
such as `exp`, apply element by element (the chart example below assumes it);
whether trigonometric functions join the whitelist; the exact signatures of
`col` and `where`.

## Bound blocks

````markdown
```metric {compare=baseline}
{
  "label": "Kinetic energy",
  "unit": "kJ",
  "value": { "$": "0.5 * mass * pow(speed / 3.6, 2) / 1000" }
}
```

```params
{ "rate": { "type": "range", "min": 0.01, "max": 0.5, "step": 0.01, "default": 0.1 } }
```

```chart {compare=baseline}
{
  "xAxis": { "type": "category", "data": { "$": "range(50)" } },
  "yAxis": { "type": "value" },
  "series": [{ "type": "line", "data": { "$": "exp(-rate * range(50))" } }]
}
```
````

- `compare=baseline` draws the value at the declared defaults as a ghost (a
  faint series or a struck-through number) and the difference beside the live
  value.
- `bind=live` (default) re-evaluates while a slider moves. `bind=commit`
  re-evaluates on release. Use `commit` for anything slow, and for code cells
  that depend on a parameter. A newer change cancels an older one that has not
  finished ("latest wins").
- A chart body is an ECharts option as plain JSON. There are no functions in
  it, which is also the rule in learning's diagram engine.
- Prose bindings work only in a document that declares `params`; elsewhere
  `{{` is literal text (proposed, [playmd](../product/playmd.md#open-questions)).
  A literal `{{` inside such a document is written `\{{`.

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
