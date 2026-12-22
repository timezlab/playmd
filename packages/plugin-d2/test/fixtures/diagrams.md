<!-- Written for playmd's tests (spec 004, data-model.md "Diagram fixture"). Each "## " heading
is a section that the tests read on its own. -->

## valid

A request through the pipeline.

```d2
reader -> server: request
server -> engine: draw
engine -> sealer: svg
sealer -> reader: picture
```

Containers and shapes.

```d2
server: {
  host
  cache: {shape: cylinder}
  host -> cache: poster
}
browser: {
  slot: {shape: rectangle}
}
server.cache -> browser.slot: sealed {style.stroke-dash: 3}
```

A sequence diagram.

```d2
shape: sequence-diagram
author -> document: write
document -> reader: render
reader -> document: scroll
```

## broken

```d2
a -> b
b: {
  label: fine
}
c ->
```

## attributes

```d2 {layout=elk}
a -> b
```

## hostile

```d2
pic: {icon: "http://127.0.0.1:18112/hit?label=d2-icon"}
img: {shape: image; icon: "http://127.0.0.1:18112/hit?label=d2-image"}
out: outside {link: "https://example.com/d2-link"}
markup: "<script>alert(1)</script> <img src=x onerror=alert(2)>"
styled: "<style>body{background:red}</style>"
tip: tooltip {tooltip: "\" onmouseover=\"alert(3)"}
pic -> img -> out -> markup -> styled -> tip
```

D2 refuses a `javascript:` link when it compiles; whatever it does, nothing may run.

```d2
run: click me {link: "javascript:alert(1)"}
```

## pathological

```d2
PATHOLOGICAL
```
