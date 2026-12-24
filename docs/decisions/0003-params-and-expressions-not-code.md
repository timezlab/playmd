# Make interactivity parameters and expressions, not code

**Status:** proposed
**Date:** 2026-12-08
**Deciders:** Liam (to confirm)

## Context

The headline feature is "change a parameter and see what changes". Most of
that needs no program: a slider sets a number, a formula uses it, a chart or a
metric shows the result. Documents also arrive from authors the host does not
control, above all from agents in chat. remark-directive's README says
directives work well when you control who authors the content and badly when
you do not [verified, prior-art]. Code that runs the moment a page opens is
therefore the wrong default for the common case.

## Decision

Tier 1 of playmd is declarative. A `params` block declares typed controls;
`data`, `metric`, `table` and `chart` blocks bind to them with `{{ expr }}` in
prose and `{ "$": "expr" }` inside a JSON body. An expression is parsed to a
syntax tree and walked by an interpreter in `plugin-params`. The language has
numbers, strings, booleans, arrays, a fixed set of operators, and a
whitelist of functions (`min max abs round floor ceil sqrt pow log exp sum mean
range len col where`). It has no variables to assign, no loops, no
user-defined functions, no access to host objects, and two limits (evaluation
steps, array length). Bodies are JSON, not YAML. Reader state lives in memory
and the URL hash and is never written back. `compare=baseline` shows the
default value as a ghost with the difference. `bind=commit` delays
re-evaluation for slow blocks, and a newer change cancels an older one.

This holds for every source of document, because the tier can do nothing harm
by construction. [Block format](../reference/block-format.md) has the syntax.

## Alternatives considered

- **JavaScript expressions through `new Function` or `eval`** — rejected: it
  runs arbitrary code in the host page's origin.
- **Sandbox every expression in an iframe** — rejected: a slider would pay the
  start-up of a frame, no server could render a poster from it, and the
  interaction would lag.
- **An existing expression language (JSONLogic, CEL, a jsep-based
  interpreter)** — not evaluated yet [unverified]. The first task of S4 is a
  one-page comparison; if one fits, use it instead of writing an interpreter.
  This ADR's requirements (whitelist, step limit, no host access, readable by a
  person) are the test it must pass.
- **Observable-style reactive JS cells** (Quarto `ojs`) — rejected as the
  default: they are code and need the sandbox. They may arrive later as a
  widget syntax.

## Consequences

**Better:**

- Sliders, formulas and charts work on every document, including chat, with no
  consent prompt and no sandbox.
- A server can render the poster of a bound block from default values.
- The attack surface is one small interpreter, which can be fuzzed and
  tested exhaustively.

**Worse:**

- The language cannot express everything. A user who needs a loop must write a
  widget or a code cell.
- A new interpreter is code to maintain and to harden, unless S4's comparison
  finds one to adopt.
- JSON bodies are stricter to hand-write than YAML.

**Must now be true:**

- Only `packages/plugin-params/src/expression/` evaluates expressions.
- No `eval`, `new Function` or `Function(` call exists in the repo outside the
  sandbox's generated frame document. Enforced with a Biome rule if it offers
  one (check in S1), otherwise with a test that greps the source.
- Evaluation step and array limits are named constants (`MAX_EVAL_STEPS`,
  `MAX_ARRAY_LENGTH`), and exceeding one yields an error value, not a hang or
  a throw.
- A value substituted into a code cell is a number, a toggle, a `select`
  option, or `text` matching `^[\w .\-]{0,64}$`.
- No code path writes a parameter value into the document.

## Revisit if

Authors keep reaching for widgets to do something simple, such as a loop over a
small range: that is a signal the language is too small. Or S4's comparison
finds an expression language that meets the requirements and makes the
interpreter unnecessary.

## Amendment, 2026-12-22: the comparison of S4

The decision stands, and its fallback applies: `plugin-params` gets its own interpreter. The first
task of S4 compared the existing languages against this ADR's requirements before any interpreter
code was written. Each package was installed in a scratch folder with install scripts off, its
source searched for `new Function`, and the same formulas run through it
([spec 005, research R1](../../specs/005-params-expressions/research.md)) [verified].

| Package | Fails |
|---|---|
| `json-logic-engine` 5.0.10 | not readable by a person (a formula is a JSON tree), no limit on steps |
| `json-logic-js` 2.0.5 | the same format; not probed |
| `@marcbachmann/cel-js` 8.0.0 | `speed * 2` is a type error and `1 / 2` is `0`; no limit on steps while running |
| `jse-eval` 1.5.2 on `jsep` | reaches host functions (`constructor`, methods of text and arrays); no limit on steps |
| `expr-eval-fork` 3.0.3 | host access, a `new Function` path, and functions a document defines, so recursion |
| `expr-eval` 2.0.2 | three open advisories on its latest version |
| `filtrex` 3.1.0 | compiles with `new Function` (rule 2 of `AGENTS.md`) |

`mathjs` was not probed: it parses assignments and function definitions, the opposite of a closed
list [single source].

Two points of the decision became more exact:

- **Five limits, not two.** Steps and array length bound one formula. The length and the nesting of a
  formula, and the steps of one pass over the whole document, are bounded as well, because a document
  can hold thousands of formulas that each stay under the limit. What the page shows is paid from the
  document's steps too: rendering a value takes longer than computing it. The values and how they were
  measured are in [block-format](../reference/block-format.md#limits) and
  [render-cost](../reference/render-cost.md#s4-parameters-and-formulas).
- **Element by element.** Operators and number functions apply to each item of an array, which is how
  `exp(-rate * range(50))` gives a curve without a loop. The list of functions is the one above;
  `round` takes an optional number of digits, and `range` an optional start and step.
- **The grep test exists.** `packages/core/test/no-code-from-text.test.ts` fails when `eval(`,
  `new Function` or `Function(` appears in the `src/` of any package.

Recorded with spec 005 on 2026-12-22, before the first line of the interpreter; the last sentence on
limits and the point on arrays were added when the slice was built, the same day.
