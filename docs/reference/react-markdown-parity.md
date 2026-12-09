# Parity with react-markdown

**Status:** S1, 2026-12-09. **Target:** react-markdown 10.1.0, its test suite at commit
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

## The same, though it may look different

- **Error messages.** Every message react-markdown throws is kept word for word, including
  the links to react-markdown's changelog for removed props. playmd throws a plain `Error`
  where react-markdown uses `devlop`'s `unreachable`.
- **`plugins` prop.** Still rejected with react-markdown's message ("use `remarkPlugins`
  instead"). S3 gives this name to playmd's own plugin list and adds a row here then.
- **Type names.** `Options`, `HooksOptions`, `Components`, `ExtraProps`, `AllowElement` and
  `UrlTransform` are exported under react-markdown's names.
- **Errors from the caller's code** (a non-string `children`, a removed prop, both element
  lists, an invalid component, a throwing plugin) are thrown as in react-markdown. The
  amendment of 2026-12-09 to ADR 0008 says why that agrees with its rule 8.
