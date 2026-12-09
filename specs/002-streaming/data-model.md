# Data model: Streaming

Types and values this slice adds. Field rules are canonical here; tasks cite them as
`data-model.md` `Entity.field`.

## `Block` (core)

One run of the normalized text, parsed on its own (ADR 0008 stage 1).

| Field | Type | Rule |
|---|---|---|
| `text` | `string` | Non-empty. The `text` of all blocks, joined in order, equals the normalized input exactly (FR-003). |
| `start` | `number` | Offset of `text` in the normalized input; `blocks[i + 1].start === blocks[i].start + blocks[i].text.length`. |
| `closed` | `boolean` | `true` unless this is the last block and it lacks a final blank line or holds an open fence or container. A last line with no line ending is never classified as a fence line (FR-005). |
| `tooDeep` | `boolean` | `true` only for a top-level container whose nesting exceeds `MAX_CONTAINER_DEPTH` (8). Such a block is rendered with the syntax off (FR-016). Always `false` when the syntax is off. |
| `kind` | `"container" \| "flow"` | `"container"` for a top-level container region (opener to closer, or to the end of the text if unclosed); `"flow"` for everything else. |

## `SplitResult` (core)

| Field | Type | Rule |
|---|---|---|
| `blocks` | `readonly Block[]` | As above. Empty for empty input. |
| `hasDefinitions` | `boolean` | `true` when `marked`'s lexer found a link reference definition outside code, or the text holds a footnote reference or definition (`[^label]`, label of word characters and `-`, at most 200). Drives FR-003a. |

`splitBlocks(text, { syntax })` never throws (FR-007) and does not normalize: the caller passes
text from stage 0.

## `Plugin` (core, extended)

| Field | Type | Rule |
|---|---|---|
| `name` | `string` | As in S1. |
| `blockKinds` | `readonly BlockKind[]` | As in S1. |
| `syntax` | `boolean \| undefined` | New. When any plugin in `plugins` sets it, the container, span and `==` syntax is on (FR-012). |

## `CoreOptions` and `Options` (extended)

| Field | Where | Type | Rule |
|---|---|---|---|
| `plugins` | core and react | `readonly Plugin[] \| null \| undefined` | Each entry is an object with a string `name`; anything else throws the message in research R3. |
| `isStreaming` | react only | `boolean \| null \| undefined` | Absent or false: the S1 path (FR-001). True: split, memo, repair of the last block, incomplete signal on (FR-019). |

## Container node

mdast `containerDirective` from `mdast-util-directive`; in hast, a `div` element.

| Field | Rule |
|---|---|
| block kind | The first class in the attributes, or the bare word after the colons (FR-014). Empty when neither is given. |
| hast `properties` | Empty: no attribute from the document is copied (FR-014). |
| hast `data.playmd` | `{ kind: string, attributes: Record<string, string> }` for plugins to read. |
| depth | Top-level containers start at 1; `MAX_CONTAINER_DEPTH = 8`. |

## Span node

mdast `textDirective` with an empty name; in hast, a `span` element.

| Field | Rule |
|---|---|
| `className` | Only `PALETTE` classes: at most one of `red orange yellow green blue purple gray`, and at most one of the same with `bg-`; the first of each kind wins. Absent when none is left (FR-017). |
| other properties | None: id, `style`, `on*` and other keys are dropped. |

## Highlight node

mdast `highlight` (our handler); in hast, a `mark` element with no properties (FR-018).

## Incomplete signal (react)

| Value | Rule |
|---|---|
| `useIsIncomplete()` | `true` inside a block while `isStreaming` is true or the block is not `closed`; `false` otherwise, and `false` outside a streaming render (FR-019, FR-020). |

## Equality of options (react)

`sameOptions(previous, next)`: the rule in research R8. It is the single definition used by
`Markdown`'s memo, each block's memo and `MarkdownHooks` (FR-023, FR-027).
