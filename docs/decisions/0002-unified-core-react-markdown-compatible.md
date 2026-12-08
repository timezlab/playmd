# Build on unified with react-markdown's props, and use `marked` only to split blocks

**Status:** proposed
**Date:** 2026-12-08
**Deciders:** Liam (to confirm)

## Context

playmd must replace react-markdown for existing users, render well while a chat
answer is still streaming, and render on the server in Next.js. What the
reference projects do, read in source on 2026-12-08:

- react-markdown 10.1.0 (MIT) is built on unified, takes `remarkPlugins` and
  `rehypePlugins`, and has `MarkdownAsync` for the server [verified].
- Streamdown 2.8.1 (Apache-2.0) starts its entry file with `"use client"`, and
  splits the stream into blocks with `marked`'s `Lexer` [verified]. `remend`
  1.5.1 (Apache-2.0) repairs incomplete markdown and is a separate package
  [verified].

Existing users bring remark and rehype plugins (KaTeX, Shiki, sanitizers) that
work on unified's trees. A plugin system built on anything else would not run
them.

## Decision

The render pipeline is unified: remark to mdast, rehype to hast, then React.
`@playmd/react` exports a `<Markdown>` component whose props keep the names and
meaning of react-markdown's: `children`, `remarkPlugins`, `rehypePlugins`,
`components`, `urlTransform`, `allowedElements`, `disallowedElements`,
`skipHtml`, `remarkRehypeOptions`. It adds two: `plugins` (the playmd `Plugin`
list) and `isStreaming`. `@playmd/next` exports a server entry for RSC.

For streaming, `core` splits the source into blocks with `marked`'s lexer,
made aware of `:::` containers and open fences so a block is never cut in the
middle. Finished blocks are memoized by their text, and only the open block
goes through `remend`. `marked` is used for splitting and nowhere else; it
does not render. `remend` is a dependency unless S0 question 6 finds its API
unfit, in which case it is ported with its license header.

The scope is the rendering path. How blocks run code is decided in ADRs 0004
and 0005.

## Alternatives considered

- **Fork or wrap Streamdown** — rejected: its entry is client-only and its
  default link and image filter allows every prefix [verified], and it brings
  its own controls and UI. playmd would carry that surface and still need to
  change the parts that matter. Would revisit if Streamdown adds a server entry
  and closes its defaults.
- **MDX compile pipeline** — rejected: it executes JavaScript from the
  document, which is the one thing a chat renderer cannot accept
  ([prior-art](../reference/prior-art.md)).
- **markdown-it** — rejected: the plugin ecosystem that react-markdown users
  already depend on targets unified. Switching would make playmd a rewrite for
  every consumer, not a drop-in.
- **Render with `marked` too** — rejected: it would give a second tree format
  and no way to run rehype plugins.

## Consequences

**Better:**

- A react-markdown user changes an import and nothing else, and their plugins
  keep working.
- The react-markdown test suite is a ready parity oracle.
- A long streamed answer re-renders one block per update, not the whole text.

**Worse:**

- unified is heavier than a single-pass parser, and a pipeline run per block
  costs more than one run per document; the block memo is what pays for it.
- A second parser (`marked`) sits next to the unified parser, and the two can
  disagree about where a block ends. The splitter needs its own tests.
- Prop compatibility is a promise to keep: a rename in react-markdown becomes
  a decision here.

**Must now be true:**

- `packages/core` imports neither `react` nor a DOM global.
- Only `packages/core/src/split-blocks.ts` imports `marked`.
- `<Markdown>` is a named export of `@playmd/react`, and accepts the props
  listed above with react-markdown's semantics.
- The default `urlTransform` does not allow every prefix; a consumer opts in to
  remote images.
- A test splits a document at every character and checks that joining the
  blocks gives back the source.

## Revisit if

The ported test suite shows a difference that cannot be closed without
breaking a react-markdown prop, or the splitter and unified disagree on a real
document in a way a rule cannot fix.
