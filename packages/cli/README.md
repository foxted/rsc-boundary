# @rsc-boundary/cli

Command-line interface for `@rsc-boundary/analyzer`. Coding agents and git hooks run this to audit React Server Components vs Client Components.

```bash
pnpm add -D @rsc-boundary/cli
# or run without installing:
pnpm dlx @rsc-boundary/cli check
```

Binary name: `rsc-boundary`.

## Commands

```bash
rsc-boundary check [path]
rsc-boundary explain <file>
rsc-boundary graph [path]
```

### check

Audit a Next.js App Router or TanStack Start project.

```bash
rsc-boundary check
rsc-boundary check ./apps/web --framework next
rsc-boundary check --json
rsc-boundary check --format sarif
rsc-boundary check --changed
rsc-boundary check --since origin/main
rsc-boundary check --fail-on warning
```

Exit codes: `0` clean (or below `--fail-on`), `1` findings meet the threshold, `2` usage/runtime error.

### explain

Print whether a file is `server`, `client-entry`, `client-inherited`, or `shared`, and the import chain(s) that pull it into the client bundle.

```bash
rsc-boundary explain app/components/button.tsx
rsc-boundary explain app/components/button.tsx --json
```

### graph

Print the module boundary graph (nodes, edges, client entry points).

```bash
rsc-boundary graph --json
```

Never auto-fixes source. Structured output is deterministic so agents and CI can consume it.
