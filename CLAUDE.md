# Telos

A recruiter-focused tool: candidates assemble a living profile from GitHub, a resume, and live project demos; businesses browse and evaluate them.

This file is the repo-wide briefing for coding agents. Keep it short: only rules needed in almost every session belong here. Domain-specific detail lives in `.claude/rules/`.

---

## Environment

- **Runtime/package manager**: Bun. Always use `bun`, never `npm` or `yarn`.
- **Framework**: Next.js 16 App Router + React 19 + TypeScript strict (`noUncheckedIndexedAccess`).
- **Formatting / linting**: Biome formats (`biome.json`, formatter only); ESLint lints. No Prettier.
- **UI**: Tailwind v4 + shadcn/ui (New York, Neutral, CSS vars).
- **PDFs**: `@react-pdf/renderer` writes them on the server; `react-pdf` + `pdfjs-dist` read them in the browser. Confusable names, unrelated libraries. `pdfjs-dist` is pinned to react-pdf's exact dependency version — a worker/API mismatch is a hard runtime error.
- **Backend**: Drizzle ORM + Supabase Postgres, Supabase Storage, Better Auth, Redis, Inngest, Hono API.
- **Topology**: Next.js web app (`:3000`) talks to the DB directly via server actions. A standalone Bun Hono server (`server/`, `:4000`) serves non-web clients, webhooks, and the Inngest handler at `/api/inngest`. The web app never fetches Hono routes.
- **Workbench removed**: the in-attempt E2B workbench is gone; candidates work in their own harness. Only the follow-up sandbox remains. New plans and features must not reintroduce in-attempt sandboxes.

---

## Git Workflow

- **`main`** — the only long-lived branch. All PRs target `main`.
- **Feature branches** — short descriptive names (`resume-parsing`, `fix-github-rate-limit`).
- **Diffs** — always against `main`: `git diff main...HEAD`, `git log main..HEAD`.
- **Commits** — conventional format (`feat:`, `fix:`, `refactor:`, `chore:`, `perf:`), under 72 chars. Never `git add .` — stage files by name.
- **Never push to `main`.** Always push to the feature branch: `git push origin HEAD:<feature-branch>`. Confirm the branch with `git rev-parse --abbrev-ref HEAD` first.

---

## Commands

```bash
bun run all          # full dev stack: Next.js + Hono + Inngest on auto-picked free ports
bun run check        # lint, test, build, and typecheck with a pass/fail summary
bun dev              # Next.js dev server (Turbopack), validates env first
bun run server       # standalone Hono + Inngest server on :4000
bun run inngest:dev  # Inngest dev server, pointed at the Hono handler
bun run test         # unit tests (Vitest, single run)
bun run test:watch   # unit tests in watch mode
bun run lint         # ESLint
bun run format       # Biome: format the whole repo in place
bun run format:check # Biome: report unformatted files, write nothing
bun run typecheck    # tsc --noEmit
bun run deploy:server # demo deploy: Hono + Inngest to Cloud Run (hire-telos), then Inngest sync
bun run deploy:web   # demo deploy: Next.js to Vercel project telos-app at app.hiretelos.com
```

Both deploys read secrets from the gitignored `.env.cloudrun.local` (same keys as `.env.example`,
with production GitHub/Inngest credentials); the script fills in the public origins. Inngest Cloud's
free plan rejects the sync if any function's concurrency or batch size exceeds 5, or a batch timeout exceeds 30s.

`postinstall` runs `scripts/dev/copy-pdf-assets.ts`, which copies the pdf.js worker, cmaps,
standard fonts and wasm decoders out of `node_modules` into the gitignored `public/pdfjs/`.
pdf.js fetches them by URL at runtime, so a checkout without `bun install` renders nothing.

`bun run all` scans for free ports (frontend from 3000, Hono at frontend+1000, Inngest from 8288)
so several worktrees can run stacks at once. Set `PORT` to pin the frontend port.

Most of the repo predates Biome and is unformatted. Format only the files you touch
(`bunx biome format --write <files>`) — never run `bun run format` unasked; a repo-wide
reformat is its own PR.

### Critical Warnings

- **Never run db commands** — do not run `db:generate`, `db:migrate`, or `db:studio`. After schema changes, tell the user what to run.
- **Never hand-write migrations** — edit only `src/server/db/schema.ts`; never edit `src/server/db/migrations/`.
- **Bun commands are allowed** — install packages (`bun add`, `bun install`), run scripts, tests and checks. The exceptions are the db commands above and the dev servers below. Never `git add .`.
- **Never start dev servers** — do not run `bun run all`, `bun dev`, `bun run server`, or `bun run inngest:dev`, in the foreground or the background, on any port. The user runs the stack themselves. To verify a change, use `bun run check` and unit tests; when something genuinely needs a running server, say what you want to exercise and ask the user to start it.

### Environment Variables

- Env is typed and validated in `src/env.ts` (`@t3-oss/env-nextjs` + zod). When adding code that reads a new variable, add it to the correct section of `src/env.ts` — server vars under `server`, `NEXT_PUBLIC_*` under `client`.
- `.env.example` documents every variable; keep it in sync.

---

## Directory Map

```text
src/app/                    Next.js App Router pages, layouts, actions
src/shadcn-components/      shadcn/ui installs only
src/shared-components/      composed UI shared across pages
src/hooks/                  client React hooks
src/stores/                 Zustand stores
src/lib/                    bundle-safe: types, schemas, constants, enums, errors, helpers
src/server/                 server-only: db, auth, redis, storage, services
src/env.ts                  typed, validated environment
src/middleware.ts           route protection
server/                     standalone Hono API + Inngest serve handler
workers/                    Inngest functions (workflows/) and activities/
tests/unit/                 unit tests
scripts/dev/                dev launchers (validate env, spawn processes)
scripts/db/                 drizzle generate/migrate wrappers
```

---

## Non-Negotiable Rules

- **No barrel files** — no `index.ts` re-exports; import directly from source modules.
- **Services throw typed errors** — never return `{ success: false }`. Services are framework-agnostic: no `getUser()`, no Zod, no `import "server-only"`.
- **No infra clients in `src/lib/`** — DB, Redis, Supabase, and SDK clients belong in `src/server/` or `server/`. `src/lib/` is bundled to the client.
- **No `import "server-only"` in pure services** — only files using Next.js APIs like `next/headers` or `next/cache` need it; otherwise the Hono server can't import them.
- **Enums over magic strings** — fixed domain values live in `src/lib/enums/<domain>.ts`, separate from `src/lib/types/<domain>.ts`. No string-literal unions for domain values.
- **DB-backed enums need a `pgEnum` AND a matching TS enum, kept in sync** — declared twice (a `pgEnum` array in `schema.ts`, a TS enum in `src/lib/enums/<domain>.ts`); edit both in the same change with identical string values. They must never drift.
- **`type` over `interface`** — reserve interfaces for class contracts only.
- **No `any`, no inline object types** — name object input/return types.
- **All schemas in `src/lib/schemas.ts`** — derive types with `z.infer`, never duplicate schemas inline.
- **Shared constants in constants folders** — `src/lib/constants/<domain>.ts` or `server/lib/constants/<domain>.ts`.
- **No simple wrapper functions** — delete wrappers that only forward calls without adding policy, validation, or orchestration.
- **Deduplicate helpers into descriptively-named files** — no grab-bag `utils.ts`/`helpers.ts` (except `src/server/services/<service>/helpers.ts`).
- **Consolidated helper files, not one function per file** — group helpers by concept into a few files per feature; a helper used by one file stays private in it. See `.claude/rules/code-style.md` → Helpers and Utilities.
- **Named exports with JSDoc** — one sentence is almost always enough; see `.claude/rules/code-style.md` → Comments.
- **Immutability** — never mutate objects or arrays.
- **No dead code or TODOs** — no commented-out code, unused imports, unreachable branches, or TODO comments.
- **Input objects over positional args** — collapse >3 parameters into a single typed input object.
- **Do not edit unrelated code** — only touch code relevant to the task.

---

## Web UI Rules

- **Phosphor Icons only** — `@phosphor-icons/react`, never `lucide-react`.
- **Semantic Tailwind tokens only** — `bg-primary`, `text-muted-foreground`, etc.; never raw palette classes.
- **shadcn/ui for primitives** — install with `bunx shadcn@latest add <component>`.
- **All clickable elements need `cursor-pointer`**.
- **Use discriminated union props for distinct modes**.
- **Optimistic updates by default** — `useOptimisticAction` on the client, `refreshRouter: true` on the action; never wait on the round trip to move the UI. See `.claude/rules/components.md`.
- **Decompose large components into named sub-components**.
- **Tours use `GuidedTour`** — never `driver.js` directly. See `.claude/rules/components.md` → Guided Tours.
- **Every page gets a page-shaped `loading.tsx` skeleton** — navigation paints instantly, never blank; a parent's skeleton must not cover its child routes. See `.claude/rules/components.md` → Page Loading Skeletons.

---

## File Structure

Every code file uses named sections with this divider:

```typescript
// /////////////////////////////////////////////
/* Section Name */
// /////////////////////////////////////////////
```

Imports never get a divider. Canonical order:

- Components: Imports → Enums → Types → Constants → Helpers → Sub-components → Component
- Services: Imports → Enums → Types → Constants → Helpers → Service
- Actions: Imports → Enums → Types → Constants → Helpers → Actions
- Hono routes: Imports → Enums → Types → Constants → Routes
- Stores: Imports → Enums → Types → Store
- Hooks: Imports → Enums → Types → Constants → Hook

---

## Detailed Rules

`.claude/rules/` holds the detailed conventions, path-scoped so agents load them only when relevant:

| File | Scope |
|------|-------|
| `.claude/rules/code-style.md` | TypeScript style, naming, exports, helpers |
| `.claude/rules/components.md` | React UI, Tailwind, shadcn, component structure |
| `.claude/rules/api-conventions.md` | Server/client boundary, actions, services, Hono routes |
| `.claude/rules/database.md` | Drizzle schema, migrations, transactions |
| `.claude/rules/inngest.md` | Inngest event names, functions, activities |
| `.claude/rules/testing.md` | Unit test constraints |

Before changing a subsystem, read the matching rule file and at least two nearby examples. Existing code is the source of truth.

---

## PR Conventions

- **Title**: `feat(domain): short description`.
- **Body**: Summary, What Changed, Test plan.

---

## GitHub CLI

Use `gh` for PR operations:

```bash
gh pr view <NUMBER>
gh pr diff <NUMBER>
gh pr checkout <NUMBER>
```
