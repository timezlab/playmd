# Keep playmd a neutral shared library: standards first, consumers adapt, server and client both supported

**Status:** accepted
**Date:** 2026-12-08
**Deciders:** Liam

## Context

playmd began as the render engine of the learning app
([ADR 0001](0001-own-monorepo-named-playmd.md)), and its first code is ported
from there. That origin pulls the design toward one app. Three places in the
plan already do:

- The roadmap gates S3 on "the learning app renders its books through playmd
  and its own tests pass", and goal 9 of [playmd](../product/playmd.md) makes
  learning the measure of success.
- [block-format](../reference/block-format.md) says diagram blocks "keep the info
  strings the learning app already accepts" and lists their attributes as "as
  today", so one app's syntax becomes the spec.
- Server rendering is described as "server-first on Next.js", and the poster
  code is listed under `@playmd/next`, which ties the server path to one
  framework.

Liam's instruction on 2026-12-08: playmd is a shared repository. It must be
customizable, must not be shaped by learning or any other project, must be a
general standard and not a dependency of one app, and must run on both client
and server.

## Decision

Four rules.

1. **Standard first, consumer adapts.** [block-format](../reference/block-format.md)
   is the normative spec and does not depend on any implementation or app. It
   uses a published syntax wherever one exists, and
   [prior-art](../reference/prior-art.md) names the source. A consumer's own
   dialect is turned into the spec's tree by a remark plugin that the consumer
   supplies through `remarkPlugins`. playmd carries no syntax or option that
   exists for one app.
2. **A consumer never gates playmd.** A slice is done when playmd's own tests
   and fixture documents pass. Migrating a consumer, learning first, is a
   separate task that checks the extension points are enough. If the migration
   needs a change in `core`, that change is a general extension point, not a
   feature for that consumer.
3. **Server and client are both first-class, and neither depends on a
   framework.** Drawing goes through `RenderHost`. `@playmd/next` only wires
   hosts into Server Components; the poster logic lives behind the interface so
   a consumer on another framework, or on Electron, supplies its own host.
   Each plugin states where it can draw (server, browser, or both) and what it
   shows where it cannot.
4. **The libraries do not know their consumers.** No package under
   `packages/`, `services/` or `apps/` depends on an editor or app framework
   that belongs to one consumer (such as `@tiptap/*`), or names a consumer app
   in code or configuration.

## Alternatives considered

- **Keep learning as the reference consumer and the gate for S3** — rejected:
  the release of a shared library would wait on one app's test suite, and
  every learning quirk would look like a requirement.
- **Add per-consumer options to `core`** — rejected: the option list grows with
  each consumer. An adapter outside the repo does the same job without
  widening the API.
- **Server rendering for Next.js only** — rejected: it excludes other
  frameworks and plain Node, and the Electron main process already needs a
  server-like host (learning's engines run there today).

## Consequences

**Better:**

- A second consumer costs an adapter, not a change to `core`.
- The spec can be read, and a document written, without knowing the learning
  app.
- Server and browser output are tested against the same documents, so a plugin
  that only works in one place is found early.

**Worse:**

- Consumers carry adapter code for their own dialects. Learning keeps more than
  the three adapters ADR 0001 lists, if its stored books use syntax the spec
  does not parse.
- `RenderHost` has to be designed for more than one real host before a second
  consumer exists; if it is wrong, it costs a rewrite.
- A syntax chosen for standards reasons may need a parser that playmd then owns.

**Must now be true:**

- A test renders the same sample document through a server host and a browser
  host and compares the result.
- A check (a dependency rule or a test that searches the source) fails when a
  package depends on a consumer's editor or names a consumer app.
- No slice's "Done when" refers to a consumer's own test suite.

**Docs that said otherwise, reconciled with this decision on 2026-12-08:**
`docs/product/roadmap.md` (S3 "Done when"), `docs/product/playmd.md` (goals 7
and 9), `docs/reference/block-format.md` ("as today", "S3 ports them
unchanged"), `ARCHITECTURE.md` (the `next` row and "Where the first code comes
from"), and `AGENTS.md` (rule 8).

## Revisit if

A second consumer cannot be served by an adapter and keeps needing changes in
`core`, or `RenderHost` proves to cost more than a direct server and browser
split saves.
