# @rsc-boundary/analyzer

Static, build-free analyzer for React Server Components vs Client Components.

Walks TypeScript/TSX/JS/JSX, builds a module import graph (relative imports, `tsconfig` path aliases, index files, barrel re-exports), and runs structured rules that coding agents can consume.

Supports **Next.js App Router** and **TanStack Start**. Does not auto-fix source.

Use the [`rsc-boundary`](https://www.npmjs.com/package/@rsc-boundary/cli) CLI, or import the API:

```ts
import {
  analyzeProject,
  explainFile,
  buildBoundaryGraph,
} from "@rsc-boundary/analyzer";

const result = analyzeProject({
  projectRoot: "/path/to/app",
  framework: "auto",
});
```

## Rules

| ID                         | Severity | What it catches                                                                                     |
| -------------------------- | -------- | --------------------------------------------------------------------------------------------------- |
| `unnecessary-use-client`   | warning  | `'use client'` with no hooks, browser APIs, event handlers, or class components                     |
| `client-boundary-too-high` | warning  | `'use client'` on a route entry (`page`/`layout` or a TanStack Start route file)                    |
| `server-import-in-client`  | error    | Client-reachable module imports `server-only`, Node built-ins, or non-public `process.env`          |
| `non-serializable-prop`    | error    | Server Component passes functions/`Date`/`Map`/`Set`/`RegExp`/class instances to a Client Component |
| `missing-use-client`       | error    | Server module uses client-only APIs without `'use client'`                                          |

## Public API

- `analyzeProject(options)` — findings, summary, framework
- `explainFile(file, options)` — `server` / `client-entry` / `client-inherited` / `shared`, plus import chains
- `buildBoundaryGraph(options)` — nodes, edges, client entry points
- `RULES` — stable rule ids, severities, descriptions
