# Build playmd as its own monorepo, named playmd

**Status:** accepted
**Date:** 2026-12-08
**Deciders:** Liam

## Context

The learning app already renders D2, Mermaid, Graphviz, ECharts, KaTeX, columns
and ink inside a Tiptap editor, but that code is tied to the app: its Electron
main process, its theme tokens, its editor. Liam wants the same engine on a
Next.js web app, in chat, and in other projects, and wants it to replace
react-markdown, Streamdown and part of MDX, organized as plugins so a consumer
takes only what it needs. A first plan kept the engine inside learning as a
workspace; the library vision made that plan wrong, because a Next.js project
cannot consume a package that lives inside an Electron notebook app.

The name had four rounds. Liam rejected names ending in "down", then picked
Livedoc, then asked for a name containing "md" because the product is not only
UI or documents: a kernel runs underneath. Lookups on 2026-12-08, made against
the public registries [verified]: npm `playmd` not found, `@playmd/core` not
found (the org itself was not checked), PyPI `playmd` not found; GitHub user
`playmd` exists (type User, 0 public repos, created 2018, last updated 2022);
`playmd.com` resolves in DNS, `playmd.dev` has no DNS record (which does not
prove it is unregistered).

## Decision

playmd lives in its own repository, `~/workspace/playmd`, with a remote
planned at `timezlab/playmd`. It is a pnpm monorepo with three top-level
folders: `packages/*` (the libraries), `services/*` (the exec service) and
`apps/*` (the docs site and test host). The npm scope is `@playmd`, the Python
module `playmd`, the C header `playmd.h`, the frame sentinel `@@playmd`, the
MIME prefix `application/vnd.playmd.`, the CSS variable prefix `--pm-`. The
learning app becomes a consumer in slice S3 and keeps only its own adapters.

The name fits because it contains "md" and because "play" covers what the engine
does past rendering: interact with a widget, run a cell, step through a
program. The owner chose it on 2026-12-08.

## Alternatives considered

- **Keep the engine inside learning as a workspace** — rejected: a Next.js
  project cannot depend on it without depending on the app, and the app's
  rules (user data in `data/`, Electron toolchain) do not fit a library.
- **One repo per package** — rejected: a change to `core` and a plugin would
  need two pull requests and a published version between them.
- **Livedoc** — chosen earlier on 2026-12-08, then replaced: no "md" in it, and
  "doc" does not say that code runs.
- **livemd** — rejected: Livebook uses `.livemd` for its markdown notebooks
  [single source: search results quoting its README], and the npm name
  `livemd` belongs to another tool ("Generate live-samples from markdown
  files", 0.0.6 [verified: `npm view`]).
- **uimd** — rejected by Liam: it names only the UI, and a kernel sits below it.
- **mdlab, mdkernel** — rejected: "lab" says nothing about rendering, and
  `mdkernel` names only the lower half.

## Consequences

**Better:**

- Any project can depend on `@playmd/*` without carrying the learning app.
- The repo's rules (no user content, a library's test and release flow) can
  differ from learning's.
- One place for the plan, the ADRs and the harness.

**Worse:**

- Two repos to keep in step until S3 finishes: a render change may need a
  change in learning too.
- The harness is a copy from vibe, so it can drift; `.claude/vibe-source.txt`
  records the version it came from.
- The GitHub user `playmd` and the `.com` domain belong to others, so the
  project's public identity is `timezlab/playmd` and `@playmd` on npm.
- "play" may read as games to some people.

**Must now be true:**

- The root holds `packages/`, `services/`, `apps/`, `docs/`, the harness
  (`.claude/`, `hooks/`) and repo-config files only; `pnpm-workspace.yaml`
  lists exactly the three code folders.
- Package names are `@playmd/<name>`; plugin directories are
  `packages/plugin-<name>`.
- The identifiers `playmd` (Python), `playmd.h`, `@@playmd`,
  `application/vnd.playmd.` and `--pm-` are used exactly so; `grep -ri livedoc`
  finds nothing outside this ADR.
- This repo holds no user content. Tests build their own sample documents.
- Learning reaches playmd only through its packages. After S3 no render code
  remains in learning except its Tiptap adapter, its `ThemeTokens` to
  `EngineTheme` adapter, and its wiki-link plugin.

## Revisit if

The npm org `playmd` or the repo `timezlab/playmd` cannot be created. Rename
before S1 publishes anything: until then it is a search-and-replace over the
docs. After the first publish a rename means migrating packages.
