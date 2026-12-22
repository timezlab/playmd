<!-- Written for playmd's tests (spec 004, data-model.md "Diagram fixture"). Each "## " heading
is a section that the tests read on its own. -->

## valid

A small pipeline.

```dot
digraph pipeline {
  rankdir=LR;
  parse -> resolve -> draw -> seal -> emit;
}
```

Clusters, shapes and edge labels.

```dot
digraph clusters {
  subgraph cluster_server { label="server"; host; cache [shape=cylinder]; }
  subgraph cluster_browser { label="browser"; slot [shape=box]; }
  host -> cache [label="poster"];
  cache -> slot [label="sealed", style=dashed];
}
```

An undirected graph with records.

```dot
graph records {
  node [shape=record];
  a [label="{name|kind|line}"];
  b [label="<left> in|<right> out"];
  a -- b:left;
}
```

## broken

```dot
digraph broken {
  a -> b
  b ->
}
```

## attributes

```dot {layout=neato}
digraph { a -> b }
```

## hostile

```dot
digraph hostile {
  run [URL="javascript:alert(1)", label="click me"];
  pic [image="http://127.0.0.1:18112/hit?label=dot-image", label="image"];
  link [href="https://example.com/dot-href", target="_top"];
  markup [label="<script>alert(1)</script> <img src=x onerror=alert(2)>"];
  styled [label="<style>body{background:red}</style>"];
  tip [tooltip="\" onmouseover=\"alert(3)", label="tooltip"];
  run -> pic -> link -> markup -> styled -> tip;
}
```

## pathological

A wide graph close to the size cap: every node linked to many others.

```dot
digraph wide {
  PATHOLOGICAL
}
```
