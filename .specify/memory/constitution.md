# playmd Constitution

The gates every Spec Kit plan in this repo passes at its Constitution Check. Each principle
is a one-line test with a pointer to where the rule lives. The pointer is the source of
truth: `AGENTS.md` and the accepted ADRs in `docs/decisions/` hold the full rule and its
reasons, and this file does not restate them.

## Core Principles

### I. Core has no DOM and no React

`packages/core` MUST NOT import React, a DOM API or a `node:` module, and MUST build with
`lib: ["es2024"]`. Source: `AGENTS.md` rule 1, enforced by Biome and
`packages/core/test/gates.test.ts`.

### II. Document text is data

Text from a document MUST NOT reach `eval`, `new Function`, `innerHTML` or a shell string.
Expressions go through the interpreter, widgets and code run only in the sandbox or a
kernel, and engine SVG enters a page only through `sanitizeSvg`. Source: `AGENTS.md` rule 2;
ADRs 0003, 0004 and 0009.

### III. Nothing runs from an incomplete block

No cell executes and no engine draws until the block's fence is closed and the stream is
done. Source: `AGENTS.md` rule 3; ADR 0008.

### IV. One place decides what runs

`run=auto` is a request. Only `decideRun` in `packages/kernel/src/policy.ts` starts a cell,
and no code path bypasses it. Source: `AGENTS.md` rule 4; ADR 0004.

### V. The exec service stays isolated

The exec service MUST NOT run inside the Next.js process, and MUST NOT be reachable from the
internet before the S6 adversarial suite passes and a `security-audit` review is recorded.
Source: `AGENTS.md` rule 5; ADR 0005.

### VI. Reader state never enters the document

Parameter values live in memory or the URL hash, and nothing writes them into the document.
Source: `AGENTS.md` rule 6.

### VII. Reused code keeps its license

Code copied or ported from another project keeps its license header, and the project is
listed under Reused code in `docs/reference/prior-art.md`. Source: `AGENTS.md` rule 7.

### VIII. A neutral shared library

The spec defines behaviour, not one app. No package depends on a consumer's editor or names
a consumer app; consumers adapt through plugins and `remarkPlugins`; server and client both
work. Source: `AGENTS.md` rule 8; ADR 0006.

## Dependencies and Evidence

- A package is installed only by the slice that first needs it, after the checks in
  `.claude/rules/common/security.md`: exact name, OSV (including `MAL-` advisories), a
  release older than 24 hours, and its install scripts read. `pnpm-workspace.yaml` enforces
  the age with `minimumReleaseAge`.
- A plan that cites an outside source grades it with one of the three evidence labels in
  `AGENTS.md`: `[verified]`, `[single source]` or `[unverified]`.

## Slices and Specs

- A spec under `specs/` belongs to one slice of `docs/product/roadmap.md`. Its acceptance
  criteria include that slice's "Done when" lines, and it is done when they are observable.
- A plan that contradicts an accepted ADR stops until a new ADR supersedes it. A plan that
  relies on a proposed ADR (0002 to 0005 as of 2026-12-09) names that ADR in its
  Constitution Check.
- Logic ships test-first (the `tdd` skill), and `pnpm verify` is green before a task is
  marked done.
- `specs/` is a working record. What must outlive the slice moves into `docs/` (reference,
  ADRs or the roadmap) before the slice closes.
- Specs, plans, tasks, code and commits are written in English.

## Governance

`AGENTS.md` and the accepted ADRs win over this file. When they change, this file is
amended in the same commit so the gates match them. An amendment that adds, removes or
redefines a gate needs the user's approval, as a change to `AGENTS.md` does.

Versioning: MAJOR when a gate is removed or redefined, MINOR when one is added, PATCH for
wording. Every plan's Constitution Check lists each gate above as pass, not applicable, or
a justified violation in its Complexity Tracking table.

**Version**: 1.0.0 | **Ratified**: 2026-12-09 | **Last Amended**: 2026-12-09
