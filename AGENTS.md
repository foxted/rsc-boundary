# AGENTS.md — RSC Boundary

Guidance for AI and human contributors. Keep changes scoped and consistent with this layout.

## Purpose

Monorepo for **RSC Boundary**: tooling that visualizes the boundary between **React Server Components** and **Client Components** in any RSC-capable React framework. Published packages live under `packages/`; the **demo site** lives under `apps/web`; lightweight adapter smoke-tests live under `playgrounds/`.

## Layout

| Path                       | Role                                                                                                            |
| -------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `packages/core`            | `@rsc-boundary/core` — framework-agnostic: fiber walk, highlights, devtools UI, `FrameworkAdapter` contract.    |
| `packages/next`            | `@rsc-boundary/next` — Next.js App Router adapter + `RscBoundaryProvider`.                                      |
| `packages/start`           | `@rsc-boundary/start` — TanStack Start adapter + `RscBoundaryProvider`.                                         |
| `packages/analyzer`        | `@rsc-boundary/analyzer` — static RSC server/client boundary analyzer.                                          |
| `packages/cli`             | `@rsc-boundary/cli` — `rsc-boundary` CLI (`check`, `explain`, `graph`, `hook`).                                 |
| `packages/mcp`             | `@rsc-boundary/mcp` — stdio MCP server wrapping the analyzer for coding agents.                                 |
| `apps/web`                 | Next.js app: marketing, docs snippets, interactive examples. Depends on `@rsc-boundary/next` via `workspace:*`. |
| `playgrounds/next`         | Minimal Next.js 16 App Router app that smoke-tests `@rsc-boundary/next`. Private, not published.                |
| `playgrounds/start`        | Minimal TanStack Start app that smoke-tests `@rsc-boundary/start`. Private, not published.                      |
| `config/typescript-config` | Shared TypeScript configs (`@repo/typescript-config`).                                                          |

**Rule of thumb:**

- Framework-agnostic detection / highlight logic → `packages/core`.
- Next.js-specific adapter changes (internals list, root element) → `packages/next`.
- TanStack Start-specific adapter changes → `packages/start`.
- Static analyzer, CLI, and MCP server → `packages/analyzer`, `packages/cli`, `packages/mcp`.
- Wiring, copy, and example routes for the public site → `apps/web`.

## Stack

- **Package manager:** `pnpm` (see root `packageManager`).
- **Monorepo:** Turborepo (`turbo.json`).
- **App:** Next.js App Router, React 19, TypeScript strict.

## Commands (repo root)

```bash
pnpm install
pnpm dev           # turbo run dev
pnpm build         # turbo run build
pnpm lint          # oxlint (see .oxlintrc.json)
pnpm format        # prettier --write .
pnpm format:check  # prettier --check .
pnpm knip          # unused files, exports, and dependencies
pnpm check-types   # turbo run check-types
pnpm test          # Vitest via turbo
```

Run a single workspace with `pnpm --filter <name> <script>` (e.g. `pnpm --filter web dev`).

CI (`.github/workflows/ci.yml`) runs gitleaks, then `pnpm lint`, `format:check`, `check-types`, `knip`, `test`, and `build`. Action versions are pinned to full commit SHAs. `pnpm install` in CI uses `--frozen-lockfile --ignore-scripts`.

## Conventions for this project

- **Server vs client:** Be explicit: `"use client"` only where needed. Library code that must run on the client should be isolated and documented (entry points, dev-only imports). Avoid pulling client-only modules into RSC entry paths.
- **Public API:** Export a small, stable surface from each package (e.g. main entry in `package.json` `exports`). Internals stay unexported or under `/internal` if you split files.
- **Dependencies:** Prefer peer dependencies for `react`, `react-dom`, `next`, and `@tanstack/react-start` in the library with ranges aligned to the app; avoid pinning app-only deps inside the package unless necessary.
- **Quality:** Match oxlint and TypeScript configs; no `any` without justification. Prefer named exports unless the repo already uses a default for a specific entry.
- **Testing:** When tests exist, use **Vitest** for unit/integration and **Playwright** for E2E if/when added. Follow existing project scripts.

## Engineering rules

These apply to all work in this repo:

- **Do not add unnecessary `useEffect`.** Prefer derived state, event handlers, and CSS/`style` props. Effects are for subscriptions, observers, and true mount/unmount cleanup only.
- **Forms:** use `react-hook-form` with a `zod` schema. Do not invent ad-hoc form state.
- **Mutations:** prefer Route Handlers / API routes over Server Actions.
- **Never use Blocks** (Vercel Blocks or similar block-kit UI generators).
- **Never merge pull requests or publish packages without explicit human approval.** Open a PR for review and stop there unless asked to merge or release.

## AI workflow

1. Read the **nearest** `package.json` and `tsconfig` for the package you're editing.
2. After substantive edits, run **`pnpm lint`**, **`pnpm format:check`**, **`pnpm knip`**, and **`pnpm check-types`** from the root (or the relevant `--filter` for types).
3. Prefer **small PR-sized diffs**: one concern per change (e.g. "highlight styles" vs "playground route").
4. Do **not** add unsolicited root-level docs or refactor unrelated packages.

## Out of scope (unless explicitly requested)

Rewriting the whole monorepo, changing Next/React majors without a tracked task, or adding heavy dependencies to the library without a clear need.

## Cursor Cloud specific instructions

Dependencies are refreshed on startup via `pnpm install`. Node 22 and `pnpm` are preinstalled. Standard commands are in "Commands (repo root)" above; nothing extra is needed to lint/type-check/test/build.

- **The interactive boundary overlay is dev-only.** `apps/web` (port 3000, `pnpm --filter web dev`) is the marketing/docs site; its Examples page shows static previews, not the live tool. To exercise the actual product feature, run a playground that mounts `RscBoundaryProvider` in dev mode: `pnpm --filter next-playground dev` (port **3001**) or `pnpm --filter start-playground dev` (Vite, defaults to **3000**). Then click the **"RSC" pill** in the page's bottom-left corner to toggle blue "Server" / orange "CLIENT" boundary labels.
- **Port collisions:** `web` and `start-playground` both default to 3000. Run them separately or pass a different port to one (`next-playground` is already on 3001).
- Packages (`core`/`next`/`start`) are libraries with no dev server; their `dev` is `tsup --watch`. Turbo builds them first automatically via `^build`, so running an app's dev/build picks up package changes.
