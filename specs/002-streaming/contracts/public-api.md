# Contract: public API added in S2

What a consumer may rely on after this slice, on top of
[S1's contract](../../001-core-react-parity/contracts/public-api.md). Field rules are in
[data-model.md](../data-model.md). Anything not listed is internal.

## `@playmd/core`

No React and no DOM type appears in any signature (rule 1).

```ts
export interface Plugin {
  readonly name: string;
  readonly blockKinds: readonly BlockKind[];
  readonly syntax?: boolean | undefined;          // new: switch on ::: containers, [x]{.y}, ==x==
}
export interface CoreOptions {
  // ...S1 fields
  readonly plugins?: readonly Plugin[] | null | undefined;   // new
}

export interface Block {
  readonly text: string;
  readonly start: number;
  readonly closed: boolean;
  readonly tooDeep: boolean;
  readonly kind: "container" | "flow";
}
export interface SplitResult {
  readonly blocks: readonly Block[];
  readonly hasDefinitions: boolean;
}
export function splitBlocks(text: string, options?: { syntax?: boolean }): SplitResult;
export function repairBlock(text: string, options?: { syntax?: boolean }): string;
export function normalizeLineEndings(text: string): string;   // stage 0, used by S1 already
export const MAX_CONTAINER_DEPTH: 8;
// Added in implementation: whether `plugins` switches the syntax on; throws for an entry that
// is not a playmd plugin. @playmd/react's streaming renderer uses it.
export function isSyntaxOn(options: Readonly<CoreOptions>): boolean;
```

`toHast` and `toHastSync` accept `plugins`; with a `syntax` plugin, the processor parses the
syntax and its handlers emit `div` (with `data.playmd`), `span` (palette classes only) and
`mark`.

## `@playmd/react`

```ts
export interface Options extends CoreOptions {
  readonly components?: Components | null | undefined;
  readonly isStreaming?: boolean | null | undefined;          // new
}

export function Markdown(options: Readonly<Options>): ReactElement;   // still a plain function
export function useIsIncomplete(): boolean;                 // new; from a "use client" module
export type { Plugin, BlockKind } from "@playmd/core";      // new type re-exports
```

`MarkdownAsync` and `MarkdownHooks` accept `plugins`, not `isStreaming`.

The sorted list of value exports becomes:
`Markdown`, `MarkdownAsync`, `MarkdownHooks`, `defaultUrlTransform`,
`remoteImagesUrlTransform`, `useIsIncomplete`. The ported "should expose the public api" case
is updated to this list, and the change is recorded on the differences page, as S1 did for the
default export.

## Behaviour a consumer may rely on

- Without `isStreaming`, the output equals S1's for the same props (FR-001).
- With `isStreaming`, a component calling `useIsIncomplete()` sees `true` until `isStreaming`
  is false and its block is closed; it must not draw or run while it sees `true` (rule 3).
- `Markdown` and `MarkdownHooks` do not parse again when re-rendered with props equal under
  `sameOptions` (research R8). An inline `allowElement` or `urlTransform` function is a new
  value each render and does cause a parse.
- `plugins` takes playmd `Plugin` objects only; a function or tuple throws with a message that
  names `remarkPlugins`.
- `isStreaming` from a server component is not supported: the streaming renderer is a client
  component, and function props cannot cross to it.
