# Code fence info strings: language first, a bare key is a flag

**Status:** accepted
**Date:** 2026-12-09
**Deciders:** the project owner (answered the S3 clarification on 2026-12-09, spec 003)

## Context

playmd has two places where a block carries attributes:

- a fenced div or a span takes Pandoc's form, `{#id .class key=value}`
  ([ADR 0007](0007-pandoc-attribute-syntax-for-containers-spans-highlight.md));
- a code fence takes `lang {key=value key="quoted value" flag}`, as
  [block-format](../reference/block-format.md) already wrote it: the language
  first, then an optional list in braces where a bare key is a flag meaning
  `true`.

Pandoc has no bare flag, and reads a fence's language as a class
(```` ```{.python} ````). So the spec held two attribute forms, logged in
[tech-debt](../tech-debt.md) with the trigger "S3 starts". S3a is the first
slice that parses the info string in code (`parseInfoString` in
`@playmd/core`), so the form had to be settled before it shipped.

## Decision

- A code fence's info string is the language, then an optional attribute list:
  ```` ```lang {key=value key="quoted value" flag} ````.
  - Keys and bare values are tokens of `[\w.-]+`; a value with anything else is
    quoted.
  - A bare key is a flag, `true`.
  - A malformed list keeps the language and gives no attributes, with a reason
    the error box can show. It never throws.
- Fenced divs and spans keep Pandoc's form (ADR 0007). The two forms are not
  merged.

## Why

- Agents and GitHub write ```` ```python ```` with the language first. A form
  that puts the language anywhere else breaks every fence an agent already
  writes, and GitHub's own highlighting with it.
- The cell attributes to come (`run`, `kernel`, `player`, S5 to S7) are mostly
  switches. `run` reads better than `run=true`, and Pandoc's form has no way to
  say it.
- A fence is a block whose language picks the kind. A fenced div has no
  language, so a class is the natural way to name its kind there.

## Alternatives considered

- **Pandoc's form for fences too** (```` ```{.python run=true} ````): one
  grammar, but every existing fence changes, GitHub stops highlighting them, and
  a flag costs `=true`. Rejected.
- **Free text after the language**, as many renderers treat it: no grammar, so
  no error to show for a typo. Rejected.

## Consequences

- `parseInfoString` in `@playmd/core` is the one reader. Plugins read
  `BlockInput.language` and `BlockInput.attributes`, never the raw string.
- The tech-debt entry "Code fence info strings are not Pandoc attributes" is
  closed by this ADR.
- An author who writes Pandoc's form on a fence (```` ```{.python} ````) gets a
  fence with no known language: a plain code block, not an error.

## Revisit if

- A consumer needs an id or classes on a code fence that its kind cannot take
  as attributes.
- CommonMark or GitHub adopt an attribute syntax for fences.
