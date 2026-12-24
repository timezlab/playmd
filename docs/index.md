# Docs map

Navigation only. Entry points: [README](../README.md) for people,
[AGENTS.md](../AGENTS.md) for agents, [ARCHITECTURE.md](../ARCHITECTURE.md) for
the package map.

## Product

- [playmd](product/playmd.md): problem, goals, non-goals, success metrics,
  open questions.
- [roadmap](product/roadmap.md): slices S0 to S10, each with an observable
  done condition.

## Decisions

Append-only. A reversed decision gets a new ADR and a forward link, never an
edit.

- [0001](decisions/0001-own-monorepo-named-playmd.md): its own monorepo, named
  playmd (accepted).
- [0002](decisions/0002-unified-core-react-markdown-compatible.md): unified
  core, react-markdown-compatible props, `marked` only as block splitter
  (proposed).
- [0003](decisions/0003-params-and-expressions-not-code.md): interactivity is
  parameters and expressions, not code (proposed).
- [0004](decisions/0004-sandboxed-code-and-host-trust-policy.md): sandboxed
  code, and a host policy that decides what auto-runs (proposed).
- [0005](decisions/0005-jupyter-messages-and-exec-service.md): Jupyter-shaped
  messages, one `Kernel` interface, an exec service over isolation providers
  (proposed).
- [0006](decisions/0006-neutral-shared-library-consumers-adapt.md): a neutral
  shared library: standards first, consumers adapt, server and client both
  supported (accepted).
- [0007](decisions/0007-pandoc-attribute-syntax-for-containers-spans-highlight.md):
  Pandoc's attribute syntax for containers, spans and highlight (accepted).
- [0008](decisions/0008-render-pipeline-stages-owners-and-hosts.md): the
  markdown-to-DOM pipeline in ten stages, each with one owner and one place to
  run (accepted).
- [0009](decisions/0009-inline-svg-after-a-sanitizer-that-also-scopes-it.md):
  engine SVG is drawn inline, after a sanitizer that also scopes it (accepted).
- [0010](decisions/0010-code-fence-info-strings.md): a code fence's info string is
  the language first, then `{key=value flag}` where a bare key is a flag (accepted).

## Guides

- [ubuntu-setup](guides/ubuntu-setup.md): from an empty Ubuntu machine to a green
  `pnpm verify`, and how to see the docs app from another computer.

## Reference

- [prior-art](reference/prior-art.md): react-markdown, Streamdown, MDX,
  remark-directive, Thebe, Quarto, A2UI and others: what playmd takes and
  leaves, with evidence labels.
- [block-format](reference/block-format.md): the syntax of every block, built and
  proposed, and the expression language.
- [execution-model](reference/execution-model.md): backends, the `Kernel`
  interface, message and MIME allowlist, the widget bridge, the frame
  protocol, the exec service.
- [spike-s0](reference/spike-s0.md): answers to the ten questions of S0, with
  evidence labels and what each changes.
- [react-markdown-parity](reference/react-markdown-parity.md): every place
  `@playmd/react` differs from react-markdown 10.1.0, and how the 87 ported
  cases fare.
- [bundle-baseline](reference/bundle-baseline.md): the size of core + react and of
  each plugin at the end of every slice, and the command that measures it.
- [render-cost](reference/render-cost.md): the time of a streamed update, of a
  picture and of a parameter's change, the limits set from them, and the commands
  that measure them.

## Specs

- [001-core-react-parity](../specs/001-core-react-parity/spec.md): S1's core
  pipeline, React renderer and react-markdown parity (Spec Kit: spec, plan,
  tasks).
- [002-streaming](../specs/002-streaming/spec.md): S2's streaming render, block
  split and repair, and ADR 0007's syntax behind a plugin.
- [003-visual-plugins](../specs/003-visual-plugins/spec.md): S3a's plugin contract,
  hosts, sealing, and the math, code, columns and ink plugins.
- [004-diagram-plugins](../specs/004-diagram-plugins/spec.md): S3b's D2, Graphviz,
  ECharts and Mermaid plugins, `@playmd/next` and the docs app.
- [005-params-expressions](../specs/005-params-expressions/spec.md): S4's parameters,
  expression language, bound blocks and URL state.

## Other

- [handover, 2026-12-24](handover-2026-12-24.md): where the work stands as it moves to
  Ubuntu: what is done and checked, what the owner must decide, how S5 starts.
- [tech-debt](tech-debt.md): known gaps left on purpose.
