# Use Jupyter-shaped messages behind one Kernel interface, and wrap isolation providers

**Status:** proposed
**Date:** 2026-12-08
**Deciders:** Liam (to confirm)
**Amended:** 2026-12-08, after S0 question 5: Thebe rejected, field names decided

## Context

Code cells must run in Python in the browser, in real Jupyter kernels for
Python and other languages, and as compile-and-run for C, C++, Rust and Go.
The page wants one way to draw the results whichever backend produced them.
Isolating untrusted code is a security product in its own right; a mistake
there is a breach. Liam also expects a step-by-step player for algorithms
written in C or Python, which needs a result format that does not depend on the
language.

## Decision

Execution is described by a subset of the Jupyter messaging protocol:
`status`, `stream`, `display_data`, `execute_result`, `error`, with MIME
bundles for data. Three backends implement one `Kernel` interface: `pyodide`
(browser), `gateway` (a real Jupyter kernel in the exec service) and `runner`
(compile and run once, with stdin). The UI draws `KernelMessage` events and
does not know which backend sent them. The interface and the MIME allowlist are
in [execution-model](../reference/execution-model.md).

Server kernels run in `services/exec`, a separate process the Next.js app never
imports or hosts. The service does not build isolation; it calls a provider (a
local `bwrap` sandbox, E2B, or Vercel Sandbox, chosen in S0 question 7) and
gives each session its own sandbox without network and with limits on CPU,
memory, disk, processes, time and output. Access is by a short-lived signed
token that the Next.js app mints.

`KernelMessage` is flat and camelCase and keeps playmd's own field names. Jupyter
wraps each message in an envelope (`header.msg_type`, `content`) and names fields
differently, so the `gateway` backend has one function, `fromJupyter`, that
unwraps and renames, and no other code sees a Jupyter name. For protocol 5.5
[single source]:

| `KernelMessage` | Jupyter 5.5 |
|---|---|
| `status.state` | `status.content.execution_state` |
| `error.name`, `error.message` | `error.content.ename`, `error.content.evalue` |
| `execute_result.executionCount` | `execute_result.content.execution_count` |
| `stream.name`, `stream.text`, `display_data.data` | the same names, inside `content` |

Step visualization uses one language-neutral frame protocol: a program prints
lines that start with `@@playmd` followed by JSON, and a parser turns each into a
`display_data` message with the MIME type `application/vnd.playmd.frame+json`.

## Alternatives considered

- **Build our own sandbox** — rejected: isolation is a specialist field and a
  security boundary. The plan is to wrap a provider and keep the adversarial
  tests.
- **A bespoke result format per language** — rejected: every new language would
  need new UI.
- **WebAssembly toolchains for C in the browser** — considered, not chosen for
  S6: a compiler in the page is large and slow to start. Would revisit if the
  server provider's cost or latency proves a problem for C cells.
- **A hosted code-judge API for `runner`** — considered; S0 question 7 compares
  it with the provider options.
- **Thebe as the Jupyter client** — rejected. It connects a page straight to a
  Jupyter server, and playmd's browser only talks to the exec service. Measured
  on `thebe-core` 0.5.0 (MIT): it resolves to 828 packages, 2 of which have
  install scripts, and OSV lists 7 advisories in 3 of them (5 in `sanitize-html`
  2.13.1) [verified]. The `thebe` 0.9.3 package named earlier was not measured.
  Only `services/exec` speaks Jupyter, through `@jupyterlab/services` 7.6.7
  (BSD-3-Clause, 47 packages, 0 advisories, no install script [verified]) or the
  reference Python client.

## Consequences

**Better:**

- Adding a language is adding a kernel or a runner profile, not UI work.
- Python in the browser and Python on a server look the same to the page.
- The exec service can be hardened, rate-limited and replaced independently of
  the web app.

**Worse:**

- Server kernels need infrastructure, with a provider bill and an operations
  burden, and the answer depends on where the Next.js app deploys (open
  question in [playmd](../product/playmd.md#open-questions)).
- A subset of Jupyter's protocol means some rich outputs are dropped, such as
  interactive widgets from `ipywidgets`.
- Streamed frames add JSON parsing in the output path, and need caps.

**Must now be true:**

- Backends live in `packages/kernel/src/backends/` and implement `Kernel`.
- `services/exec` is never imported by `apps/*` or by any package, and never
  runs inside the Next.js process. It listens on localhost only until the
  adversarial suite passes and a `security-audit` review is recorded (S6).
- Exactly one function parses `@@playmd` lines.
- `fromJupyter` is the only code that reads a Jupyter field name. A table-driven
  test feeds it real 5.5 messages of the five types.
- Only MIME types in the allowlist are drawn; `text/html` is drawn only inside a
  sandboxed frame.
- Every session runs in its own sandbox, with no network.

## Revisit if

S0 shows no provider that meets the limits and cost, or the Jupyter subset
drops an output that real documents need, or a provider ships a first-party
renderer-ready protocol that makes our messages redundant.
