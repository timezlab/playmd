# Run code only in a sandbox, and let a host policy decide what runs on open

**Status:** proposed
**Date:** 2026-12-08
**Deciders:** Liam (to confirm the matrix below)
**Amended:** 2026-12-08, after S0 questions 1, 2 and 5; see the end

## Context

Liam wants some Python to run as soon as a page opens, widgets that draw and
react, and kernels for C and other languages. Documents reach playmd from three
kinds of source: the **author** (content the host knows belongs to its owner,
for example a file in the repo), an **agent** (text a model generated in this
session), and **anonymous** (anything else). Chat text also arrives half
written. A block that says `run=auto` is written by whoever wrote the document,
so it cannot be the thing that grants permission.

The learning app's ADR 0005 states that its engines take only text or JSON and
run no AI-written code. playmd goes further than that, so the learning app
keeps its rule by configuration, not by playmd refusing to run code.

## Decision

Code has three places to run, none of them the host page:

1. **Widget:** HTML, SVG and JS in an iframe with `sandbox="allow-scripts"`
   and without `allow-same-origin`, on its own origin, under a CSP that allows
   no network. It talks to the page through a zod-validated `postMessage`
   bridge, and a heartbeat watchdog removes a frame that stops answering.
2. **Pyodide:** Python in the browser, inside the same kind of sandbox, except
   that its CSP lets `connect-src` reach the one origin that serves its runtime
   files (about 14 MB) and nothing else. With `connect-src 'none'` it never
   finished loading in the S0 test.
3. **Server kernel:** `gateway` and `runner` backends in the exec service
   ([ADR 0005](0005-jupyter-messages-and-exec-service.md)).

`run=auto` on a block is a request. One function, `decideRun`, returns `auto`,
`manual` or `deny` from the backend and the source trust. The matrix is:

| Backend | author | agent | anonymous |
|---|---|---|---|
| Declarative tier 1 | auto | auto | auto |
| Widget | auto | auto | auto |
| Pyodide | auto if requested | auto after a one-time per-document consent, else manual | manual |
| Server kernel | auto only if the host grants it, else manual | manual | deny |

Each frame is a separate document on its own origin, served with its own CSP
header. A `srcdoc`, `blob:` or `data:` document inherits the host page's CSP and
can only tighten it, so none of them can give a frame `unsafe-eval`.

Nothing runs while a block is incomplete or while its stream is still going.
The consent for an agent document is asked once per document, names what will
run, and is not stored beyond the session.

**The matrix is a proposal. Liam has not confirmed it, and S5 starts only after
he does.**

## Alternatives considered

- **No code at all** — rejected: the product goal includes Python and C visuals
  and step-by-step algorithms.
- **Iframes with `allow-same-origin`** — rejected: the frame would share the
  page's storage and cookies, and the sandbox would stop being one.
- **Run all Python on a server** — rejected: a trivial cell would pay network
  latency and cost, and would hand every reader a server process to abuse.
- **Trust the author on every backend by default** — rejected: an author's
  document may contain pasted or generated text the host cannot tell apart. A
  host that wants this grants it explicitly.

## Consequences

**Better:**

- A document from any source can contain interactive content without risking the
  page, because tiers 1 and 2 hold by construction.
- One function owns the answer to "may this run?", so a security review reads
  one place.

**Worse:**

- Every widget pays for an iframe and a message hop.
- Pyodide has a large first download; the consent prompt adds a step for
  agent documents.
- The host must know the source of a document, and a wrong label (agent text
  marked as author) removes the protection. That is the host's integration
  work, and the docs must say so loudly.

**Must now be true:**

- `decideRun` in `packages/kernel/src/policy.ts` is the only code that decides
  whether a cell starts. No component calls `Kernel.execute` without a
  decision from it.
- `decideRun` returns `manual` or `deny` whenever the block is incomplete or
  `isStreaming` is true. A test streams a document one character at a time and
  counts `execute` calls: zero before the stream ends.
- The widget iframe has no `allow-same-origin` and its CSP has no network
  source; a test loads an adversarial widget that tries `fetch`,
  `parent.document`, navigating `top` and `while(true)`.
- A consumer enables tiers by configuration, and the default configuration of
  a new `<Markdown>` enables tier 1 only. Learning enables tier 1 and nothing
  more.
- The Pyodide frame loads with `connect-src` set to its runtime origin, and a
  `fetch` and a `pyfetch` to any other origin fail.
- A table-driven test covers every cell of the matrix.

## Revisit if

The matrix turns out to be too strict for how documents are really used (many
`manual` clicks on author documents), or a sandbox escape is found in the
iframe or Pyodide setup, or S0 question 1 or 2 shows that the intended CSP
does not hold in Electron.

## Amendment, 2026-12-08: what S0 changed

From [spike S0](../reference/spike-s0.md), on Chrome 158 only (Electron was not
tested):

- **The widget frame has no network; the Pyodide frame does not.** Pyodide must
  fetch its own runtime, so its frame may reach that origin and no other.
  Loading the runtime another way, for example injecting it, was not tried.
- **A frame is a document on its own origin with its own CSP header**, never
  `srcdoc`, `blob:` or `data:` (question 2).
- **An MCP App cannot run tier 2 widgets or Pyodide.** The MCP Apps specification
  (SEP-1865) wraps a web view in a sandbox proxy on another origin whose iframe
  has `allow-scripts` and `allow-same-origin`, and its default CSP has no
  `unsafe-eval` (question 5) [single source]. playmd's own widgets keep an opaque
  origin. S9 offers tier 1 and static posters there, and more only if the host
  grants more than the default.
