<!-- Written for playmd's tests (spec 004, data-model.md "Diagram fixture"). Each "## " heading
is a section that the tests read on its own. Mermaid draws only in a browser, so its pictures
are checked by the browser suite (packages/react/test-browser). -->

## valid

A flowchart.

```mermaid
flowchart LR
  parse[Parse] --> resolve[Resolve]
  resolve --> draw{Drawn here?}
  draw -->|yes| seal[Seal]
  draw -->|no| fallback[Fallback]
```

A sequence diagram.

```mermaid
sequenceDiagram
  participant Reader
  participant Server
  Reader->>Server: request
  Server-->>Reader: sealed picture
```

A class diagram.

```mermaid
classDiagram
  class Host {
    +side
    +draw(kind, block)
  }
  class Plugin
  Plugin --> Host : draws through
```

A state diagram.

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> ready
  ready --> drawn
  ready --> fallback
  drawn --> [*]
```

The older `graph` keyword for a flowchart.

```mermaid
graph TD
  source[Source] --> box[Box]
  box --> picture[Picture]
```

## broken

```mermaid
flowchart LR
  a --> b
  b --> --> c
```

## refused

```mermaid
mindmap
  root
    child
```

```mermaid
%%{init: {"securityLevel": "loose"}}%%
flowchart LR
  a --> b
```

```mermaid
---
config:
  securityLevel: loose
---
flowchart LR
  a --> b
```

## attributes

```mermaid {theme=dark}
flowchart LR
  a --> b
```

## hostile

```mermaid
flowchart LR
  run[click me] --> pic[image]
  click run "javascript:alert(1)"
  click pic "https://example.com/mermaid-link"
  markup["&lt;script&gt;alert(1)&lt;/script&gt; <img src=x onerror=alert(2)>"] --> styled["<style>body{background:red}</style>"]
```

## pathological

```mermaid
PATHOLOGICAL
```
