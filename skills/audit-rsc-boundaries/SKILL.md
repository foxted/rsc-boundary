---
name: audit-rsc-boundaries
description: >-
  Audits React Server Component vs Client Component boundaries with the
  rsc-boundary CLI (check, explain, graph, init-hooks). Use when investigating
  client bundle bloat, fixing server/client boundary errors, or reviewing
  'use client' placement in Next.js App Router or TanStack Start.
---

# Audit RSC boundaries

**CLI:** `@rsc-boundary/cli` (binary `rsc-boundary`). Parse-only; it never rewrites source. The unscoped `rsc-boundary` package on npm is **deprecated** (that name is the CLI binary, not an installable runtime).

Supports **Next.js App Router** and **TanStack Start**. Auto-detects the framework from the project; pass `--framework next` or `--framework start` when detection is ambiguous.

## When to use this skill

- The user wants an RSC boundary audit, or the client bundle looks too large.
- A Next.js or TanStack Start app throws server/client boundary errors (`createContext` is not a function, `Event handlers cannot be passed to Client Component props`, `You're importing a component that needs "use client"`, Node builtins in client code).
- You just edited `'use client'` / `'use server'` files and need to verify the graph.
- The user asks to keep coding agents from regressing boundaries (hooks).

If they only want the **in-browser overlay**, use `install-next` or `install-start` instead.

## 1. Run the analyzer

From the app root (the package with `next` or `@tanstack/react-start`):

```bash
npx --no-install rsc-boundary check
npx --no-install rsc-boundary check --changed --json
npx --no-install rsc-boundary explain app/components/button.tsx
npx --no-install rsc-boundary graph --json
```

Useful flags:

- `--changed`: git modified and untracked files only
- `--since origin/main`: files changed since a ref
- `--json` / `--format json|sarif|text`
- `--fail-on error|warning` (check exit 1 threshold; default `error`)
- `--framework auto|next|start`

Exit codes: `0` clean (or below `--fail-on`), `1` findings meet the threshold, `2` usage/runtime error.

Prefer `--json` when you will edit files from the report. Each finding has `ruleId`, `severity`, `file`, `line`, `column`, `message`, `fixHint`, and optional `chain`.

`explain <file>` prints `server` / `client-entry` / `client-inherited` / `shared` plus import chains into the client bundle. `graph` lists nodes, edges, and client entry points.

## 2. Rules and how to fix them

### `unnecessary-use-client` (warning)

File has `'use client'` but no hooks, browser APIs, event handlers, or class components. It ships to the client for no reason.

**Fix:** Remove `'use client'`. Keep the directive on the **leaf** that actually needs the browser. Server Components can render Client Components as children.

```tsx
// Before: whole file is a client entry, including static markup
"use client";
export function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

// After: Server Component wrapper; pass an island as children
export function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
```

### `client-boundary-too-high` (warning)

`'use client'` is on a route entry (`page` / `layout` / `template`, or a TanStack Start route file), so the **entire route** is a client bundle.

**Fix:** Push `'use client'` down to a nested island. Keep the route file a Server Component. Pass interactive UI through `children` or a small imported client leaf.

```tsx
// app/page.tsx (Server Component)
import { LikeButton } from "./like-button";

export default function Page() {
  return (
    <main>
      <h1>Posts</h1>
      <LikeButton />
    </main>
  );
}

// app/like-button.tsx
("use client");
import { useState } from "react";

export function LikeButton() {
  const [n, setN] = useState(0);
  return (
    <button type="button" onClick={() => setN((v) => v + 1)}>
      {n}
    </button>
  );
}
```

### `server-import-in-client` (error)

A client-reachable module imports `server-only`, a Node.js builtin (`fs`, `path`, `node:crypto`, …), or a non-public env var (`process.env.SECRET`, anything that is not `NEXT_PUBLIC_*` / `VITE_*` / `NODE_ENV`).

**Fix:** Split server helpers into a file that is **never** imported from a `'use client'` entry. Read secrets only on the server. Expose public config with `NEXT_PUBLIC_` or `VITE_`.

```ts
// lib/db.ts (server only)
import "server-only";
import { readFile } from "node:fs/promises";
export async function loadPosts() { /* ... */ }

// app/page.tsx (Server Component)
import { loadPosts } from "../lib/db";
import { PostList } from "./post-list"; // client leaf, serializable props only

export default async function Page() {
  const posts = await loadPosts();
  return <PostList posts={posts} />;
}
```

Do **not** import `lib/db.ts` from a Client Component.

### `non-serializable-prop` (error)

A Server Component passes a function, `Date`, `Map`, `Set`, `RegExp`, class instance, or symbol into a Client Component.

**Fix:** Pass JSON-safe data (strings, numbers, plain objects/arrays). For mutations, pass a Server Action (`'use server'` / `createServerFn`), not an inline callback. Serialize dates as ISO strings.

```tsx
// Server page
import { Toggle } from "./toggle";
import { saveDraft } from "./actions"; // "use server"

export default function Page() {
  return (
    <Toggle
      initial={false}
      savedAt={new Date().toISOString()}
      onSave={saveDraft}
    />
  );
}
```

Composition alternative: keep the callback on the server by passing **children** or slots instead of a render-prop function.

### `missing-use-client` (error)

A Server module uses `useState` / `useEffect` / other client hooks, `window` / `document` / other browser globals, or JSX event handlers (`onClick`, …) without `'use client'`.

**Fix:** Either add `'use client'` at the top of that **leaf** file, or move the interactive bits into a dedicated Client Component and leave the parent as a Server Component (preferred when the parent also fetches data).

```tsx
// app/search-field.tsx
"use client";
import { useState } from "react";

export function SearchField() {
  const [q, setQ] = useState("");
  return <input value={q} onChange={(e) => setQ(e.target.value)} />;
}
```

## 3. Recurring patterns (do these, in order)

1. **Leaf islands.** `'use client'` only on the smallest component that uses hooks, events, or browser APIs.
2. **`children` composition.** Server parents wrap client leaves; do not lift `'use client'` to the parent just to pass JSX through.
3. **Delete dead `'use client'`.** If `check` reports `unnecessary-use-client`, remove the directive.
4. **Separate server helpers.** Files that use `fs`, DB clients, `server-only`, or secret env vars must not be reachable from a client entry. `explain <file>` shows the chain.
5. **Serializable props only** across the server → client boundary.

Never apply `'use client'` to a whole route to silence an error. That is `client-boundary-too-high`.

## 4. Ongoing protection (hooks)

Install Claude Code and Cursor hooks so the agent re-runs the analyzer after edits and before it stops:

```bash
npx --no-install rsc-boundary init-hooks
npx --no-install rsc-boundary init-hooks --agent claude --mode both
npx --no-install rsc-boundary init-hooks --agent cursor --dry-run
```

This merges into `.claude/settings.json` (`PostToolUse` on `Edit|Write|MultiEdit`, plus `Stop`) and `.cursor/hooks.json` (`afterFileEdit`, `stop`). Re-running is idempotent and does not duplicate entries or strip unrelated hooks.

The agent does **not** need to invoke `rsc-boundary hook` itself; the IDE/CLI runs it. To audit the current tree, use `check` / `explain` / `graph` as in section 1.

## 5. Verify

- `rsc-boundary check` exits 0, or remaining findings are understood warnings.
- `explain` on files you touched: route files should be `server`; interactive leaves `client-entry`.
- If hooks were requested, confirm `.claude/settings.json` and/or `.cursor/hooks.json` contain `rsc-boundary hook` commands.

## Troubleshooting (brief)

- **Wrong project:** run from the Next/Start package, or pass that path as `check <path>`.
- **No git / `--changed` empty:** drop `--changed` or commit first.
- **False framework:** `--framework next` or `--framework start`.
- **Nothing in production overlay:** the visual provider is dev-only; this CLI is the static audit.
