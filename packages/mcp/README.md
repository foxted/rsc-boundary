# @rsc-boundary/mcp

Stdio [MCP](https://modelcontextprotocol.io) server for [`@rsc-boundary/analyzer`](https://www.npmjs.com/package/@rsc-boundary/analyzer). Coding agents (Cursor, Claude Code, Windsurf, VS Code) call it to audit React Server Components vs Client Components.

```bash
npx -y @rsc-boundary/mcp
```

Binary name: `rsc-boundary-mcp`. Transport is **stdio only**. Do not log to stdout; the MCP protocol owns that stream.

The server is read-only. It never writes or auto-fixes source.

## Setup

### Cursor

Add [`.cursor/mcp.json`](https://docs.cursor.com/context/model-context-protocol) in the project or `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "rsc-boundary": {
      "command": "npx",
      "args": ["-y", "@rsc-boundary/mcp"]
    }
  }
}
```

### Claude Code

```bash
claude mcp add rsc-boundary -- npx -y @rsc-boundary/mcp
```

### Generic MCP clients

Any client that can spawn a stdio server:

```json
{
  "mcpServers": {
    "rsc-boundary": {
      "command": "npx",
      "args": ["-y", "@rsc-boundary/mcp"]
    }
  }
}
```

Windsurf uses the same `mcpServers` shape. VS Code Copilot uses `"servers"` in `.vscode/mcp.json` with the same `command` / `args`.

## Tools

All tools set `readOnlyHint`, `destructiveHint: false`, and `idempotentHint: true`. Each call returns structured JSON plus a short text summary.

### `check_boundaries`

Analyze a project directory or file. Optional `framework` (`auto` | `next` | `start`), git filters (`changed`, `since`), `files`, `severity`, and `rules`.

Returns diagnostics (`rule`, `severity`, `file`, `line`, `column`, `message`, `fix`, optional `chain`) and summary counts.

### `explain_file`

Explain why `file` is `server`, `client-entry`, `client-inherited`, or `shared`. Includes the nearest `"use client"` import chain and diagnostics for that file. Optional `projectRoot` and `framework`.

### `get_boundary_graph`

Return nodes, edges, client entry points, and summary metrics (`byKind`, counts). Optional `path` scoping and `maxNodes` (default 200) keep the payload practical for LLM context windows.

Missing paths and analyzer errors come back as MCP tool errors (`isError: true`) instead of crashing the server.

## Related

- CLI: [`@rsc-boundary/cli`](https://www.npmjs.com/package/@rsc-boundary/cli) (`rsc-boundary check` / `explain` / `graph`)
- Library: [`@rsc-boundary/analyzer`](https://www.npmjs.com/package/@rsc-boundary/analyzer)
