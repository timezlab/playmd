# Tech debt

One flat log. Add an entry when you leave a known gap on purpose; delete it
when the gap closes. Newest first.

Fields: **Where** (file or area) · **Symptom** · **Why deferred** ·
**Trigger to fix** (an observable event, not "later") · **Created**.

## Code fence info strings are not Pandoc attributes

- **Where:** `docs/reference/block-format.md`, "Info string".
- **Symptom:** a fenced div takes Pandoc's `{#id .class key=value}`
  ([ADR 0007](decisions/0007-pandoc-attribute-syntax-for-containers-spans-highlight.md)),
  but a code fence takes `lang {key=value flag}`: the language comes first and
  a bare key is a flag. Pandoc's grammar has no bare flag and treats the
  language as a class. The spec holds two attribute forms.
- **Why deferred:** the cell attributes (`run`, `kernel`, `player`) arrive in
  S5 to S7, and rewriting the examples now would come before any parser exists.
- **Trigger to fix:** S3 starts and the diagram info strings are written into
  `block-format.md`: settle the form there, before it is parsed in code.
- **Created:** 2026-12-08.

## Harness copied from an unmerged vibe branch

- **Where:** `.claude/`, `hooks/`, `.claude/vibe-source.txt`.
- **Symptom:** the recorded source, timezlab/vibe `5d10c7e`, is on the branch
  `feat/communication-harness`, not on `main`. If that branch is rebased or
  squashed, the SHA no longer exists and the record points at nothing.
- **Why deferred:** that branch carries the communication rules the project
  wants now.
- **Trigger to fix:** vibe merges the branch into `main`. Then re-copy from
  `main`, and rewrite `vibe-source.txt` with the new SHA.
- **Created:** 2026-12-08.
