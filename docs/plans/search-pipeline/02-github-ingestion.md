# 02 — GitHub Ingestion

## Goal

Pull a candidate's repositories, language breakdown, and commit history into Postgres, filtered so that what lands is a defensible record of *work they actually did*.

This is the evidence base. Every verdict in PR 06 is only as trustworthy as this table.

## Depends on

`01-foundations.md` (profiles, typed Inngest, `workers/activities/`).

---

## Scope

**In:** repository metadata, per-repo language byte counts, commit metadata (SHA, author, timestamp, message, additions, deletions, changed-file count).

**Out:** diff and patch bodies. Storage and embedding cost scale with total lines ever written, and backfilling them over the REST API is slow. Phase 2 adds diffs for a candidate's top repos only, behind the same schema — see "Open questions".

---

## OAuth scope: decide this first

`src/server/auth-config.ts` configures the GitHub provider with a client ID and secret and **no `scope` array**. Default scopes grant public data only.

The consequence is not a visible error. It is that every private repository silently reads as *nonexistent*, so a senior engineer whose entire professional output is private looks identical to someone with no experience at all. Verification coverage collapses precisely for the candidates the product most wants to surface.

Options:

| Scope | Gets | Cost |
|---|---|---|
| *(default)* | Public repos only | Verification coverage is poor for most professionals |
| `read:user` | Profile detail, verified emails | Small ask, meaningfully better commit attribution |
| `repo` | Full private repo read | Large consent ask, large security surface — we would hold tokens that can read a candidate's employer's source code |

**Recommendation: `read:user` now, and treat `repo` as a product decision, not an engineering one.** If `repo` is ever added, it should be an explicit secondary opt-in with its own consent copy, never bundled into sign-in.

Whatever is chosen, the UI must state plainly what "no public evidence found" means, or the fairness constraint in the README is violated at the source.

---

## Schema changes

### Enums

`schema.ts`:

```ts
export const githubSyncStatusEnum = pgEnum("github_sync_status", [
  "pending",
  "syncing",
  "synced",
  "failed",
]);
```

`src/lib/enums/github.ts`:

```ts
/** Lifecycle of a candidate's GitHub ingestion. */
export enum GithubSyncStatus {
  Pending = "pending",
  Syncing = "syncing",
  Synced = "synced",
  Failed = "failed",
}
```

### Tables

```ts
export const githubAccount = pgTable("github_account", {
  id: text("id").primaryKey(),
  candidateProfileId: text("candidate_profile_id")
    .notNull()
    .unique()
    .references(() => candidateProfile.id, { onDelete: "cascade" }),
  githubUserId: text("github_user_id").notNull(),
  login: text("login").notNull(),
  syncStatus: githubSyncStatusEnum("sync_status").notNull().default("pending"),
  lastSyncedAt: timestamp("last_synced_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const githubRepository = pgTable(
  "github_repository",
  {
    id: text("id").primaryKey(),
    githubAccountId: text("github_account_id")
      .notNull()
      .references(() => githubAccount.id, { onDelete: "cascade" }),
    githubRepoId: text("github_repo_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    isFork: boolean("is_fork").notNull().default(false),
    isPrivate: boolean("is_private").notNull().default(false),
    isArchived: boolean("is_archived").notNull().default(false),
    stargazerCount: integer("stargazer_count").notNull().default(0),
    primaryLanguage: text("primary_language"),
    topics: text("topics").array().notNull().default([]),
    pushedAt: timestamp("pushed_at"),
    etag: text("etag"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("github_repository_account_repo_idx").on(
      table.githubAccountId,
      table.githubRepoId,
    ),
  ],
);

export const githubRepositoryLanguage = pgTable(
  "github_repository_language",
  {
    id: text("id").primaryKey(),
    githubRepositoryId: text("github_repository_id")
      .notNull()
      .references(() => githubRepository.id, { onDelete: "cascade" }),
    language: text("language").notNull(),
    byteCount: integer("byte_count").notNull(),
  },
  (table) => [
    uniqueIndex("github_repository_language_repo_lang_idx").on(
      table.githubRepositoryId,
      table.language,
    ),
  ],
);

export const githubCommit = pgTable(
  "github_commit",
  {
    id: text("id").primaryKey(),
    githubRepositoryId: text("github_repository_id")
      .notNull()
      .references(() => githubRepository.id, { onDelete: "cascade" }),
    sha: text("sha").notNull(),
    message: text("message").notNull(),
    authoredAt: timestamp("authored_at").notNull(),
    additions: integer("additions").notNull().default(0),
    deletions: integer("deletions").notNull().default(0),
    changedFileCount: integer("changed_file_count").notNull().default(0),
    isAuthoredByCandidate: boolean("is_authored_by_candidate")
      .notNull()
      .default(false),
    isExcluded: boolean("is_excluded").notNull().default(false),
    exclusionReason: text("exclusion_reason"),
  },
  (table) => [
    uniqueIndex("github_commit_repo_sha_idx").on(
      table.githubRepositoryId,
      table.sha,
    ),
    index("github_commit_authored_at_idx").on(table.authoredAt),
  ],
);
```

Two schema choices worth noting:

**`isExcluded` + `exclusionReason` rather than deleting filtered commits.** We keep the row and mark it. Evidence queries filter on `isExcluded = false`, but the excluded rows remain auditable — when a candidate disputes a verdict, we can show exactly what was discounted and why. Deleting would make the filter invisible and unfalsifiable.

**`authoredAt` is indexed** because essentially every evidence query in PR 06 is "what did this person do in this date range."

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | Four tables, one enum |
| `src/lib/enums/github.ts` | **new** — `GithubSyncStatus` |
| `src/server/services/github/` | **new** — `link-account.ts`, `list-repositories.ts`, `helpers.ts` |
| `workers/workflows/github/ingest-account.ts` | **new** — orchestration only |
| `workers/activities/github/*.ts` | **new** — all I/O |
| `src/server/ai/` | untouched |
| `src/server/auth-config.ts` | add `scope` to the GitHub provider |

Add dependency: `octokit`.

---

## Workflow structure

Per `.claude/rules/inngest.md`: workflows orchestrate, activities do I/O, and every activity call is wrapped in `step.run(...)` so it checkpoints.

```text
workers/workflows/github/ingest-account.ts     id: "github-ingest-account"
  step.run("fetch-viewer")            → executeFetchViewerActivity
  step.run("fetch-repositories")      → executeFetchRepositoriesActivity
  step.run("persist-repositories")    → executePersistRepositoriesActivity
  for each repo:
    step.run("fetch-languages-<n>")   → executeFetchLanguagesActivity
    step.run("fetch-commits-<n>")     → executeFetchCommitsActivity
  step.run("apply-exclusions")        → executeApplyExclusionsActivity
  step.sendEvent("trigger-embed")     → INNGEST_EVENT_CHUNKS_EMBED
  step.sendEvent("trigger-verify")    → INNGEST_EVENT_CLAIMS_VERIFY
```

Set `retries` explicitly. Throw `NonRetriableError` for permanent failures — revoked token, deleted account — so we do not burn retries on something that will never succeed. Deduplicate resyncs with a stable `inngest.send({ id })` keyed on candidate + day, so a candidate mashing "resync" does not enqueue twenty identical jobs.

Token retrieval reads the Better Auth `account` table where `providerId = "github"`. Handle `accessTokenExpiresAt` and refresh before use.

Rate limiting: GitHub allows 5,000 authenticated requests/hour. Use conditional requests with the stored `etag` — a `304 Not Modified` does not count against the limit, which makes incremental resync nearly free. On `403` with `x-ratelimit-remaining: 0`, sleep until `x-ratelimit-reset` via `step.sleepUntil` rather than retrying into the wall.

---

## Anti-gaming rules

This section is why the verification story is defensible rather than decorative. A resume claim checked against unfiltered GitHub data is trivially gameable, and a system that can be gamed by anyone who reads a blog post about it is worse than no system — it launders noise as proof.

Each rule below marks `isExcluded = true` with an `exclusionReason`.

| Rule | Excludes | Why |
|---|---|---|
| **Fork with no authored commits** | Repos forked and never touched | Forking a popular repo is one click. Unfiltered, anyone can "contribute to Kubernetes." |
| **Commit authored by someone else** | Commits where the candidate is committer but not author | Merges, rebases, and cherry-picks re-attribute the *committer* field. Attribute on author identity (matched against the account's verified emails and login), not committer. |
| **Vendored or generated paths** | `node_modules/`, `vendor/`, `dist/`, lockfiles, minified bundles, generated protobuf | A committed `node_modules` is hundreds of thousands of lines that represent zero work. Follow linguist's vendor/generated heuristics. |
| **Per-repo contribution cap** | Contribution beyond a cap in any single repo | Without a cap, one megarepo — or one bulk import — dominates a candidate's entire profile. Cap in the scoring layer, flag here. |
| **Implausible cadence** | Commits in bursts exceeding a per-day threshold | 10,000 commits in one day is a repo import or a migration script, not a day's work. |
| **Squashed history import** | Initial commits adding an entire codebase at once | "Initial commit, +180,000 lines" is a migration from another VCS, not authorship. |

None of these are perfect, and they should not pretend to be. They raise the cost of gaming from *trivial* to *deliberate and sustained*, which is the realistic goal. Document the residual gaps rather than claiming completeness: a determined actor can still fabricate a plausible commit history over months, and this system will not catch that.

Language attribution deserves a specific caution. GitHub's byte counts are computed over the *whole repository at HEAD*, not over the candidate's commits. A candidate who wrote the README of a 500k-line Rust project shows as "Rust." Weight language evidence by the candidate's own additions where commit data allows, and treat raw repo language bytes as weak evidence only.

---

## Key decisions

**Author identity over committer identity.** The single highest-leverage anti-gaming rule, because git's committer field is the easiest to accidentally or deliberately inflate.

**Exclusions are marked, not deleted.** Auditability. See above.

**ETags over timestamp-based incremental sync.** `pushed_at` comparison misses force-pushes and rewritten history; conditional requests are exact and do not consume quota.

---

## Rejected alternatives

- **GraphQL API instead of REST.** GraphQL would cut round trips meaningfully. Rejected for v1 because its rate limiting is point-based and harder to reason about under backoff, and REST's ETag support makes incremental resync cheap. Worth revisiting if ingestion latency becomes the bottleneck.
- **Ingesting the contribution calendar instead of individual commits.** Much cheaper, but it is a rendered aggregate with no repo, language, or message attached — useless for claim verification, which is the entire point.
- **Storing diffs now.** See Scope.

---

## Verification

1. Connect a GitHub account with a known public profile; confirm repo, language, and commit counts match what the GitHub UI shows.
2. Fork a large repo without committing; confirm it lands with `isExcluded = true` and reason `fork_no_authored_commits`.
3. Cherry-pick someone else's commit; confirm `isAuthoredByCandidate = false`.
4. Commit a `node_modules` directory; confirm the additions are excluded and do not inflate language bytes.
5. Re-run ingestion immediately; confirm most requests return `304` and rate-limit consumption is near zero.
6. Revoke the token mid-run; confirm `NonRetriableError`, `syncStatus = failed`, and a Sentry event.

---

## Open questions

- **Private repo scope.** See above. Product decision.
- **When diffs land (Phase 2), which repos?** Fetching every diff is prohibitive. Probable answer: top N repos by candidate-authored commit volume, capped, with the candidate able to nominate repos they consider representative.
- **Do we ingest organization repos the candidate contributed to but does not own?** Often where the real work is, but ownership and permission get complicated fast.
- **Resync cadence.** Nightly for opted-in candidates, on-demand, or lazily on profile view? Affects both API quota and how stale a verdict can be when a recruiter sees it.
