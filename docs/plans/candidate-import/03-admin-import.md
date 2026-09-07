# 03 — Admin Import

## Goal

An admin pastes a list of GitHub logins and gets back a batch that reports, per login, whether it imported, was skipped as a duplicate, or failed and why.

This is the first platform-admin surface in the codebase, so it also introduces the role.

## Depends on

`01-imported-profiles.md`, `02-public-ingestion.md`. Ships in PR 2, conditional on the gate in the README.

This file replaces the ops script from `02` with a real surface: batch records, per-item outcomes, retry, and a role that makes "who loaded these people" answerable.

---

## There is no admin today

Every authorization primitive in the repo is scoped to an organization: `member.role` (plain text, written by Better Auth's org plugin), `organizationRoleEnum`, `assertOrganizationRole` — which requires an `organizationId` and looks up a `member` row. The `user` table has no role column. Better Auth's `admin` plugin is not installed. `createAuthenticatedAction` (`src/server/action-helpers.ts:26-53`) injects `user` and never a role.

So this file adds a platform-wide axis that did not exist.

### Minimal role, not the plugin

```ts
export const platformRoleEnum = pgEnum("platform_role", ["member", "admin"]);
```

```ts
// src/lib/enums/platform.ts
export enum PlatformRole {
  Member = "member",
  Admin = "admin",
}
```

```ts
// user table
platformRole: platformRoleEnum("platform_role").notNull().default("member"),
```

Better Auth's `admin` plugin was considered and rejected: it also adds ban and impersonation endpoints, and its own `role` column would need reconciling with the org plugin's hooks. One column and one assertion is a smaller surface for a screen only staff will open.

```ts
// src/server/services/platform/assert-platform-admin.ts
/** Throw unless the user holds the platform admin role. */
export async function assertPlatformAdmin(input: AssertPlatformAdminInput): Promise<void>
```

Throws `PlatformAdminRequiredError` (a typed error, per the services rule). Called inside every admin action handler and in the `/admin` layout — **not** in middleware, which only checks for a session cookie and never a role (`src/middleware.ts:10`). `AppRoute.Admin` joins `PROTECTED_ROUTES` for the cookie gate, but that is defence in depth, not the authorization.

The first admin is promoted with a one-off script in `scripts/ops/`, since there is no UI to grant a role and bootstrapping through one would be circular.

---

## Model

```text
github_import_batch ──< github_import_item
  createdByUserId          login
  status                   status
  isSearchableOnImport     candidateProfileId (nullable)
  counts                   error (nullable)
```

A **batch** is one admin submission. An **item** is one login within it. Items exist so a partial failure is inspectable and retryable rather than a number in a log line — with a thousand logins, "847 succeeded" is not an answer to "what happened to `octocat`".

```ts
export enum GithubImportBatchStatus {
  Pending = "pending",
  Running = "running",
  Completed = "completed",
  Failed = "failed",
}

export enum GithubImportItemStatus {
  Pending = "pending",
  Running = "running",
  Imported = "imported",
  Skipped = "skipped",
  Failed = "failed",
}
```

`Skipped` is distinct from `Failed` on purpose: a login already on the platform is the expected outcome of re-running a list, not an error, and conflating them makes a clean re-run look broken.

`Completed` means every item reached a terminal state, not that every item succeeded. A batch is `Failed` only if it could not run at all.

**The batch's `status` and its four counts are denormalised on purpose, and that needs saying.** Every one of them is derivable from `github_import_item` — `status` is "have all items reached a terminal state", and the counts are `count(*) group by status`. Only `Failed` is not derivable, because a batch that never ran has no items to aggregate. They are stored anyway because the batch list is the first screen an admin opens, and computing five aggregates per row over a thousand-item batch to render a progress bar is the wrong trade.

What makes that safe is naming the single writer: **the rollup is written in the same transaction as the item's terminal write**, never by a separate pass, so a count cannot disagree with the rows it summarises. Without that, this is exactly the drift the series argues against elsewhere — `01` earns its denormalised `display_name` by naming `user.update.after` as the one thing that keeps it current, and this table has to meet the same standard.

Note that `github_import_item.status` is *not* the same kind of column: `Imported` cannot be replaced by "has a non-null `candidate_profile_id`", because `onDelete: "set null"` deliberately breaks that equivalence so purging an imported profile still leaves the record that we imported it. That is what a consent audit reads.

---

## Schema changes

```ts
export const githubImportBatch = pgTable("github_import_batch", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  // Set null rather than cascade: the audit record of what was loaded must
  // outlive the staff account that loaded it.
  createdByUserId: text("created_by_user_id").references(() => user.id, {
    onDelete: "set null",
  }),
  status: githubImportBatchStatusEnum("status").notNull().default("pending"),
  // Recorded per batch, not read from a constant, so the decision to expose a
  // set of people to recruiters is attributable to a person and a moment.
  isSearchableOnImport: boolean("is_searchable_on_import")
    .notNull()
    .default(false),
  note: text("note"),
  totalCount: integer("total_count").notNull().default(0),
  importedCount: integer("imported_count").notNull().default(0),
  skippedCount: integer("skipped_count").notNull().default(0),
  failedCount: integer("failed_count").notNull().default(0),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
});

export const githubImportItem = pgTable(
  "github_import_item",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    batchId: text("batch_id")
      .notNull()
      .references(() => githubImportBatch.id, { onDelete: "cascade" }),
    login: text("login").notNull(),
    status: githubImportItemStatusEnum("status").notNull().default("pending"),
    // Set null rather than cascade: purging an imported profile must not erase
    // the record that we imported it, which is what a consent audit reads.
    candidateProfileId: text("candidate_profile_id").references(
      () => candidateProfile.id,
      { onDelete: "set null" },
    ),
    error: text("error"),
    startedAt: timestamp("started_at"),
    completedAt: timestamp("completed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("github_import_item_batch_login_idx").on(
      table.batchId,
      table.login,
    ),
    index("github_import_item_batch_status_idx").on(table.batchId, table.status),
  ],
);
```

The unique index on `(batchId, login)` makes a pasted list idempotent within its own batch — a duplicated login is dropped at insert rather than importing twice.

---

## Flow

```text
admin submits logins
  └─► createImportBatch (server action)
        ├─ assertPlatformAdmin
        ├─ normalise + dedupe logins
        ├─ insert batch + items (transaction)
        └─ inngest.send("github/import.batch", { batchId })

github/import.batch (new workflow)
  ├─ mark batch Running
  ├─ for each pending item, throttled:
  │     ├─ mark item Running
  │     ├─ resolve login ──► user(login:) exists?  no ──► Failed("no such login")
  │     ├─ github_account exists for that database id?  yes ──► Skipped
  │     ├─ insert candidate_profile (userId null, origin imported,
  │     │                            isSearchable from the batch)
  │     ├─ mark item Imported, record candidateProfileId
  │     └─ sendEvent("github/account.ingest", { candidateProfileId, login })
  └─ mark batch Completed, roll up counts
```

Two properties worth stating, because both are easy to get wrong:

**The batch workflow does not wait for ingestion.** An item is `Imported` once the profile exists and the ingest event is sent. Sync progress is `github_account.sync_status`, which already exists and already has a UI vocabulary (`GITHUB_SYNC_STATUS_LABELS`). Making the batch await every sync would hold a run open for hours and duplicate state the profile already owns.

**Identity resolution happens in the batch, not in ingestion.** The duplicate check needs GitHub's numeric id before a profile is created, so the batch spends one identity query per login. That query is cheap (1 point) and it is what lets `Skipped` be accurate. `start-sync` then re-reads identity in its own step — a deliberate duplicate, because the batch's read cannot be threaded through Inngest step state without being trusted across a replay boundary.

### Throttling

The fan-out is the only place that knows how many profiles are queued, so it owns the pacing rather than delegating to the ingest workflow's per-run limits. Concretely: a bounded loop with `step.sleep` between slices, sized from the sweep the README asks for, and a new `GITHUB_IMPORT_FANOUT_*` constant set in `src/lib/constants/github.ts`.

### Splitting the ingest function

`02` ships one function that branches on whether a login was supplied, which is right at fixture volumes. Bulk volume arrives here, and with it the starvation problem: at `throttle.limit = 30`/minute, a 10,000-profile load holds the lane for roughly five and a half hours. A new user who signs up and links GitHub queues behind it, and waiting hours to see their own profile populate is a first-impression path, not a background job.

So this PR gives imports their own lane: a second Inngest function on its own event, with its own `concurrency` and `throttle`, leaving `github-ingest-account` free for real signups.

`inngest.md` requires one function per file, so the orchestration moves to a shared handler module that both function files import — not duplicated, and not two functions exported from one file. One caveat to record: `singleton` is per-function, so a linked sync and an import sync for the same profile could run concurrently. In practice a profile is one or the other at a time and claiming transitions it, but the claim path should not enqueue an import.

The fan-out throttle above is then the only thing between a bulk load and the shared rate-limit pool — which is the argument for setting it conservatively and raising it with evidence.

---

## Admin screen

`/admin/imports`, gated by `assertPlatformAdmin` in the layout.

- **New batch** — a textarea of logins (newline or comma separated), an optional note, and an explicit *Make these profiles searchable* checkbox, unchecked by default. The checkbox writes `isSearchableOnImport`; `04` covers why it is a decision rather than a default.
- **Batch list** — status, counts, who submitted it, when.
- **Batch detail** — the item table, filterable by status, showing each login's outcome and error, with a link to the created profile and its live `sync_status`.
- **Retry failed** — re-enqueues only items in `Failed`.

Standard conventions apply: Phosphor icons, semantic Tailwind tokens, shadcn primitives, `cursor-pointer` on every clickable, sub-components extracted rather than one large file.

---

## Files touched

| File | Change |
|---|---|
| `src/server/db/schema.ts` | three pgEnums; `user.platformRole`; `githubImportBatch`, `githubImportItem` |
| `src/lib/enums/platform.ts`, `src/lib/enums/imports.ts` | new TS enums |
| `src/lib/schemas.ts` | `createImportBatchSchema` |
| `src/lib/enums/routes.ts`, `src/middleware.ts` | `AppRoute.Admin` |
| `src/server/services/platform/assert-platform-admin.ts` | new |
| `src/server/services/imports/*` | create batch, record item outcome, roll up counts |
| `src/lib/errors/platform.ts` | `PlatformAdminRequiredError` |
| `workers/workflows/imports/run-import-batch.ts` | new |
| `workers/activities/imports/*` | resolve login, create imported profile, mark item |
| `workers/workflows/functions.ts` | register |
| `src/app/admin/**` | the screen |
| `scripts/ops/promote-platform-admin.ts` | new — bootstrap the first admin |

---

## Test plan

- Unit: login normalisation and dedupe (case, whitespace, full URLs pasted instead of logins).
- Unit: `assertPlatformAdmin` throws for a member and passes for an admin.
- Unit: item outcome mapping — no such login → `Failed`; existing `github_account` → `Skipped`; otherwise `Imported`.
- Unit: batch roll-up counts equal the item statuses, and `Completed` requires every item terminal.
- Integration (manual): a batch of five known logins, one nonexistent and one already on the platform, produces 3 imported / 1 skipped / 1 failed.

---

## Open questions

1. **Should re-running a batch refresh existing profiles?** Today `Skipped` means untouched. "Refresh" is a different verb and probably belongs on the profile, not the batch.
2. **Is one admin role enough?** A single boolean-ish role covers this screen. The moment a second admin surface exists with different risk (deleting profiles, changing searchability in bulk), it will want granularity, and retrofitting is harder than starting with it.

> **Settled:** where the logins come from. **A hand-assembled list, pasted by an admin — that is the whole sourcing story for this series.** Discovery is deliberately a later stage with its own design doc.
>
> Two things that design will have to carry, recorded here so they are not rediscovered:
>
> - **The filter matters more than the source.** Without a quality floor — minimum repositories, recent activity, commits authored — a large discovered list spends ingest and embedding budget on profiles too thin to rank, diluting the results the feature exists to improve.
> - **Discovery is a confound in the gate.** A hand-picked fixture measures the ceiling; a discovery source produces a long tail of thin profiles, which is what the pool would actually look like. PR 1's fixture should therefore include weak profiles on purpose, or the measurement flatters itself.
