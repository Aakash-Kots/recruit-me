---
paths:
  - "src/server/db/**/*.ts"
  - "src/server/services/**/*.ts"
---

# Database Rules

## Schema and Migrations

- Schema lives in `src/server/db/schema.ts` (Drizzle `pgTable`/`pgEnum` definitions).
- **DB enums get a `pgEnum` in `schema.ts` AND a matching TS enum in `src/lib/enums/<domain>.ts`, kept in sync** — every enum backing a column is declared twice and both copies must always match. `src/lib/` must not import `schema.ts`, so app code references the TS enum, never a string-literal union. Edit both in the same change with identical string values.
- **Never manually create or edit migration files** under `src/server/db/migrations/` — no hand-written `.sql`, no editing `meta/`. Always change `schema.ts` and have the user run `bun run db:generate`.
- **Never run db commands autonomously** — after schema changes, tell the user to run `bun run db:generate` and (when ready) `bun run db:migrate`.

## Connections

- The app runtime uses the Supabase **transaction pooler** (port 6543, via `DATABASE_POOL_URL`).
- Migrations (DDL) use the Supabase **direct/session connection** (port 5432, via `DATABASE_URL`). `drizzle.config.ts` throws if pointed at the pooler.

## Queries

- Use the `drizzle-orm` query builder, not raw SQL.
- **Wrap related writes in a transaction** — when multiple writes must succeed or fail together, use `db.transaction(async (tx) => { ... })` and perform all writes through `tx`. Services accept a `DbOrTransaction` so callers can compose them.
