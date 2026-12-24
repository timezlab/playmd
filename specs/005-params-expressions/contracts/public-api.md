# Contract: public API added in S4

This file adds to [spec 004's contract](../../004-diagram-plugins/contracts/public-api.md). Shapes are
in [data-model.md](../data-model.md), decisions in [research.md](../research.md). Each package's
`public-api.test.ts` checks its export list.

## `@playmd/core`

No export is removed or renamed, and every kind and plugin of S1 to S3b type-checks unchanged.

```ts
interface Plugin {
  // ...
  /** Evaluates the document's bound blocks (R5). At most one plugin in `plugins` has it. */
  readonly binder?: DocumentBinder | undefined;
}

/** Pure and synchronous. A throw makes every bound block an error box. */
interface DocumentBinder {
  /**
   * Every matched block in document order, failed ones too: a wrong `params` still counts.
   * A block's index in the list is its id for the rest of the pipeline.
   */
  bind(blocks: readonly ResolvedBlock[]): DocumentBinding;
}

interface DocumentBinding {
  /** What each bound block shows with every parameter at its default. */
  readonly blocks: ReadonlyMap<ReadyBlock, BoundContent>;
  /** Plain JSON for the browser; absent when the document declares no parameter. */
  readonly document?: unknown;
}

type BoundContent =
  | { readonly state: "content"; readonly children: ElementContent[] }
  | { readonly state: "body"; readonly body: BoundBody }
  | { readonly state: "error"; readonly reason: string; readonly line?: number }
  | { readonly state: "literal" };

interface BoundBody {
  readonly value: unknown;               // the spec with every formula replaced by its value
  readonly compare: boolean;             // the block has compare=baseline
  readonly baseline?: unknown;           // the same at the defaults; absent when nothing differs
}

/** A kind whose content comes from the binder. A plugin with one must have a `binder`. */
interface BoundBlockKind<Spec = unknown> extends BlockKindBase<Spec> {
  readonly bound: true;
}

interface DrawnBlockKind<Spec = unknown> {
  // ...
  /**
   * Set on a drawn kind whose body may hold formulas. `parse` then gives plain JSON, the binder
   * replaces its formulas, and `bind` checks the values and makes the spec `draw` receives.
   */
  bind?(body: BoundBody): ParseResult<unknown>;
}
```

- `BlockKind` is `DrawnBlockKind | LayoutBlockKind | BoundBlockKind`; `resolvePlugins` requires
  exactly one of `draw`, `layout` and `bound`. Two binders in one list throw at setup.
- `ReadyBlock` gains `bindable?: true`: its kind has `bind`, so its `spec` is plain JSON that may hold
  formulas. The binder gets blocks, not kinds, and learns it from here.
- `toHast`, `toHastSync` and `resolveTree` run the binder after stage 4, once per tree, and never on
  incomplete text (rule 3). `document` lands on `root.data.playmdDocument`.
- `BlockData` gains `bound?: BoundData`: `{ id: number, drawn?: Omit<ReadyBlock, "spec" | "source"> }`,
  what stage 7 gives an island. `id` is an index, not the text offset: blocks a consumer's plugin made
  have no offset of their own.
- A bound block's `source` is its evaluated spec as JSON; every box shows `input.source`, the text as
  written.
- A kind with `bind` in a list with no binder shows its source in a box, with the note `needs a plugin
  that evaluates formulas`.

New type exports: `BoundBlockKind`, `BoundBody`, `BoundContent`, `BoundData`, `DocumentBinder`,
`DocumentBinding`. One new value export: `canonicalJson(value): string`, the text of a bound block's
`source`, so an island that redraws a block asks the host's cache under the same key.

## `@playmd/react`

```ts
interface InteractivePlugin extends Plugin {
  readonly islands: DocumentIslands;
}
interface DocumentIslands {
  /** Wraps a document that has parameters. `document` is the binder's JSON. */
  readonly Document: ComponentType<{ document: unknown; children?: ReactNode }>;
  /** Wraps one bound block; `children` is its content at the defaults. */
  readonly Block: ComponentType<BoundBlockProps>;
}
interface BoundBlockProps {
  readonly id: number;                   // the block's index among the document's blocks
  readonly kind: string;
  readonly inline: boolean;
  /** Set for a drawn kind: what a redraw needs besides the evaluated body. */
  readonly drawn?: Omit<ReadyBlock, "spec" | "source"> | undefined;
  readonly theme?: EngineTheme | undefined;
  readonly plugins?: readonly Plugin[] | undefined;   // absent under Server Components
  /**
   * `children` is the picture for the defaults: a server drew it. When false, the picture draws
   * itself inside `children`, so an island that comes back to the defaults must wait for it.
   */
  readonly isDrawn: boolean;
  readonly children?: ReactNode;
}
/** The host, plugins and theme for the calling block, with the page's default host. */
function usePlaymdHost(): Required<Pick<PlaymdHostValue, "host">> & PlaymdHostValue;
```

New exports: the types above and `usePlaymdHost`. Every prop of an island is plain JSON or a React
node, except `plugins`, which is left out in a server build.

## `@playmd/plugin-params` (new)

| Entry | Export | Purpose |
|---|---|---|
| `.` | `staticParamsPlugin(): Plugin` | The five kinds and the binder. Controls show the defaults and are disabled. For `toHast` without React |
| `./react` | `paramsPlugin(): InteractivePlugin` | The same, interactive |
| `./react` | `ParamsUrlState({ prefix?, children })` | Keeps the values of the one document below it in the URL hash. `prefix` matches `[A-Za-z][A-Za-z0-9_-]*`, default `p`; a wrong one throws |

`paramsPlugin` and `ParamsUrlState` can be used in a Server Component. Two documents below one
`ParamsUrlState`: the first keeps the URL; the second works in memory and logs one console error.

### Kinds

| Kind | Match | Attributes | Shows |
|---|---|---|---|
| `params` | fence `params` | none | one control per parameter |
| `data` | fence `data` | `name` (required), `format=csv\|json` | nothing |
| `metric` | fence `metric` | `bind=live\|commit`, `compare=baseline` | label, value, unit |
| `table` | fence `table` | `bind=live\|commit`, `compare=baseline` | a table |
| `binding` | `{{ ... }}` in prose | none | the value as text |

The binder also reads `bind` and `compare` for every kind with `bind()`, so `chart` has the same rule. Any
other attribute, or another value, is an error box naming it.

### Markup

Class names are part of the contract; no stylesheet ships.

| Block | Elements |
|---|---|
| `params` | `div.playmd-params[role=group]` > `div.playmd-param` > `label` (name, unit in brackets, the `input` or `select`) and `span.playmd-param-value[aria-hidden]`. A slider has `aria-valuetext` with the unit. Every control has `form=""`, so none joins a form of the page around the document |
| `metric` | `div.playmd-metric` > `span.playmd-metric-label`, `strong.playmd-value`, `span.playmd-unit`, and when it differs `del.playmd-baseline`, `span.playmd-difference` |
| `table` | `table.playmd-table`; a changed cell holds `span.playmd-value` and `del.playmd-baseline` |
| `binding` | `span.playmd-value` |
| any failed formula | `span.playmd-value-error[role=note]` holding `error: ` and the reason |

A table that cannot be shown at the defaults is core's error box, with its line. One that fails after a
change shows `span.playmd-value-error` in its place until a value works again.

## `@playmd/plugin-echarts`

`echartsPlugin()` returns a second kind, `chart` (fence `chart`, `where: "both"`, with `bind`). Its options
are the ones it has. `echarts` blocks are drawn as before, but one that would keep the engine busy for
about a second or more is now an error box, as a `chart` is
([what one chart may cost](../../../docs/reference/block-format.md#what-one-chart-may-cost)).

| Error box when | |
|---|---|
| the body is not a JSON object, or holds a key `echarts` refuses | as written, and again after evaluation |
| a formula fails | `series[0].data: unknown name "rat"` |
| the evaluated option is over 100,000 characters | names the size and the cap |
| the evaluated option, with its ghost series, costs more than one chart may | `the chart has too much to draw: it counts 24,120, and at most 20,000 fit`, or the path of the key or list |
| `compare=baseline` with a series other than `line`, `bar` or `scatter` | names the series |

In a browser, a `chart` whose plugin is not in `plugins` or in `PlaymdHostProvider` keeps the picture for
the defaults, with the note `This chart shows the default values.` once a value has changed.

## `@playmd/next`

Unchanged. A page wires S4 so:

```tsx
// app/page.tsx (a Server Component)
import { paramsPlugin, ParamsUrlState } from "@playmd/plugin-params/react";
const plugins = [paramsPlugin(), echartsPlugin()];
<ClientHost>
  <ParamsUrlState>
    <Markdown plugins={plugins}>{text}</Markdown>
  </ParamsUrlState>
</ClientHost>;

// app/client-host.tsx ("use client"): charts redraw in the browser
<PlaymdHostProvider plugins={[mermaidPlugin(), echartsPlugin()]}>{children}</PlaymdHostProvider>;
```
