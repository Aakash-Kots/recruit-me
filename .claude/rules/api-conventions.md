---
paths:
  - "src/app/**/page.tsx"
  - "src/app/**/layout.tsx"
  - "src/app/**/actions.ts"
  - "src/server/**/*.ts"
  - "server/**/*.ts"
  - "workers/**/*.ts"
  - "src/middleware.ts"
---

# API and Architecture Conventions

## Server/Client Boundary

- **`src/lib/` is not safe for infrastructure clients** — any module that instantiates a client using secret credentials (DB, Redis, Supabase service role, SDKs) belongs in `src/server/` or `server/`, never `src/lib/`. `src/lib/` is bundled to the client.
- **Only add `import "server-only"`** to files using Next.js-specific APIs (`next/headers`, `next/cache`) or that must never run outside Next.js. Pure service/logic files shared with the Hono server must NOT include it.
- Never import `src/server/` modules from client components.
- Use `"use client"` only when a component needs client interactivity.

## Page Architecture

- Every `page.tsx` is a server component — no `"use client"` on pages.
- **Pages are thin routing shells** — no data fetching or business logic in `page.tsx`. A page renders a server component and passes route/search params to it.
- Client mutations use server actions from the colocated `actions.ts` — client components never fetch to the Hono API for reads or mutations. Exceptions: polling/WebSocket reads, and auth pages using the Better Auth SDK client.
- **Feature-scoped server actions belong in the domain's `actions.ts`** — no separate `[feature]/actions.ts` subfolders.

## Server Actions

- Use `createAuthenticatedAction` from `src/server/action-helpers.ts` for straightforward actions (auth + Zod validation + service call + error translation).
- Export directly as `export const` — no thin wrapper functions.
- Write inline actions only for complex orchestration.
- **Mutating actions set `refreshRouter: true`** — the action calls `refresh()` from `next/cache` after the handler succeeds, so the refreshed route rides back in the action's own response and an optimistic UI settles without a second round trip. Read actions (lists, searches, signed URLs, checks) never set it.

## Services

- `src/server/services/` is the single source of truth for business logic. Framework-agnostic: no `getUser()`, no Zod, no `import "server-only"`.
- Services are called by pages (reads), actions (writes), Hono routes, and Inngest workers.
- Services throw typed error classes on failure — never return `{ success: false }`.

## Hono API Routes

Routes in `server/routes/` serve non-Next.js clients: the Better Auth SDK, webhooks, other clients. The web app never fetches to Hono routes.

One file per domain (e.g. `server/routes/candidates.ts`), registered in `server/index.ts` via `app.route("/api/<domain>", routes)`.

- **Auth** — apply `authMiddleware` from `server/middleware/auth.ts`. Access the user via `c.get("user")`. The `AuthEnv` context type is shared from that file — never redeclare it per route.
- **Validation** — use `zValidator("json", schema)` from `@hono/zod-validator`. Reuse schemas from `src/lib/schemas.ts` — never define inline schemas in route files.
- **Response shape** — return `{ data: T }` on success and `{ error: { code, message } }` on failure, typed with `c.json<{ data: T }>()`.
- **HTTP status codes** — always pass as the second argument to `c.json()`: 400 bad input, 401 unauthenticated, 403 unauthorized, 404 not found, 500 unexpected.

### server/lib/ layout

Shared code across Hono routes lives in `server/lib/`, by kind: `server/lib/constants/<domain>.ts`, `server/lib/enums/<domain>.ts`, `server/lib/types/<domain>.ts`, `server/lib/helpers/<domain>/<name>.ts`. Nothing lives loose at the `server/lib/` root, and exported types never live inside route or helper files.

## Auth

- Use `getUser()` from `src/server/auth.ts` in Next.js server components.
- Use `authMiddleware` from `server/middleware/auth.ts` in Hono routes.
- `src/middleware.ts` handles route protection via the Better Auth session cookie.
