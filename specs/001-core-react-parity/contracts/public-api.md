# Contract: public API of `@playmd/core` and `@playmd/react` in S1

The exports a consumer may rely on after this slice. Field rules are in
[data-model.md](../data-model.md). Anything not listed here is internal.

## `@playmd/core`

No React and no DOM type appears in any signature.

```ts
// Types
export type UrlTransform = (url: string, key: string, node: Element) => string | null | undefined;
export interface CoreOptions {
  children?: string | null;
  remarkPlugins?: PluggableList;
  rehypePlugins?: PluggableList;
  remarkRehypeOptions?: RemarkRehypeOptions;
  urlTransform?: UrlTransform | null;
  allowedElements?: readonly string[];
  disallowedElements?: readonly string[];
  allowElement?: AllowElement;
  unwrapDisallowed?: boolean;
  skipHtml?: boolean;
}
export interface BlockKind { readonly name: string; readonly where: "server" | "browser" | "both" }
export interface Plugin { readonly name: string; readonly blockKinds: readonly BlockKind[] }

// Pipeline
export function createProcessor(options: CoreOptions): Processor;   // stage 3 + mdast to hast
export function createFile(options: CoreOptions): VFile;            // stage 0; throws on a non-string
export function filterTree(tree: Root, options: CoreOptions): Root; // checks props, then raw, URLs, elements
export function toHastSync(options: CoreOptions): Root;             // createFile → runSync → filterTree
export function toHast(options: CoreOptions): Promise<Root>;        // the same with async plugins

// URL rewriters
export function defaultUrlTransform(url: string, key: string, node: Element): string;
export function remoteImagesUrlTransform(url: string, key: string, node: Element): string;
```

`Element`, `Root` are from `@types/hast`; `PluggableList`, `Processor` from `unified`;
`VFile` from `vfile`; `RemarkRehypeOptions` from `remark-rehype`. These packages are
dependencies of `@playmd/core`, so a consumer's types resolve.

Errors thrown (all `Error`, messages as react-markdown's):

| Condition | Thrown by |
|---|---|
| `children` not a string, `null` or `undefined` | `createFile` |
| a removed prop is an own property of the options | `filterTree` |
| both `allowedElements` and `disallowedElements` | `filterTree` |
| a plugin throws | `toHastSync` / `toHast` (rejects), unchanged |

## `@playmd/react`

```ts
export type Components = /* hast-util-to-jsx-runtime Components */;
export interface MarkdownOptions extends CoreOptions { components?: Components | null }
export interface MarkdownHooksOptions extends MarkdownOptions { fallback?: ReactNode }

export function Markdown(options: Readonly<MarkdownOptions>): ReactElement;
export function MarkdownAsync(options: Readonly<MarkdownOptions>): Promise<ReactElement>;
export function MarkdownHooks(options: Readonly<MarkdownHooksOptions>): ReactNode; // "use client" module
export { defaultUrlTransform, remoteImagesUrlTransform } from "@playmd/core";
```

No default export. The sorted list of export names is the contract the ported "should
expose the public api" case checks:
`Markdown`, `MarkdownAsync`, `MarkdownHooks`, `defaultUrlTransform`,
`remoteImagesUrlTransform`.

Peer dependency: `react ^19`. Must not import `next`, `next/*` or `@playmd/plugin-*`
(lint-enforced).

## Compatibility promise

For every prop in `MarkdownOptions`, a call site written for react-markdown 10.1.0 renders
the same HTML after its import changes from `import Markdown from "react-markdown"` to
`import { Markdown } from "@playmd/react"`, except where
`docs/reference/react-markdown-parity.md` lists a difference.
