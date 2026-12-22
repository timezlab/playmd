# playmd

Markdown that plays: a plugin-based renderer where a fenced block can be a
chart, a slider that changes a number, a Python or C cell with real output, or
a step-by-step player for an algorithm.

> **Status: in progress, nothing published yet.** Built: markdown with
> react-markdown's props, streaming, and static blocks (math, code, columns,
> ink, D2, Graphviz, ECharts, Mermaid), drawn on a server or in the browser.
> Next: parameters and expressions. Sandboxed code and kernels come after (see
> the [roadmap](docs/product/roadmap.md)).

## Why

- **react-markdown renders text.** A reader cannot change a parameter and see
  what changes.
- **Streamdown renders chat, on the client.** It is `"use client"` and its link
  and image defaults allow every prefix.
- **MDX and Quarto run code that the author trusts.** Neither fits a document an
  agent just wrote.

playmd takes react-markdown's plugin model and prop names, adds a trust ladder
for interactive and executable blocks, and works for documents and chat alike.

## What a document looks like

(Proposed: the `params` and `metric` blocks arrive with slice S4. See
[block-format](docs/reference/block-format.md).)

````markdown
```params
{
  "speed": { "type": "range", "min": 0, "max": 120, "step": 5, "default": 60, "unit": "km/h" },
  "mass":  { "type": "range", "min": 500, "max": 3000, "step": 100, "default": 1200, "unit": "kg" }
}
```

```metric {compare=baseline}
{
  "label": "Kinetic energy",
  "unit": "kJ",
  "value": { "$": "0.5 * mass * pow(speed / 3.6, 2) / 1000" }
}
```
````

Drag `speed` and the metric moves, with the default value shown as a ghost
and the difference beside it. At the defaults it reads 166.7 kJ. No code runs:
the expression goes through a small interpreter with a whitelist of functions.

Code is a separate, explicit step. ```` ```python {run=auto} ```` is a request
to run on open; the host's policy decides whether it does, based on where the
document came from ([ADR 0004](docs/decisions/0004-sandboxed-code-and-host-trust-policy.md)).

## Where to read next

| You want | Read |
|---|---|
| The product: problem, goals, non-goals | [docs/product/playmd.md](docs/product/playmd.md) |
| The order of work | [docs/product/roadmap.md](docs/product/roadmap.md) |
| The intended package map | [ARCHITECTURE.md](ARCHITECTURE.md) |
| Why each choice was made | [docs/decisions/](docs/decisions/) |
| Everything else | [docs/index.md](docs/index.md) |

## Name

playmd = play + md. "Play" covers what the engine does beyond rendering:
interact with a widget, run a cell, step through a program. The name was
chosen on 2026-12-08 ([ADR 0001](docs/decisions/0001-own-monorepo-named-playmd.md)).
Package scope `@playmd`, Python module `playmd`, header `playmd.h`.

## Working on this repo

Read [AGENTS.md](AGENTS.md) first. It is the entry point for people and for
agents.
