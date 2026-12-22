<!-- Written for playmd's tests (spec 004, data-model.md "Diagram fixture"). Each "## " heading
is a section that the tests read on its own. -->

## valid

Blocks per document, by kind.

```echarts
{
  "title": { "text": "Blocks per document" },
  "xAxis": { "type": "category", "data": ["math", "code", "dot", "d2"] },
  "yAxis": { "type": "value" },
  "series": [{ "type": "bar", "data": [12, 30, 4, 2] }]
}
```

Two lines with a legend.

```echarts
{
  "legend": {},
  "xAxis": { "type": "category", "data": ["Mon", "Tue", "Wed", "Thu"] },
  "yAxis": { "type": "value" },
  "series": [
    { "name": "server", "type": "line", "data": [3, 5, 4, 6] },
    { "name": "browser", "type": "line", "data": [1, 2, 4, 3] }
  ]
}
```

A pie with a string formatter, which stays a template.

```echarts
{
  "series": [{
    "type": "pie",
    "radius": "50%",
    "label": { "formatter": "{b}: {d}%" },
    "data": [{ "name": "drawn", "value": 7 }, { "name": "fallback", "value": 1 }]
  }]
}
```

## broken

```echarts
{
  "xAxis": { "type": "category" },
  "series": [{ "type": "bar", "data": [1, 2
}
```

## refused

```echarts
{ "series": [{ "type": "scatter", "symbol": "image://http://127.0.0.1:18112/hit?label=echarts-symbol", "data": [[1, 2]] }] }
```

```echarts
{ "graphic": [{ "type": "image", "style": { "image": "http://127.0.0.1:18112/hit?label=echarts-graphic" } }] }
```

```echarts
{ "geo": { "map": "world" } }
```

```echarts
{ "backgroundColor": { "image": "http://127.0.0.1:18112/hit?label=echarts-background" } }
```

```echarts
{ "toolbox": { "feature": { "dataView": { "iconUrl": "http://127.0.0.1:18112/hit?label=echarts-url" } } } }
```

```echarts
{ "series": [{ "type": "bar", "data": [1], "__proto__": { "polluted": true } }] }
```

## attributes

```echarts {width=900}
{ "series": [] }
```

## hostile

```echarts
{
  "title": { "text": "<script>alert(1)</script>", "subtext": "<img src=x onerror=alert(2)>", "link": "javascript:alert(3)" },
  "xAxis": { "type": "category", "data": ["<style>body{background:red}</style>", "b"] },
  "yAxis": { "type": "value", "axisLabel": { "formatter": "function () { alert(4) }" } },
  "series": [{ "type": "bar", "data": [1, 2], "label": { "show": true, "formatter": "\" onmouseover=\"alert(5)" } }]
}
```

## pathological

```echarts
PATHOLOGICAL
```
