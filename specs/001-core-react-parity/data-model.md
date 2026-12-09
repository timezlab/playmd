# Data model: Core pipeline, React renderer and react-markdown parity

The entities of [spec.md](spec.md) as types and records. Signatures are in
[contracts/public-api.md](contracts/public-api.md); this file holds fields, rules and
relationships.

## Options (`CoreOptions` in core, `Options` in react)

What a consumer passes to `<Markdown>`, `<MarkdownAsync>` and `<MarkdownHooks>`. Split by
where it is used, so `core` takes no React type.

| Field | Type | Used by | Rule |
|---|---|---|---|
| `children` | `string \| null \| undefined` | core | Any other type throws `Unexpected value \`…\` for \`children\` prop, expected \`string\``. `null` and `undefined` mean `''`. |
| `remarkPlugins` | unified `PluggableList` | core | Default `[]`. Run after `remark-parse`. |
| `rehypePlugins` | unified `PluggableList` | core | Default `[]`. Run after `remark-rehype`. |
| `remarkRehypeOptions` | `remark-rehype` `Options` | core | Merged under `{allowDangerousHtml: true}`: the consumer cannot turn that one off, as in react-markdown. |
| `urlTransform` | `UrlTransform \| null` | core | Default `defaultUrlTransform`. |
| `allowedElements` | `readonly string[]` | core | Mutually exclusive with `disallowedElements`: both set throws. |
| `disallowedElements` | `readonly string[]` | core | See above. |
| `allowElement` | `(element, index, parent) => boolean \| null \| undefined` | core | Runs after the two lists; a falsy result removes the element. |
| `unwrapDisallowed` | `boolean` | core | A removed element's children take its place. |
| `skipHtml` | `boolean` | core | `raw` nodes are dropped; otherwise they become text. |
| `components` | `Components` (tag name to component) | react | Passed to `toJsxRuntime` with `passNode: true`. |
| `fallback` | `ReactNode` | react, `MarkdownHooks` only | Shown until the async run finishes. |

Removed props: the 17 names react-markdown rejects (`astPlugins`, `allowDangerousHtml`,
`allowNode`, `allowedTypes`, `className`, `disallowedTypes`, `escapeHtml`,
`includeElementIndex`, `includeNodeIndex`, `linkTarget`, `plugins`, `rawSourcePos`,
`renderers`, `source`, `sourcePos`, `transformImageUri`, `transformLinkUri`). If any is an
own property of the options, rendering throws react-markdown's message, which names the
replacement prop when there is one. `plugins` stays on the list until S3 (research R3).

## `UrlTransform`

`(url: string, key: string, node: Element) => string | null | undefined`. Called for each
URL attribute that `html-url-attributes` lists for the element's tag. `null` or `undefined`
removes the attribute; a string replaces it.

| Export | Behaviour |
|---|---|
| `defaultUrlTransform` | Relative URLs and the protocols `http`, `https`, `irc`, `ircs`, `mailto`, `xmpp` (any case) are kept; other protocols become `''`. In addition, for `key === "src"` on an `img`, a URL that starts with `//` or whose protocol is `http` or `https` returns `undefined`, which removes the attribute (React 19 drops `src=""` anyway, with a console error). |
| `remoteImagesUrlTransform` | react-markdown's `defaultUrlTransform`, unchanged: the same as above without the image rule. |

A URL is relative when it has no colon, or its first colon comes after the first `/`, `?` or
`#`.

## Tree

The hast `Root` the core returns. Lifecycle:

```
string ──normalize──▶ text with \n only ──parse──▶ mdast ──remarkPlugins──▶ mdast
  ──remark-rehype──▶ hast ──rehypePlugins──▶ hast ──filter (raw, URLs, elements)──▶ hast
  ──toJsxRuntime (react)──▶ React elements
```

After the filter runs, nothing changes the tree. The filter mutates the tree it is given; the
tree is created per render, so no other reader sees the mutation.

## `Plugin` and `BlockKind`

Types only in this slice; nothing registers or reads them (FR-004).

| Type | Fields | Source of the shape |
|---|---|---|
| `BlockKind` | `name: string`; `where: "server" \| "browser" \| "both"` | ADR 0008 rule 2 names `where` |
| `Plugin` | `name: string`; `blockKinds: readonly BlockKind[]` | ARCHITECTURE.md: a plugin adds block kinds |

Fields a later slice needs (`parse`, `draw`, `fallback`, a schema) are added by that slice,
with the code that uses them.

## Parity case

One case of react-markdown's suite in the ported file.

| Field | Values |
|---|---|
| name | the case title, unchanged |
| status | `passes` · `changed` · `skipped` |
| reason | required unless `passes`; written in a comment on the case and on the differences page |

87 cases: 1 public API, 78 `Markdown`, 3 `MarkdownAsync`, 5 `MarkdownHooks`. Known
`changed` case before porting: "should expose the public api" (named exports, no
`default`; the list adds `remoteImagesUrlTransform`).

## Difference record

One row on `docs/reference/react-markdown-parity.md`.

| Field | Meaning |
|---|---|
| Topic | e.g. "default export", "remote images", "React range" |
| react-markdown 10.1.0 | its behaviour |
| playmd | the behaviour here |
| Why | the reason, with the ADR or spec requirement |
| Shown by | the case or test that proves it |

Known rows before porting: default export (FR-006), remote images in the default URL
rewriter (FR-008a), React peer range `^19` (research R8).
