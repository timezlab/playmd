# Data model: Parameters, expressions and bound blocks

Phase 1 of [plan.md](plan.md). It extends [spec 003's](../003-visual-plugins/data-model.md) and
[spec 004's](../004-diagram-plugins/data-model.md) data models: an entity not named here is
unchanged. Decisions are in [research.md](research.md); signatures in
[contracts/public-api.md](contracts/public-api.md).

## Declarations (`plugin-params`, parsed from the document)

### Parameter

One entry of a `params` body, checked by a `zod/mini` schema per type. An unknown field is an error.

| Type | Field | Rule |
|---|---|---|
| all | `name` (the key) | the `name` of the language contract; unique in the document; not reserved |
| all | `type` | `range`, `number`, `select`, `toggle` or `text` |
| all | `default` | required; must pass the parameter's own value check |
| `range` | `min`, `max` | required finite numbers, `min` < `max` |
| `range` | `step` | optional, above 0, default 1; `default` lies on a step from `min` |
| `number` | `min`, `max` | optional finite numbers, `min` < `max` |
| `range`, `number` | `unit` | optional text, 1 to 20 characters |
| `select` | `options` | 1 to 100 numbers or texts of at most 64 characters, unique when written as text |
| `text` | `default` | matches `^[\w .\-]{0,64}$` |

Reserved names: `true`, `false`, every function of the language, `__proto__`, `constructor`, `prototype`.
`JSON.parse` keeps the last of two equal keys silently, so `parse` scans the top-level keys of the text
and refuses a repeated one.

### ParameterValue

`number | string | boolean`. **One check, `checkValue(parameter, value)`, for every source**: the
default, a control, the URL.

| Type | Passes when |
|---|---|
| `range` | finite, within `min` and `max`, on a step (tolerance 1e-9 of a step) |
| `number` | finite, within `min` and `max` where given |
| `select` | one of `options` |
| `toggle` | a boolean |
| `text` | matches `^[\w .\-]{0,64}$` |

### DataSet

| Field | Type | Rule |
|---|---|---|
| `name` | text | the block's `name` attribute; same rules and same name space as a parameter |
| `columns` | list of `{ name, cells }` | names unique, 1 to 64 characters; every column as long as the others |
| cell | number, text, boolean or empty | research R11 |

### Block bodies

| Kind | Body | Rule |
|---|---|---|
| `metric` | `{ label, value, unit? }` | `label` and `unit` are text; `value` is a number, text or boolean |
| `table` | `{ columns: text[], rows: value[][] }` | each row as long as `columns` |
| `table` | `{ columns: [{ label, values }] }` | `values` is an array; all of equal length |
| `table` | `{ data: name }` | every column of that data block |
| `chart` | an ECharts option | `plugin-echarts`' rules |

A `{ "$": "formula" }` may stand for any value above except a key and `data`. It is the object's only key
and its value is text; anything else is an error naming the path.

### Size limits

Characters of the body (`limits.maxSourceLength`): `params` 20,000; `metric` 5,000; `data`, `table` and
`chart` 100,000. A table shows at most `MAX_TABLE_CELLS` (4,000) cells, and a data block holds at most
`MAX_DATA_CELLS` (100,000). What a chart may hold is `plugin-echarts`' to say (research R9).

## Evaluation (`plugin-params`)

### Formula

| Field | Type | Rule |
|---|---|---|
| `source` | text | at most `MAX_FORMULA_LENGTH` |
| `tree` | node | number, text, boolean, name, unary, binary, conditional, call: nothing else |
| `names` | set of text | the parameters and data blocks it reads |
| `isRounded` | boolean | its last step rounds (number format, rule 2) |

### Evaluated value

`{ ok: true, value }` or `{ ok: false, reason }`. An array value carries, when it came from `col`, its
column name and row numbers, kept by `where`, for error texts.

### Budget

Steps left in this pass over the document (`MAX_DOCUMENT_STEPS`) and in this evaluation
(`MAX_EVAL_STEPS`). Passed down, never global. What the page shows is paid from the document's steps
too: `SHOWN_STEPS` per value in a sentence or part of a metric, `CELL_STEPS` per table cell,
`PICTURE_STEPS` per picture and `ITEM_STEPS` per single value in its body, `CHARACTER_STEPS` per character
of a text in a table or a picture; twice as much in a block that compares (research R3).

### BoundDocument

The document's parameters, data sets and bound blocks in document order. Built by the binder from
the parsed blocks, and again in the browser from the JSON of `DocumentBinding.document`.

| Field | Type | Note |
|---|---|---|
| `parameters` | `Parameter[]` | in document order |
| `data` | `DataSet[]` | |
| `blocks` | `{ id, kind, spec, live, compare }[]` | `id` is the block's index among the document's blocks; `live` is false for `bind=commit` |

| Method | Gives |
|---|---|
| `open()` | the pass at the defaults, made once |
| `next(previous, live, committed)` | the pass for new values. A block whose values did not change keeps the entry it had, and still pays its steps |
| `contentOf(id, pass)` | the `BlockResult` of one block: content (hast), a `BoundBody`, or an error |

The same code runs on a server and in a browser.

**Its JSON** holds exactly these fields. It is data the document's author wrote, so nothing in it is
trusted: the browser parses the formulas again.

## Reader state (`plugin-params/react`)

### ParamsStore

One per document instance on the page. Plain TypeScript.

| Field | Type | Rule |
|---|---|---|
| `live` | name → value | starts at the defaults; each write passes `checkValue`, or is dropped |
| `committed` | name → value | copied from `live` on commit |
| `results` | id → `BlockResult` or none | none while every value the block reads equals its default |

```text
input event ── checkValue ok ──> live ──> pass over the live blocks that read it
            └─ fails ──> the control is marked invalid; no value changes
change event ──> committed = live ──> pass over the commit blocks that read it ──> URL
new document ──> keep each value the new declaration allows; the rest go to their default
```

A pass has one budget, goes in document order, and notifies only the blocks whose result changed.
Baseline results are computed once and kept.

### URL segment

`<prefix>.<name>=<value>`: the name and value percent-encoded, booleans as `true` and `false`. Read by
declared name only; the value is turned into the parameter's type and passes `checkValue`, or the
segment is dropped. When a name stands more than once, the last one counts, right or wrong. Written only
for values that differ from the default.

### LatestDraw

One per chart. At most one draw running and one request waiting; a newer request replaces the waiting one. The page
rests after every draw, also when nothing waited, so a slider that moves again at once is free too.

```text
idle ── request ──> drawing ── done, none newer ──> show the result ──> resting
                    drawing ── request ──> drawing + waiting ── done ──> drop the result ──> resting
resting ── request ──> resting + waiting
resting ── min(d, 250) ms pass ──> drawing when a request waits, or else idle
```

### DrawTurns

One per page, shared by every `LatestDraw`: one picture draws at a time, in the order they asked, and the
next one starts after the rest of the one before. A request that was replaced while it waited draws the
newer value on its turn.

## Changed entities (core)

### BlockKind (changed, additive)

`DrawnBlockKind | LayoutBlockKind | BoundBlockKind`; a drawn kind may have `bind`.

### Stage 4b: bind (new)

Runs once per tree, after every block is resolved, and only when the text is complete and a plugin has a
`binder`.

| `BoundContent` | The element becomes |
|---|---|
| `content` | the same `playmd-block` or `playmd-inline`, holding `children`, with `bound: { id }` |
| `body` | `kind.bind(body)`: a ready block with the new spec, whose `source` is the spec as canonical JSON, with `bound: { id, drawn }`; stage 5 draws it. A refusal is an error box |
| `error` | the error box, with the document line |
| `literal` | its source as text |
| none (a kind that is not bound) | unchanged |

A tree that already has `data.playmdDocument`, or whose blocks are already `bound`, is left alone:
`MarkdownHooks` resolves one tree more than once.

`input.source` keeps the text of the document, so error and fallback boxes show what the author wrote.

### Block states

Unchanged, with one exception: while the text is incomplete, a prose binding is its source as text, not
a pending box.

## Fixtures

| File | Holds |
|---|---|
| `packages/plugin-params/test/fixtures/params.md` | the README example, a prose binding, a decay chart, a loan table, a CSV block with a filtered sum; the document of SC-004 to SC-008 |
| `.../params-values.json` | every value of it at the defaults and at two other settings, computed by a separate script that shares no code with the interpreter (SC-008) |
| `.../adversarial.json` | formulas, bodies, data and URL values with the expected refusal (US2, SC-002) |
| `apps/docs/content/params.md` | the page of the docs app |
