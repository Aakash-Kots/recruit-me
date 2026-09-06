# 01 — Imported Profiles

## Goal

Make a candidate profile able to exist without a registered user, be recognisable as imported, carry its own display identity, **be visible to every read path**, and be claimed by the real person if they ever sign up — without forking into two profiles.

This is the foundation every later file attaches to. It ships no ingestion and no UI.

## Depends on

Nothing. Ships in PR 1 alongside `02-public-ingestion.md`.

---

## Model

```text
user (Better Auth)          candidate_profile                github_account
  id ◄──────── nullable ──── user_id                          candidate_profile_id ──┐
                             origin: self_registered|imported                        │
                             display_name                     github_user_database_id│ UNIQUE
                             avatar_url                       login                  │
                                    ▲                                                │
                                    └────────────────────────────────────────────────┘
```

Two independent facts, two columns:

- **`user_id IS NULL`** — nobody has claimed this profile. Changes when they sign up.
- **`origin`** — how the profile got here. Never changes.

A profile that was imported and later claimed has `origin = imported` and a non-null `user_id`. That distinction matters for the consent question in `04` and for any later "we sourced this person" reporting, and a single sentinel column cannot express it.

### Origin

```ts
export enum CandidateProfileOrigin {
  SelfRegistered = "self_registered",
  Imported = "imported",
}
```

Existing rows are `self_registered`, which is also the default, so the column needs no backfill.

---

## Schema changes

Per `.claude/rules/database.md`, each DB-backed enum is declared twice — a `pgEnum` array in `schema.ts` and a TS enum in `src/lib/enums/` — with identical string values.

```ts
// schema.ts, beside the other pgEnums
export const candidateProfileOriginEnum = pgEnum("candidate_profile_origin", [
  "self_registered",
  "imported",
]);
```

```ts
// src/lib/enums/candidate-profile.ts
export enum CandidateProfileOrigin {
  SelfRegistered = "self_registered",
  Imported = "imported",
}
```

### `candidate_profile`

```ts
export const candidateProfile = pgTable("candidate_profile", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  // Nullable: an imported profile has no account behind it until the person
  // signs up and claims it. Postgres treats every NULL as distinct, so the
  // unique constraint still holds one profile per real user while permitting
  // any number of unclaimed rows.
  userId: text("user_id")
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  origin: candidateProfileOriginEnum("origin")
    .notNull()
    .default("self_registered"),
  // Display identity lives here rather than being joined from `user`, because
  // an imported profile has no user row to join to. Backfilled from user.name.
  displayName: text("display_name"),
  avatarUrl: text("avatar_url"),
  headline: text("headline"),
  location: text("location"),
  yearsExperience: integer("years_experience"),
  isSearchable: boolean("is_searchable").notNull().default(false),
  // ... createdAt / updatedAt unchanged
});
```

Three deliberate choices:

**`userId` keeps `.unique()`.** Postgres treats each `NULL` as distinct in a unique index, so many unclaimed profiles coexist while a claimed user still gets exactly one profile. `ensureCandidateProfile` (`src/server/services/candidate-profile/ensure-candidate-profile.ts:38`) targets this constraint in its `onConflictDoNothing` and continues to work unchanged — it is never called with a null `userId`, because its input type requires a string.

**`onDelete: "cascade"` stays.** Deleting a real user still removes their profile. Imported profiles have no user to cascade from, so purging them is an explicit delete against `candidate_profile` — see *Deletion* below.

**`displayName` is nullable, then backfilled.** Adding a `NOT NULL` column to a populated table needs a default that would be wrong for every row. The column ships nullable, a backfill sets it from `user.name` for every existing profile, and reads move to `displayName` in `04`. Tightening it to `NOT NULL` is a later, separate change once nothing writes null.

### `github_account`

One added constraint, and it is the most important line in this file:

```ts
(table) => [
  // GitHub's numeric id, not the login: logins can be renamed, ids cannot.
  // Without this, importing a login that already exists — or a person signing
  // up for a profile we already imported — silently produces two profiles for
  // one human, and a recruiter sees them twice.
  uniqueIndex("github_account_user_database_id_idx").on(
    table.githubUserDatabaseId,
  ),
],
```

Today `candidateProfileId` is the only unique column (`src/server/db/schema.ts:632`), and `upsertGithubAccount` conflicts on it alone. Nothing prevents the same GitHub identity attaching to two profiles. Import makes that scenario routine rather than hypothetical.

**This constraint can fail to apply** if the database already holds duplicate `github_user_database_id` values. Check before generating the migration:

```sql
SELECT github_user_database_id, count(*)
  FROM github_account GROUP BY 1 HAVING count(*) > 1;
```

---

## Claiming

The collision this prevents is concrete. Today, when anyone signs up with GitHub, `auth-hooks.ts` runs in order:

1. `user.create.after` → `ensureCandidateProfile({ userId })` → **creates a new profile**
2. `account.create.after` → `requestGithubAccountIngestion({ userId })` → `upsertGithubAccount` on that new profile

If we had already imported that person, step 1 creates a second profile for them and step 2 attaches a second `github_account` row to it. The recruiter now sees two of the same person, one with history and one empty.

So claiming has to be designed here, not deferred.

### The rule

On `account.create.after` for provider `github`, before ensuring a profile: look for an existing `github_account` by `githubUserDatabaseId`.

| Existing row | Its profile | Action |
|---|---|---|
| none | — | today's path: ensure a profile for `userId`, ingest |
| found | `user_id IS NULL` | **claim**: set `user_id` on the imported profile, delete the empty profile the signup hook just created, ingest with the candidate's own token |
| found | `user_id` = this user | today's path: re-ingest |
| found | `user_id` = a different user | refuse and log; two accounts claim one GitHub identity |

The claim is a transaction: attach `user_id`, drop the orphan profile, leave `origin = imported` alone.

`user.create.after` is best-effort by design — its comment notes that a throw there "bricks the email" — so the claim runs in the `account` hook where it can be transactional, and tolerates the orphan profile having already been created.

### Ordering caveat

Better Auth commits the `user` row and fires `user.create.after` before `account.create.after`. The orphan profile therefore always exists by the time the claim runs, and deleting it is part of the claim rather than something to be avoided. The alternative — teaching `user.create.after` to look ahead at an account row that does not exist yet — is not available.

---

## The four joins

A nullable column that no query can read is not a feature. Four places inner-join `user` from `candidate_profile`, and an inner join against a null `user_id` does not error — it **drops the row**. Every one is a silent hide, which is the failure mode hardest to catch in review and in production.

| File:line | What breaks |
|---|---|
| `src/server/services/search/retrieve-candidates.ts:53` | **Recall.** Imported profiles never appear in any search result. This alone defeats the feature — and defeats the measurement the gate depends on. The file's own comment says "missing nobody matters more than ordering well" |
| `src/server/services/leads/helpers.ts:99` | Lead cards and pipeline boards. `load-pipeline-board.ts` treats a missing candidate as "drop the lead", so it disappears without an error |
| `src/server/services/verification/find-contradicted-verdicts.ts:66` | The contradicted-verdict review queue. Moot while imported profiles have no claims, but it would silently exclude them the moment they do |
| `src/server/services/calls/list-organization-calls.ts:67` | A workspace's call list drops calls scheduled against an imported candidate |

### Why not `leftJoin` + `coalesce`

The mechanical fix is to make each a left join and coalesce `user.name` with a fallback. This file does not, because it leaves four sites that must each remember the fallback, and every future read path inherits the same obligation.

Instead, **`candidate_profile` owns display identity.** That is what `display_name` and `avatar_url` are for, and once reads point at them the join disappears entirely:

```ts
// before
.innerJoin(user, eq(candidateProfile.userId, user.id))   // select: user.name

// after — no join at all
// select: candidateProfile.displayName, candidateProfile.avatarUrl
```

Keeping the profile's copy current for registered users is one write in `user.update.after`, alongside the existing handlers in `auth-hooks.ts`. That is the whole cost: one hook and a denormalised column, against four coalesce sites now plus every future one. `user.name` stays the source of truth for account and auth surfaces; the profile's copy is the display identity for recruiter-facing reads.

Once nothing reads `user` for display, `display_name` can be tightened to `NOT NULL` in a later change.

---

## Deletion

Imported profiles have no owning user, so nothing cascades to them. Two consequences:

- Purging a batch is an explicit `DELETE FROM candidate_profile WHERE id = ANY(...)`. Everything below it — `github_account`, repositories, commits, chunks — cascades from the profile as it does today.
- A claimed-then-deleted user cascades normally, taking the imported history with it. If a claimed profile's history should outlive account deletion, that is a separate decision and not this PR's.

---

## Files touched

| File | Change |
|---|---|
| `src/server/db/schema.ts` | `candidateProfileOriginEnum`; `candidate_profile` gains `origin`, `displayName`, `avatarUrl`, loses `notNull` on `userId`; `github_account` gains a unique index |
| `src/lib/enums/candidate-profile.ts` | new — `CandidateProfileOrigin` |
| `src/server/auth-hooks.ts` | `account.create.after` runs the claim check before ensuring a profile; `user.update.after` keeps `display_name`/`avatar_url` current |
| `src/server/services/candidate-profile/claim-imported-profile.ts` | new — the transactional claim |
| `src/server/services/github/find-github-account-by-user-id.ts` | new — lookup by `githubUserDatabaseId` |
| `scripts/db/backfill-display-name.ts` | new — one-off, sets `display_name`/`avatar_url` from `user.name`/`user.image` |
| `src/server/services/search/retrieve-candidates.ts` | drop the `user` join, read `displayName` |
| `src/server/services/leads/helpers.ts` | same |
| `src/server/services/verification/find-contradicted-verdicts.ts` | same |
| `src/server/services/calls/list-organization-calls.ts` | same |
| `src/lib/types/search.ts`, `src/lib/types/leads.ts` | summary types lose their `user` dependency |

After the schema edit, the operator runs `bun run db:generate` then `bun run db:migrate`, then the backfill script. Agents do not run database commands.

---

## Test plan

- `ensureCandidateProfile` still returns one profile per user, and two imported profiles with null `userId` coexist without violating the unique index.
- Claiming: given an imported profile for GitHub id X, a signup that links X attaches to it, deletes the orphan, and leaves `origin = imported`.
- Claiming refuses when the found profile belongs to a different user.
- The unique index rejects a second `github_account` for the same `github_user_database_id`.
- **A profile with `user_id` null appears in search recall.** This is the regression test the whole series exists for.
- Leads, contradicted verdicts, and organization calls all include profiles with a null `user_id`.
- `display_name` and `avatar_url` stay in sync when a registered user changes their name or image.

---

## Open questions

1. **Are imported profiles production data or a purgeable test corpus?** The series assumes production. If they are fixtures, `origin` needs a third value and every read path needs an exclusion filter — see the assumption at the top of the README. This changes `04` substantially and should be answered before this PR starts.
2. **Should a claimed profile keep `origin = imported` forever?** This file says yes, on the grounds that how a person arrived is a durable fact. The counter-argument is that after claiming there is no operational difference and the value only invites stale branching.
3. **What happens to an imported profile whose GitHub account is deleted or renamed?** Renames are handled — the numeric id is the key — but a deleted account leaves a profile whose evidence can never refresh, and nothing marks it.
