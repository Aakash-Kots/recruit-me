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

### One linear migration sequence, shared by every worktree

Migration files are append-only shared infrastructure — effectively a distributed counter — so a per-branch sequence cannot work. Two worktrees branching at `0018` both mint `0019`, and the collision is only visible once both merge. `origin/main`'s `migrations/` is therefore the single source of truth, and the next number is reserved at generate time.

`scripts/db/` implements this, and the git operations are the point rather than a side effect:

- `db:generate` **merges `origin/main` into the branch first**, so `schema.ts` and `migrations/` advance together. Checking out `migrations/` from main while `schema.ts` stayed on the branch was the original bug: drizzle read the difference as deletions and generated `DROP TABLE` for everything main had added. A conflicted merge aborts the command; `drizzle-kit` must never see a `schema.ts` full of conflict markers.
- A generated migration containing `DROP TABLE`, `DROP TYPE` or `DROP COLUMN` is **discarded, not published**, unless `--allow-destructive` is passed. On a shared sequence a drop nearly always means a stale branch rather than an intent, and publishing one hands every other worktree a migration that deletes tables their branch still needs. A rejected migration is deleted from disk too, so the next `db:migrate` cannot pick it up as though it had been approved.
- `db:generate` then publishes `migrations/` **and** `schema.ts` to `main` from a throwaway worktree. It fetches first and refuses to push a commit touching any other path. Both guards exist because a stale worktree once published pre-merge copies of four enum files and reverted them, breaking `main`'s typecheck.
- Never hand-write a commit to `main` to imitate any of this.

## Connections

- The app runtime uses the Supabase **transaction pooler** (port 6543, via `DATABASE_POOL_URL`).
- Migrations (DDL) use the Supabase **direct/session connection** (port 5432, via `DATABASE_URL`). `drizzle.config.ts` throws if pointed at the pooler.

## Queries

- Use the `drizzle-orm` query builder, not raw SQL.
- **Wrap related writes in a transaction** — when multiple writes must succeed or fail together, use `db.transaction(async (tx) => { ... })` and perform all writes through `tx`. Services accept a `DbOrTransaction` so callers can compose them.
