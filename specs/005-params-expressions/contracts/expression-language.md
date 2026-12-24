# Contract: the expression language

The language of `{{ ... }}` in prose and `{ "$": "..." }` in a JSON body. Evaluated only by
`packages/plugin-params/src/expression/` (ADR 0003). Reasons are in [research.md](../research.md) R2
and R3. `docs/reference/block-format.md` takes over this page when the slice closes (FR-032).

## Grammar

```text
formula     = conditional
conditional = or [ "?" conditional ":" conditional ]
or          = and { "||" and }
and         = equality { "&&" equality }
equality    = comparison { ( "==" | "!=" ) comparison }
comparison  = sum { ( "<" | "<=" | ">" | ">=" ) sum }
sum         = product { ( "+" | "-" ) product }
product     = unary { ( "*" | "/" | "%" ) unary }
unary       = ( "-" | "!" ) unary | primary
primary     = number | text | "true" | "false" | name | call | "(" conditional ")"
call        = function-name "(" [ conditional { "," conditional } ] ")"
number      = digits [ "." digits ] [ ( "e" | "E" ) [ "+" | "-" ] digits ]
text        = '"' ... '"' | "'" ... "'"      with \" \' and \\ as the only escapes
name        = letter-or-underscore { letter | digit | underscore }      ASCII, at most 64
```

There is no assignment, member access, index, array literal, comment, or call on anything but a
function name. Space and line breaks between tokens mean nothing.

## Values

| Type | From | Shown in prose or a metric |
|---|---|---|
| number | literals, `range`, `number` and numeric `select` parameters, data | the number format below |
| text | literals, `text` and `select` parameters, data | as it is |
| boolean | `true`, `false`, comparisons, `toggle` parameters, data | `true` or `false` |
| array | `range`, `col`, `where`, any operation on an array | an error: `an array of 50 values has no single value to show` |
| empty | an empty cell of a data block, only inside an array | an error where a number is needed |

A data block's name is not a value: it may stand only as the argument of `col` and `len`.

## Operators

| Operator | Takes | Element by element |
|---|---|---|
| `+ - * / %`, unary `-` | numbers | yes |
| `< <= > >=` | numbers | yes |
| `== !=` | two values of one type; an empty cell equals nothing | yes |
| `&& \|\| !` | booleans; the right side is not evaluated when a single left value decides | yes |
| `? :` | a single boolean before `?`; only the chosen side is evaluated | no |

`%` keeps the sign of its left side, as in JavaScript. With one array, the other operand goes with every
element; two arrays must have equal lengths.

## Functions

| Function | Gives |
|---|---|
| `abs(x)` `floor(x)` `ceil(x)` `sqrt(x)` `log(x)` `exp(x)` | the number function, element by element; `log` is the natural logarithm |
| `round(x)` `round(x, digits)` | halves away from zero; `digits` is a whole number, 0 to 10; element by element. A result that would need more than 15 significant digits is `x` itself |
| `pow(x, y)` | `x` to the power `y`, element by element |
| `min(a)` `max(a)` | the smallest or largest item of a non-empty array |
| `min(x, y, ...)` `max(x, y, ...)` | the smallest or largest argument, element by element |
| `sum(a)` | the sum; 0 for an empty array |
| `mean(a)` | the average of a non-empty array |
| `len(a)` | the number of items, or of a data block's rows |
| `range(n)` `range(start, end)` `range(start, end, step)` | numbers from `start` (0) up to, not including, `end` |
| `col(data, "name")` | one column of a data block |
| `where(a, condition)` | the items of `a` whose condition is `true`; both have the same length |

## Limits

`MAX_FORMULA_LENGTH`, `MAX_FORMULA_DEPTH`, `MAX_EVAL_STEPS`, `MAX_ARRAY_LENGTH`, `MAX_DOCUMENT_STEPS`:
research R3, with what a shown value, a picture and a long text cost. Passing one is an error value like
any other.

## Errors

An evaluation returns a value or a reason, and never throws. A result that is not finite is an error.
Reasons are written for the author of the document, often an agent, and name the way out:

| Input | Reason |
|---|---|
| `sped * 2` | `unknown name "sped"` |
| `window.x` | `unexpected "." at character 7` |
| `2 ^ 3` | `unexpected "^" at character 3; use pow(x, y)` |
| `a = 5` | `unexpected "=" at character 3; use == to compare` |
| `"a" * 2` | `* needs numbers, got text` |
| `1 / 0` | `the result is not a finite number` |
| `range(5) + range(6)` | `arrays of 5 and 6 items cannot be combined` |
| `sum(col(sales, "revenue"))` with a bad cell | `column "revenue", row 3 is "n/a", not a number` |
| `range(1000000000)` | `an array can hold at most 10,000 items` |
| a formula over the step limit | `the formula needs more than 100,000 steps` |
| a chart the document's steps no longer pay for | `the pictures and formulas of this document need more than 1,000,000 steps; this one no longer fits` |

## Showing a number

1. `-0` is `0`.
2. If the formula ends in `round`, `floor` or `ceil`, or in a `? :` whose two sides do: all its digits. So
   is a number the author wrote as it is: in a body, or in a data block shown whole by a table.
3. Otherwise four significant digits, or as many as the whole part has: 166.666… is `166.7`,
   1234567.8 is `1,234,568`.
4. A comma every three digits when the whole part has five or more: `2024`, `12,500`.
5. A difference follows rule 3 and carries its sign: `+208.3`, `-12`.
6. From 1e21 on, and below 1e-6, the number has an exponent: `1.235e25`, `1e-9`.
