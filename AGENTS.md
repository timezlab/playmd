# playmd

Plugin-based markdown renderer: a drop-in for react-markdown that adds visual,
interactive and executable blocks (charts, sliders, Python and C cells,
step-by-step players). One engine for documents and for chat, on Next.js (RSC)
and Electron. Docs map: `docs/index.md`.

**Status (2026-12-22): S1, S2, S3a, S3b and S4 are built. `@playmd/core` turns markdown into a
filtered hast tree, and `@playmd/react` renders it with react-markdown's props;
react-markdown's suite passes. With `isStreaming`, a growing text renders block
by block; a plugin with `syntax` switches on `:::` divs, `[x]{.y}` spans and
`==x==`. Plugins add block kinds: math (KaTeX), code (Shiki), columns, ink and the
diagrams (D2, Graphviz, ECharts, Mermaid) are built, drawn through a server or
browser host and sealed before React sees them; `@playmd/next` draws on the
server under Server Components. `@playmd/plugin-params` adds sliders and other
controls, formulas, metrics, tables and charts that follow them, and keeps the
reader's values in the URL hash. `apps/docs` renders every block** (`docs/product/roadmap.md`, `docs/reference/react-markdown-parity.md`). The rest of `ARCHITECTURE.md` and
`docs/reference/` describes the intended shape, not shipped code.

| Before you... | Read |
|---|---|
| Continue after the move to Ubuntu, or start S5 | `docs/handover-2026-12-24.md` |
| Set up a machine | `docs/guides/ubuntu-setup.md` |
| Add a package, or change the dependency direction | `ARCHITECTURE.md` |
| Change how markdown becomes DOM, or draw a poster | `ARCHITECTURE.md`, then ADRs 0008 and 0009 |
| Start or scope a slice | `docs/product/roadmap.md`, then `/speckit-specify` (specs live in `specs/`) |
| Add or change a block's syntax | `docs/reference/block-format.md`, then ADR 0007 |
| Touch code execution, the sandbox, kernels or the auto-run policy | `docs/reference/execution-model.md`, then ADRs 0004 and 0005 |
| Change the `<Markdown>` props or the plugin shape | ADR 0002 |
| Compare with react-markdown, Streamdown or MDX | `docs/reference/prior-art.md` |
| Revisit a settled choice | `docs/decisions/` (ADRs: append-only, supersede, never rewrite) |

## Stack

TypeScript (`strict`), pnpm workspace, Biome, vitest, unified/remark/rehype,
zod; Next.js for `apps/docs`. Installed so far: TypeScript, Biome, vitest,
unified/remark/rehype, React 19, and for S2 `marked`, `remend`, `micromark` with
its helper packages and `mdast-util-directive`; for S3a `css-tree`,
`hast-util-from-html` and `property-information` in core, `katex` and
`mdast-util-math` in plugin-math, Shiki's `@shikijs/*` in plugin-code, `zod` in
plugin-columns, and `playwright-core` for the browser suite; for S3b
`@d2lang/d2`, `@viz-js/viz`, `echarts` and `mermaid` in their plugins,
`server-only` in `@playmd/next`, and `next` for `apps/docs` (the lockfile pins
them); S4 added no third-party package. The rest arrive with the slice that first needs them,
each after the supply-chain checks in `.claude/rules/common/security.md`.

## Rules that hold in every slice

1. `packages/core` has no DOM and no React: `lib: ["es2024"]` in its
   tsconfig, and Biome `noRestrictedImports` set to error for that directory.
2. Text from a document never reaches `eval`, `new Function`, `innerHTML`, or a
   shell string. Expressions go through the interpreter (ADR 0003). Widgets and
   code run only in the sandbox or a kernel (ADR 0004). What an engine draws
   from document text (SVG from Graphviz, D2, ECharts, Mermaid) enters a page
   only through `sanitizeSvg` (ADR 0009).
3. Nothing executes, and no engine draws, from a block that is still
   incomplete: not until its fence is closed and the stream is done.
4. `run=auto` on a block is a request. Only `decideRun` in
   `packages/kernel/src/policy.ts` decides (ADR 0004). No code path starts a
   cell without it.
5. The exec service never runs inside the Next.js process. Do not expose it to
   the internet before the adversarial test suite and a `security-audit`
   review of S6 are done.
6. Reader state (parameter values) lives in memory or the URL hash. Never write
   it into the document.
7. Code copied or ported from another project keeps its license header, and the
   project is listed in `docs/reference/prior-art.md` under Reused code.
8. playmd is a neutral shared library (ADR 0006). The spec defines behaviour,
   not any one app. A consumer adapts through plugins and `remarkPlugins`. No
   package depends on a consumer's editor or names a consumer app. Server and
   client both work. No slice's "Done when" depends on a consumer's tests.

## Language

- Reply to the user in Vietnamese. Technical terms, identifiers, commands and
  code stay in English.
- Keep one pair of address forms through a reply: "tôi" for yourself, "bạn"
  for the user.
- Docs, code, comments and commit messages are in English: the repo is meant
  to be public.

## Evidence labels

Where a doc or a reply cites a source, say how far it was checked with one of
these three labels and no other, so the same level always has the same name:

| Label | Meaning |
|---|---|
| `[verified]` | Primary source read: full text, abstract, or the source code itself |
| `[single source]` | One source only, a preprint, or only part of it seen, such as an excerpt or the contents page |
| `[unverified]` | From memory or an unverified list, not compared with a source |

Read the whole page before you cite it. When a tool gave you only an excerpt,
the label is `[single source]`: the part you did not see may hold the
exception. Write the label by itself, after the source it grades:
`react-markdown 10.1.0 [verified]`. Put nothing else inside the brackets.

## Commands

| Command | Does |
|---|---|
| `pnpm verify` | lint, then typecheck, then tests, then the browser suite, then the docs app. Run it before you call work done. |
| `pnpm lint` | `biome check .`: formatting, lint rules and import order, no writes |
| `pnpm format` | `biome check --write .`: the same, and fixes what it can |
| `pnpm typecheck` | `tsc` in every package, tests included |
| `pnpm test` | `vitest run` |
| `pnpm test:browser` | the hostile SVG suite of ADR 0009 in headless Chrome or Edge (`PLAYMD_BROWSER` points at another Chromium); fails if none is found |
| `pnpm test:docs` | builds `apps/docs` with `next build`, serves it on port 18113, and checks its HTML with scripts off, then in the browser |
| `pnpm build` | `tsc` in every package that has a build script |

Biome ignores `docs/`, `.claude/`, `hooks/` and every `fixtures` folder. The
test `packages/core/test/gates.test.ts` writes probe files into a `scratch-*`
folder inside `packages/core` and runs Biome and `tsc` on them, to prove that
rule 1 holds. Do not run it at the same time as `pnpm lint` or `pnpm build`. Do
not add `scratch-*` to `.gitignore`: Biome reads that file and would skip the
probes.

## Committing

- Branch `main`. Conventional commits: `feat(core): ...`, `docs: ...`. Commit
  only when asked; follow `.claude/skills/git-workflow`.
- Creating the GitHub remote, pushing, and creating the npm org `playmd` are
  the user's actions. Ask first.

## Harness

`.claude/rules/`, `.claude/skills/`, `.claude/agents/` and `hooks/` are copies
from timezlab/vibe; `.claude/vibe-source.txt` records the version. Change a
shared rule, skill, agent or hook in vibe first, then copy it here. Three
hooks in `hooks/security/` block dangerous shell commands, unvetted installs
and reads or writes of secret files. Since 2026-12-24 `.claude/settings.json`
wires only the last one, so nothing but the rules guards the other two.

Spec Kit 1.4.8 is installed: `.specify/` and the `.claude/skills/speckit-*`
skills come from `specify init --here --integration claude --script sh`, not
from vibe. The bash scripts run in Git Bash on Windows and need no Python. The
constitution (`.specify/memory/constitution.md`) holds the gates a plan
checks; the rules themselves stay in this file and the ADRs. Use a spec for a
slice or a piece of one with three or more tasks; a bug fix or a one-commit
change gets none. To refresh, install the CLI with `uv tool install
specify-cli==<version>` (a release older than 24 hours) and re-run the same
`init` with `--force`; it overwrites the speckit skills and templates.

Claude Code loads the rules and skills itself. Any other agent: read
`.claude/rules/common/*.md` once at the start of a session, read the pack for
the language you are about to edit (`.claude/rules/typescript/`,
`.claude/rules/python/`: the hooks are Python), and open a skill when its task
comes up.
