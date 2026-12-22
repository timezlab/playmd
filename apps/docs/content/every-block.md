# Every visual block

Written for playmd's docs app (spec 004, US5). Every block below is drawn on the server, except
the Mermaid diagram, which shows its source until the browser draws it.

## Math

Inline math $e^{i\pi} + 1 = 0$, and a block:

$$
\sum_{k=1}^{n} k = \frac{n(n+1)}{2}
$$

## Code

```ts
const blocks = ["math", "code", "columns", "ink", "diagrams"];
console.log(blocks.length);
```

## Columns and ink

:::: columns
::: {.column width="50%"}
[Server drawn]{.green}: math, code and three diagram engines.
:::
::: {.column width="50%"}
==Browser drawn==: Mermaid, after the page loads.
:::
::::

## D2

```d2
markdown -> parse -> resolve
resolve -> draw: on the server
draw -> seal -> page
```

## Graphviz

```dot
digraph pipeline {
  rankdir=LR;
  parse -> resolve -> draw -> seal;
  resolve -> fallback [label="not here"];
}
```

## ECharts

```echarts
{
  "title": { "text": "Blocks on this page" },
  "xAxis": { "type": "category", "data": ["math", "code", "diagrams"] },
  "yAxis": { "type": "value" },
  "series": [{ "type": "bar", "data": [2, 1, 4] }]
}
```

## Mermaid

```mermaid
flowchart LR
  server[Server HTML] --> browser[Browser]
  browser --> drawn[Mermaid drawn]
```
