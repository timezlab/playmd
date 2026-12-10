# Tech debt

One flat log. Add an entry when you leave a known gap on purpose; delete it
when the gap closes. Newest first.

Fields: **Where** (file or area) · **Symptom** · **Why deferred** ·
**Trigger to fix** (an observable event, not "later") · **Created**.

## Every page ships the SVG sanitizer

- **Where:** `packages/core/src/resolve/resolve-blocks.ts` imports `seal`, which imports
  `sanitizeSvg` (css-tree) and the trusted-HTML parser (parse5), all statically.
- **Symptom:** a page that imports only `Markdown`, with no plugin, grew from 304,309 to
  801,830 bytes minified (79,399 to 203,057 gzip) in S3a; css-tree is 297,218 bytes of it
  before minification ([bundle-baseline](reference/bundle-baseline.md)). No S3a plugin draws
  SVG, so css-tree does nothing on any page yet.
- **Why deferred:** SC-009 asks only that the sizes be recorded, and no budget is set. Loading
  `sanitizeSvg` on the first SVG poster makes `seal` async, which changes a public export.
- **Trigger to fix:** S3b starts (the first plugins that draw SVG), or a size budget is set.
- **Created:** 2026-12-10.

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
