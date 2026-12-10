# Parity with react-markdown

**Status:** S1, S2 and S3a, 2026-12-10. **Target:** react-markdown 10.1.0, its test suite at commit
`f9ca66e` [verified].

playmd's `@playmd/react` is a drop-in for react-markdown: change
`import Markdown from "react-markdown"` to `import { Markdown } from "@playmd/react"`, and the
same props give the same HTML. This page lists every place where that is not true, and why.
If a difference is not here, it is a bug.

## How parity is checked

react-markdown's own suite is ported to
`packages/react/test/react-markdown-parity.test.tsx`, MIT header kept, with case titles and
expected output unchanged. It has 87 cases: 1 on the public API, 78 on `Markdown`, 3 on
`MarkdownAsync`, 5 on `MarkdownHooks`.

| Result | Cases |
|---|---|
| Pass unchanged | 86 |
| Changed, with the reason in the case and below | 1 ("should expose the public api") |
| Skipped | 0 |

## Differences

| Topic | react-markdown 10.1.0 | playmd | Why | Shown by |
|---|---|---|---|---|
| Default export | `Markdown` is the default export | Named exports only: `import { Markdown }` | The repo has no default exports: a default has no canonical name, so renames and find-references miss it ([ADR 0002](../decisions/0002-unified-core-react-markdown-compatible.md), TypeScript coding rules) | "should expose the public api" (changed) |
| Remote images | The default URL rewriter keeps `http:` and `https:` image sources | The default removes the `src` of an image whose URL starts with `http:`, `https:` or `//`; links and relative images are unchanged | Rendering an untrusted document should not fetch from a host the document chose: tracking pixels, the reader's IP address. ADR 0002 says a consumer opts in to remote images | `packages/react/test/remote-images.test.tsx`, `packages/core/test/url-transform.test.ts` |
| Turning remote images on | n/a | `urlTransform={remoteImagesUrlTransform}`, a new export equal to react-markdown's default | One setting, no new prop (spec 001, FR-008b; research R2) | same as above, and the public API case |
| Line endings | `\r\n` and `\r` stay in text nodes, so they reach the HTML | `\r\n` and `\r` become `\n` before parsing | Stage 0 of [ADR 0008](../decisions/0008-render-pipeline-stages-owners-and-hosts.md): the block splitter (S2) needs blocks that add up to the input | `packages/core/test/create-file.test.ts`, `packages/core/test/to-hast.test.ts` |
| React versions | peer `react >=18` | peer `react ^19` | `MarkdownAsync` is an async Server Component (React 19), and only React 19 is tested (research R8) | `packages/react/package.json` |
| `plugins` prop | Removed in 6.0: throws "use `remarkPlugins` instead" | Takes playmd plugins (`{ name, blockKinds, syntax? }`). An entry that is a function or a `[plugin, options]` tuple throws "`plugins` takes playmd plugins; pass remark plugins in `remarkPlugins`" | ADR 0002 names the prop; S2 is the first slice where a plugin does something (spec 002, research R3) | `packages/core/test/filter-tree.test.ts` ("plugins") |
| Syntax beyond CommonMark | None | With a plugin that sets `syntax`: `:::` containers, `[text]{.class}` spans and `==text==`, per [ADR 0007](../decisions/0007-pandoc-attribute-syntax-for-containers-spans-highlight.md). Off by default: with no such plugin the output is react-markdown's | Plugins render blocks in containers (S3 on) | `packages/core/test/syntax.test.ts` |
| `isStreaming` prop | None | New. While true, the text is split into blocks, only the block that changed re-renders, and the last block's dangling markers are closed (spec 002) | Rendering a chat answer as it arrives costs one block per update, not the whole text | `packages/react/test/streaming.test.tsx` |
| `useIsIncomplete` export | None | New hook: `true` inside a block while `isStreaming` is set or the block is still open; `false` otherwise and outside a streaming render. Default elements never receive it | A component that draws or runs (S3 on) must not start from a block that is still arriving (AGENTS.md rule 3; spec 002, FR-019, FR-020) | `packages/react/test/streaming.test.tsx` (user story 3) |
| Reserved tag names | None | Stage 4 turns each block a plugin kind draws into a `playmd-block` (or, inline, `playmd-inline`) element. The filter props (`allowedElements`, `disallowedElements`, `allowElement`, `skipHtml`) neither remove it nor walk into it, because its content is a sealed poster or core's own markup. In the page it is a `div.playmd-block` (or `span`) with `data-kind`. `components` cannot set either name: passing one throws "a reserved tag name of playmd's plugin blocks". The elements a layout kind makes (columns, ink) are ordinary elements, and the filter props apply to them | A consumer's filter or component must not be able to unseal a poster (ADR 0008 rule 4, spec 003 research R4) | `packages/core/test/resolve.test.ts` ("keeps playmd-block whatever the filter props say"), `packages/react/test/block-slot.test.tsx` ("throws when components sets a reserved tag name") |
| `MarkdownAsync` props `host` and `theme` | None | New. With `host` (such as `createServerHost()`), every ready block is drawn and sealed before the HTML is sent, so a Server Component's HTML holds the posters. `theme` sets the colours every plugin reads (spec 003, FR-008, FR-022) | Math and code arrive drawn, with no wait for the browser (spec 003, SC-001) | `packages/react/test/server-posters.test.tsx`, `packages/react/test/same-tree.test.ts` |
| `theme` on `Markdown` and `MarkdownHooks` | None | New. Ready blocks are drawn in the browser after hydration, through `PlaymdHostProvider`'s host or one default browser host per page | Same as above, for client rendering | `packages/react/test/hydrate-posters.test.tsx` (drawn after hydration), `packages/react/test/same-tree.test.ts` (both hosts, two themes) |

## The same, though it may look different

- **Error messages.** Every message react-markdown throws is kept word for word, including
  the links to react-markdown's changelog for removed props. playmd throws a plain `Error`
  where react-markdown uses `devlop`'s `unreachable`.
- **Type names.** `Options`, `HooksOptions`, `Components`, `ExtraProps`, `AllowElement` and
  `UrlTransform` are exported under react-markdown's names.
- **Errors from the caller's code** (a non-string `children`, a removed prop, both element
  lists, an invalid component, a throwing plugin) are thrown as in react-markdown. The
  amendment of 2026-12-09 to ADR 0008 says why that agrees with its rule 8.

## With `isStreaming`

What a streamed render shows can differ from the whole-document render of the same text while
the text is arriving. Once the stream ends, the rendered HTML equals the whole-document render
but for the newline text nodes between top-level elements, which a reader does not see
(`packages/react/test/streaming.test.tsx`, "renders a finished text as a whole-document render
does").

- **Definitions and footnotes.** A text with a link reference definition or a footnote is
  rendered as one block, so every reference resolves (option D of spec 002's clarification).
- **Raw HTML across blank lines.** Blocks are cut at blank lines outside code fences and
  containers, so raw HTML that spans a blank line (`<div>`, a blank line, text, `</div>`) is
  parsed in pieces. Without `rehype-raw` the HTML shows as text either way, in pieces where a
  `<pre>`, `<script>` or comment block spans a blank line; with it, the open tag and the close
  tag can fall in different blocks until the stream ends. Streamdown
  merges such blocks; playmd does not yet (spec 002, research R4).
- **A raw HTML line before `:::` lines.** With the syntax on, a whole-document parse reads `:::`
  lines inside a raw HTML block as part of that block, while the splitter opens a container
  there. The splitter's reading wins while streaming; the whole-document reading returns when
  `isStreaming` is cleared (spec 002, edge cases; S0 question 10, item 5).
- **Containers deeper than 8 levels** (`tooDeep`) render with the syntax off, with and without
  `isStreaming`: their `:::` lines show as text and their inner markdown still renders.
- **Inline `allowElement` and `urlTransform`.** Props are compared one level deep, so an
  inline `components` object or plugin array does not cause a new parse, but a new arrow
  function for `allowElement` or `urlTransform` on each render does: define them once, outside
  the component (spec 002, FR-025, FR-027).
