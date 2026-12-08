# Execution model

**Proposed design. Nothing here is built yet.** The decisions behind it are in
[ADR 0004](../decisions/0004-sandboxed-code-and-host-trust-policy.md) (who may
run what) and [ADR 0005](../decisions/0005-jupyter-messages-and-exec-service.md)
(how code runs). This page holds the details. The run-policy table lives in
ADR 0004 only; it is not repeated here.

## Backends

| Backend | Runs | Languages | State between runs | Needs a server |
|---|---|---|---|---|
| `pyodide` | in the browser, inside the sandbox | Python | yes, per session | no |
| `gateway` | a real Jupyter kernel, in the exec service | any with a Jupyter kernel | yes, per session | yes |
| `runner` | compile and run once, in the exec service | C, C++, Rust, Go | no | yes |

`runner` takes `stdin` and returns when the process exits. It is how a C
program prints frames for the step player without a C kernel.

## The `Kernel` interface

Sketch, in TypeScript, for `@playmd/kernel`:

```ts
interface ExecuteRequest {
  code: string;
  stdin?: string;
  timeoutMs: number;
}

type MimeBundle = Record<string, unknown>;

type KernelMessage =
  | { type: "status"; state: "busy" | "idle" }
  | { type: "stream"; name: "stdout" | "stderr"; text: string }
  | { type: "display_data"; data: MimeBundle }
  | { type: "execute_result"; data: MimeBundle; executionCount: number }
  | { type: "error"; name: string; message: string; traceback: string[] };

interface Kernel {
  readonly backend: "pyodide" | "gateway" | "runner";
  start(signal: AbortSignal): Promise<void>;
  execute(request: ExecuteRequest): AsyncIterable<KernelMessage>;
  interrupt(): Promise<void>;
  dispose(): Promise<void>;
}
```

The five message types are the subset of the Jupyter messaging protocol that a
renderer needs; the current version of that protocol is 5.5
[single source] ([spike S0](spike-s0.md), question 5). The sketch above does
not use Jupyter's field names. In 5.5 the status field is `execution_state`,
the error fields are `ename`, `evalue` and `traceback`, and the result counter
is `execution_count`. Decided 2026-12-08
([ADR 0005](../decisions/0005-jupyter-messages-and-exec-service.md)): the sketch
keeps its own names, and one function in the `gateway` backend unwraps
Jupyter's envelope and renames the fields. Every backend, including `pyodide` and
`runner`, produces this stream, so the UI has one code path.

## What an output may be

Outputs arrive as MIME bundles. Only these types are drawn; anything else is
dropped with a short note.

| MIME type | Drawn as | Limit |
|---|---|---|
| `text/plain` | text | output byte cap |
| `text/markdown` | markdown with every code tier off | output byte cap |
| `image/png`, `image/jpeg` | an image from a data URL | size cap |
| `image/svg+xml` | an image from a data URL (script does not run inside `<img>`) | size cap |
| `application/json` | a collapsible tree | output byte cap |
| `application/vnd.playmd.frame+json` | the step player | frame count and size caps |
| `text/html` | only inside a sandboxed iframe, like a widget; never inline | as a widget |

## The widget bridge

A widget runs in an iframe with `sandbox="allow-scripts"` and without
`allow-same-origin`, on its own origin, under a CSP that allows no network
([ADR 0004](../decisions/0004-sandboxed-code-and-host-trust-policy.md)). It
talks to the page only through `postMessage`. Every message, in both
directions, is parsed by a zod schema; an unknown type, a malformed payload or
an oversize message is dropped.

| Direction | Type | Payload | Rule |
|---|---|---|---|
| widget to page | `ready` | none | the page replies with `init` |
| page to widget | `init` | `params`, `theme` | sent once |
| page to widget | `params` | `values` | sent on every change |
| widget to page | `set-param` | `name`, `value` | the page validates it against the parameter's declaration (type, range, character limit) and ignores it otherwise |
| widget to page | `resize` | `height` | the page clamps it |
| both | `ping`, `pong` | none | no `ping` answered within `HEARTBEAT_TIMEOUT_MS`: the page removes the iframe |
| widget to page | `error` | `message` | shown in the block's error box |

## The frame protocol

A program in any language shows a step-by-step run by printing lines that start
with a sentinel. Ordinary lines are still ordinary output.

```
@@playmd {"v":1,"line":7,"title":"compare a[2], a[3]","views":[{"kind":"array","name":"a","values":[5,2,9,1],"mark":{"i":2,"j":3}}]}
```

- One JSON object per line. `v` is the protocol version. `line` is the source
  line the frame belongs to, so the player highlights it. `title` is optional.
- `views` is a list. First kinds: `array`, `chart` (an ECharts option as JSON),
  `table`, `text`. More arrive with the slices that need them.
- A parser turns each sentinel line into a `display_data` message with the MIME
  type `application/vnd.playmd.frame+json`. The player collects them and offers
  a scrubber, play, pause and speed.
- Helpers hide the printing: `playmd.frame(...)` in Python, and a single header
  `playmd.h` for C. They are sketches until S7.
- Caps: `MAX_FRAMES` per cell and `MAX_FRAME_BYTES` per frame, values set in S7.
  A cell that goes over the cap keeps the frames it has and shows a note.
- Automatic tracing, where the player needs no helper call, is out of scope
  until the helper-based player works.

## The exec service

`services/exec` runs `gateway` and `runner` kernels. It is a separate process
that the Next.js app never imports and never hosts, because a kernel that
hangs or is abused must not take the web server with it, and because serverless
functions cannot hold a long-lived WebSocket.

Sketch of the surface:

| Call | Purpose |
|---|---|
| `POST /v1/sessions` | start a session for a kernel or language; needs a bearer token; returns a session id and a WebSocket URL |
| `WS /v1/sessions/{id}/channel` | `execute` requests in, `KernelMessage` events out, as JSON |
| `DELETE /v1/sessions/{id}` | end the session and destroy its sandbox |

Authorization: the Next.js app signs a short-lived token (claims: document or
session id, allowed kernel, expiry, limits profile); the service verifies it
with the matching public key. No long-lived secret reaches the browser.

Every session gets its own sandbox with no network and these limits, all named
constants set in S6: CPU time and wall-clock time per execute, memory, disk,
process count, bytes of output per execute, idle timeout, and sessions per
token and per address.

## Isolation providers

playmd does not build isolation. The service calls a provider and the provider
holds the boundary.

| Provider | Use | Status |
|---|---|---|
| local `bwrap` sandbox | development and Electron. The learning repo has a precedent in `src/app/main/agents/jail/jail.ts`: it isolates files and processes, keeps the network and sets no limits ([spike S0](spike-s0.md), question 7) [verified] | S0 question 7 |
| E2B | hosted microVMs with a Jupyter-based code interpreter [unverified] | S0 question 7 |
| Vercel Sandbox | hosted microVMs [unverified] | S0 question 7 |

S0 runs the same C and Python cases through all three before S6 commits to one.
Which provider fits also depends on where the Next.js app deploys, an open
question in [playmd](../product/playmd.md#open-questions).

## Streaming

A code block executes only after its fence is closed and the stream that
carried it has finished. `@playmd/react` exposes this as `isIncomplete` on a
block, and the run policy refuses to start a cell while it is true. The
check is one place in code, covered by a test that streams a document one
character at a time and counts calls to `execute` (S2).
