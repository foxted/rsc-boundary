# @rsc-boundary/cli

Command-line interface for `@rsc-boundary/analyzer`. Coding agents, git hooks, Claude Code, and Cursor run this to audit React Server Components vs Client Components.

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
rsc-boundary hook <target>
rsc-boundary init-hooks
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

### hook

Stdin JSON in, analyzer feedback out. Used by Claude Code and Cursor; you normally install it with `init-hooks` rather than calling it yourself.

Targets:

| Target              | Host event                                           | Output                                                     |
| ------------------- | ---------------------------------------------------- | ---------------------------------------------------------- |
| `claude-post-tool`  | Claude Code `PostToolUse` (`Edit\|Write\|MultiEdit`) | `hookSpecificOutput.additionalContext` (or `--block`)      |
| `claude-stop`       | Claude Code `Stop`                                   | `additionalContext`; skips when `stop_hook_active` is true |
| `cursor-after-edit` | Cursor `afterFileEdit`                               | `{ "additional_context": "..." }`                          |
| `cursor-stop`       | Cursor `stop`                                        | `{ "followup_message": "..." }`; skips `loop_count > 0`    |

```bash
rsc-boundary hook claude-post-tool
rsc-boundary hook cursor-stop --framework next --fail-on warning
```

Shared flags: `--cwd`, `--framework`, `--fail-on`. `--block` applies to Claude targets only.

Hooks never modify source. Non-JS/TS edits and malformed/empty stdin exit `0` with no JSON. Findings are scoped to the edited (or git-changed) file, including import-chain boundary regressions.

### init-hooks

Write or merge Claude Code (`.claude/settings.json`) and Cursor (`.cursor/hooks.json`) hook entries. Idempotent: existing user settings and unrelated hooks are kept; a second run does not duplicate `rsc-boundary` entries.

```bash
rsc-boundary init-hooks
rsc-boundary init-hooks --agent claude --mode both
rsc-boundary init-hooks --agent cursor --mode post-edit
rsc-boundary init-hooks --dry-run
rsc-boundary init-hooks --command "pnpm exec rsc-boundary"
```

| Flag                           | Default                         | Notes                                      |
| ------------------------------ | ------------------------------- | ------------------------------------------ |
| `--agent claude\|cursor\|all`  | `all`                           | Which config files to touch                |
| `--mode post-edit\|stop\|both` | `both`                          | Post-edit vs stop events                   |
| `--command <cmd>`              | `npx --no-install rsc-boundary` | Binary prefix; `hook <target>` is appended |
| `--dry-run`                    |                                 | Print the JSON that would be written       |
| `--cwd <dir>`                  |                                 | Project root                               |

## Agent skill

[`skills/audit-rsc-boundaries`](../../skills/audit-rsc-boundaries) walks through `check` / `explain` / `graph`, the five rules, and `init-hooks`.

```bash
npx skills add foxted/rsc-boundary --skill audit-rsc-boundaries
```

Never auto-fixes source. Structured output is deterministic so agents and CI can consume it.
