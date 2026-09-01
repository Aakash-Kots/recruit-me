# 02 — GitHub Ingestion

## Goal

Pull a candidate's repositories, language breakdown, and commit history into Postgres, filtered so that what lands is a defensible record of *work they actually did*.

This is the evidence base. Every verdict in PR 06 is only as trustworthy as this table.

## Depends on

`01-foundations.md` (profiles, typed Inngest, `workers/activities/`).

---

## Scope

**In:** repository metadata, per-repo language byte counts, commit metadata (SHA, author, timestamp, message, additions, deletions, changed-file count).

**Out:** diff and patch bodies, and anything that needs a per-commit file list. Storage and embedding cost scale with total lines ever written, and the per-commit detail endpoint costs one request per commit. Phase 2 adds diffs for a candidate's top repos only, behind the same schema — see "Open questions".

---

## OAuth scope: already correct, and nothing to change

An earlier draft of this document recommended adding `scope: ["read:user"]` to the GitHub provider in `src/server/auth-config.ts`. **That was wrong, and the file is deliberately left untouched.**

Better Auth v1.4.18 (`@better-auth/core`, `packages/core/src/social-providers/github.ts`) already sends `read:user user:email` by default:

```ts
const _scopes = options.disableDefaultScope ? [] : ["read:user", "user:email"];
if (options.scope) _scopes.push(...options.scope);
```

Two consequences worth recording, because both are easy to get backwards:

- A user-supplied `scope` array **merges with** the defaults rather than replacing them. Re-listing `read:user` would simply duplicate it in the URL.
- Do **not** set `disableDefaultScope: true` without re-adding `user:email`. `getUserInfo` calls `/user/emails` unconditionally, that endpoint 404s without the scope, and a user with no public profile email then fails signup outright.

For what this pipeline actually reads — public repositories, their commits, and their languages — **no scope is required at all**. Verified against `X-Accepted-OAuth-Scopes`, which is empty for `/user`, `/user/repos`, and `/users/{u}/repos`.

| Scope | Gets | Cost |
|---|---|---|
| *(current default)* | Public repos, commits, languages, verified emails | None. Already granted. |
| `read:org` | Organization *membership*, including private membership | Modest. Not needed to list public org repos. |
| `repo` | Full private repo read | Large consent ask, large security surface — we would hold tokens that can read a candidate's employer's source code |

**Scope changes are close to a one-way door, so decide before onboarding real users.** Classic OAuth App tokens are long-lived and cannot be refreshed, and Better Auth's `link-account.ts` carries the comment `` /** `scope` intentionally omitted. Updated only via linkSocial. */ `` — so `account.scope` never refreshes on an ordinary sign-in. Widening scopes later means a per-user re-consent campaign, not a config change.

Whatever is chosen, the UI must state plainly what "no public evidence found" means, or the fairness constraint in the README is violated at the source.

---

## Why GraphQL, not REST

An earlier draft rejected GraphQL and specified REST with ETags. That decision rested on a false premise and is reversed.

**`GET /repos/{owner}/{repo}/commits` does not return `stats` or `files`.** Only the single-commit endpoint `GET /repos/{owner}/{repo}/commits/{ref}` does. GitHub's own documentation renders both endpoints against a shared schema and therefore *shows* `stats` on the list endpoint — a documentation defect, confirmed against live payloads. Under REST, `additions`/`deletions`/`changedFileCount` cost **1 + N requests per repository**, which exhausts the 5,000/hour budget on a single candidate.

GraphQL returns those fields inline in `history`, plus a server-side author filter, plus language byte counts in the same query. Measured cost for 50 repos × 100 commits: **1 point**.

Three things about GraphQL that shape the implementation:

- **Response size, not quota, is the wall.** 50 repos per query reliably returns `502` with an **HTML body**; 10 is flaky; 5 is safe. A naive `response.json()` therefore fails with `SyntaxError`, not with anything an API client recognises. Batch size is adaptive: a transient failure halves the batch rather than retrying the same shape.
- **Errors arrive as HTTP 200 with an `errors` array.** A repository that goes private mid-sync fails only its own alias while the other four succeed. Path-scoped `NOT_FOUND`/`FORBIDDEN` are skipped and logged; everything else fails the query. Getting this wrong means marking a candidate `synced` with their largest repository silently missing.
- **There are no ETags.** GraphQL responses carry no `etag` header, so the free-304 resync path does not exist. It is not needed: at ~1 point per query against 5,000/hour, a full resync is already nearly free.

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

export const githubCommitExclusionReasonEnum = pgEnum(
  "github_commit_exclusion_reason",
  ["bulk_import", "implausible_cadence"],
);
```

`src/lib/enums/github.ts` carries `GithubSyncStatus` and `GithubCommitExclusionReason` with identical string values.

### Tables

Four tables: `github_account`, `github_repository`, `github_repository_language`, `github_commit`. Every id follows the `candidate_profile` precedent (`text` + `$defaultFn(crypto.randomUUID)`), and every table gets `$onUpdate` on `updatedAt`.

Schema choices worth recording, several of which correct an earlier draft:

**`exclusionReason` is a nullable enum, and there is no `isExcluded` boolean.** The two were redundant — excluded is exactly "reason is not null" — and redundancy is drift. Rows are still marked rather than deleted, so when a candidate disputes a verdict we can show exactly what was discounted and why.

**There is no `isAuthoredByCandidate` column.** Commits are filtered server-side by `history(author: { id })`, which matches on author and never committer, so the column would be `true` on every row. The invariant instead lives in a schema comment, in an ingest-time assertion that throws when `author.user.databaseId` does not match, and in `candidateCommitCount` on the repository.

**`githubUserNodeId` and `githubUserDatabaseId` are separate columns.** The GraphQL author filter takes a node ID; Better Auth's `account.accountId` is the numeric id. One column cannot be both.

**`pushedAt` and `commitsSyncedThroughAt` are separate columns.** The first decides *whether* to resync, the second decides *from when*. Conflating them lets a run that failed halfway re-derive `since` from a `pushedAt` it already persisted, and silently skip commits.

**`changedFileCount` is nullable.** `changedFilesIfAvailable` returns null when GitHub times out computing it. Storing null as 0 would make a real zero-file commit indistinguishable from an unknown one and would corrupt the bulk-import rule.

**Commits are indexed on `(githubRepositoryId, authoredAt)`,** not on `authoredAt` alone, because every PR 06 evidence query scopes to a repository set first and a date range second.

**`etag` is gone.** GraphQL has no ETags.

**Languages stay in a child table rather than a `jsonb` column on the repository.** PR 06's technology gatherer asks "sum bytes for language L across this candidate's repos, and list the repos where L is primary" — a filtered aggregate that wants an indexed join, not a lateral `jsonb_each_text` across every repository row. The child table is also where Phase 2's candidate-attributed byte count will go, next to the raw one.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | Four tables, two enums |
| `src/server/db/types.ts` | Four row types |
| `src/lib/enums/github.ts` | **new** — `GithubSyncStatus`, `GithubCommitExclusionReason` |
| `src/lib/enums/auth.ts` | **new** — `AuthProviderId` |
| `src/lib/errors/github.ts` | **new** — typed errors |
| `src/lib/constants/github.ts` | **new** — page sizes, caps, thresholds |
| `src/lib/types/github.ts` | **new** — JSON-safe transport types |
| `src/lib/helpers/github/*.ts` | **new** — pure, unit-tested |
| `src/server/github/graphql-client.ts` | **new** — `githubGraphqlRequest` |
| `src/server/services/github/*.ts` | **new** — one file per operation |
| `workers/workflows/github/ingest-account.ts` | **new** — orchestration only |
| `workers/activities/github/*.ts` | **new** — all I/O |
| `src/server/auth-hooks.ts` | `account.create.after`, `account.update.after` |
| `src/server/auth-config.ts` | **untouched** — see OAuth scope above |
| `src/env.ts`, `.env.example` | **untouched** — no new variables |

Add dependency: `@octokit/graphql` — the scoped module, not the `octokit` meta-package. Its `GraphqlResponseError` surfaces `errors[]` alongside partial `data`, which is the whole partial-failure story above, and it handles non-JSON error bodies.

**No environment variables are needed.** `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` already exist and are only used for OAuth login; ingestion authenticates with the candidate's own token from Better Auth's `account` table. The one operational prerequisite is that the OAuth app's callback URL points at `${BETTER_AUTH_URL}/api/auth/callback/github`.

---

## Workflow structure

Per `.claude/rules/inngest.md`: workflows orchestrate, activities do I/O, and every activity call is wrapped in `step.run(...)`.

```text
workers/workflows/github/ingest-account.ts     id: "github-ingest-account"
  step.run("start-sync")                → executeStartSyncActivity
  step.run("sync-repositories")         → executeSyncRepositoriesActivity
  for each batch of 5 repositories:
    step.run("sync-commits-<repoId>")   → executeSyncRepositoryCommitsActivity
  step.run("apply-exclusions")          → executeApplyExclusionsActivity
  step.run("complete-sync")             → executeMarkSyncStatusActivity
  step.sendEvent("trigger-downstream")  → CHUNKS_EMBED + CLAIMS_VERIFY
  onFailure                             → syncing → failed only
```

**Activities fetch and persist in the same step, returning counts only.** Inngest caps the *sum* of all step outputs in a run at 4 MiB, so returning commit objects from twenty batches is a hard failure rather than mere waste. For the same reason no activity returns the access token — step output is checkpointed into run state and readable from the dashboard, so each activity re-reads the token from the database.

**Batches run sequentially.** The v3 SDK charges two HTTP round trips per parallel step, twenty concurrent GraphQL queries walk toward the 100-concurrent secondary limit, and a rate-limit wait in one parallel branch would not stop the other nineteen burning quota. Sequential is self-throttling.

**Step ids key on repository identity, not loop index.** `sync-commits-3` means "the fourth batch of whatever the list was"; if a dead repository is ever dropped, every subsequent index shifts and memoization desynchronises on replay. The loop is replay-safe only because its iteration count comes from a memoized step output — reading the repository list from the database here instead would break that.

**Rate limits raise `RetryAfterError`, not `step.sleepUntil`.** Steps cannot nest, so the sleep this document originally specified is not expressible. Plain retries are also wrong: exponential backoff over a handful of attempts tops out in minutes while a primary-limit reset can be an hour out. Secondary limits arrive as 403/429 with a `Retry-After` header — a different signal from `rateLimit.remaining`, mapped to the same error.

**`onFailure` may only move `syncing → failed`.** It is a separate Inngest function with its own retries; unguarded, a downstream send that exhausts retries *after* the sync completed would downgrade a good sync to failed. `syncStartedAt` exists so a run that died before its failure handler could reach it is still detectable.

Token retrieval reads the Better Auth `account` table where `providerId = "github"`, resolved from the candidate profile so a run can be replayed from the Inngest dashboard with nothing but a profile id. There is **no refresh logic**: classic OAuth App tokens do not expire, and Better Auth leaves `accessTokenExpiresAt` and `refreshToken` NULL for them. Never treat a NULL expiry as expired.

### Triggering

`src/server/auth-hooks.ts` gains `account.create.after` (first link) and `account.update.after` (every sign-in, since `updateAccountOnSignIn` defaults on). The update hook is the only resync path until a scheduled ingest cron exists.

Both filter on `providerId` via `AuthProviderId.Github`. Without that filter every email/password signup — which writes an account row with `providerId: "credential"` — would enqueue an ingestion that immediately fails as non-retriable. Both must also never throw, for the same reason the signup hook must not: Better Auth commits the row first and does not catch.

Deduplication is two mechanisms for two problems. A day-keyed `inngest.send({ id })` caps resyncs at one per candidate per day; `singleton: { key, mode: "skip" }` caps in-flight runs at one. A day key alone would let sends either side of midnight produce two runs minutes apart, and `concurrency: { limit: 1, key }` would *queue* rather than skip, backing up a run per sign-in.

---

## Anti-gaming rules

This section is why the verification story is defensible rather than decorative. A resume claim checked against unfiltered GitHub data is trivially gameable, and a system that can be gamed by anyone who reads a blog post about it is worse than no system — it launders noise as proof.

Of the six rules originally specified, two are commit-level exclusions, two became structural guarantees, one is a scoring input rather than an exclusion, and one is deferred. The honest accounting:

| Rule | Status | How |
|---|---|---|
| **Commit authored by someone else** | **Structural** | `history(author: { id })` filters server-side on author, never committer, plus an ingest-time assertion that throws on a mismatch. Nothing else can enter the table. |
| **Fork with no authored commits** | **Structural** | The author filter yields zero commit rows; `candidateCommitCount = 0` makes it queryable. Fork repositories are still stored, so the absence is auditable. |
| **Implausible cadence** | **Ships** | `implausible_cadence` — more than 200 commits in one UTC day, counted account-wide. |
| **Squashed history import** | **Ships** | `bulk_import` — additions over 25,000, or changed files over 500. |
| **Per-repo contribution cap** | **Not an exclusion** | A weighting concern, not an authenticity one. `candidateCommitCount` is stored for PR 08 to cap in the scoring layer. |
| **Vendored or generated paths** | **Deferred** | Needs a per-commit file list, which costs one request per commit. Lands in Phase 2 with diffs. |

Thresholds are deliberately loose. A false exclusion discounts real work by a real person; a missed import only fails to help one. A committed `node_modules` inside an otherwise normal-sized commit is **not** caught today, and that gap is recorded rather than papered over.

None of these are perfect and they should not pretend to be. They raise the cost of gaming from *trivial* to *deliberate and sustained*, which is the realistic goal. A determined actor can still fabricate a plausible commit history over months, and this system will not catch that.

Language attribution deserves a specific caution. GitHub's byte counts are computed over the *whole repository at HEAD*, not over the candidate's commits. A candidate who wrote the README of a 500k-line Rust project shows as "Rust". Weighting language evidence by the candidate's own additions is **also deferred to Phase 2** for the same reason as vendored paths, so repo language bytes are weak evidence until then.

### Truncation must stay visible

Only commit history is capped, at 100 repositories and 1,000 commits each; metadata is stored for every repository, so a profile never under-reports how many repositories a candidate has. Every cap logs when it truncates.

This is not tidiness. Capped data is indistinguishable from absent data, and PR 06's rubric reads absence as `Unsupported` — which is correct — but only if the gatherer knows the data was capped. Silent truncation is the exact fairness failure the README warns about.

---

## Key decisions

**Author identity over committer identity.** The single highest-leverage anti-gaming rule, because git's committer field is the easiest to inflate. On any repository using squash merges, GitHub reports `committer` as `web-flow`; attributing by committer would credit that bot for the entire repository.

**Exclusions are marked, not deleted.** Auditability.

**`pushedAt` + a backdated `since`, not ETags.** GraphQL has no conditional requests. `history(since:)` filters on *commit* date, not push date, so merging a branch opened weeks ago pushes commits dated before the last sync. The `since` sent is therefore backdated by a 30-day overlap window; re-reading already-stored commits is cheap because every write is an upsert, and missing them is not. Commits backdated more than 30 days and pushed later are a known residual gap.

**Commits are upserted, never deleted and reinserted.** PR 06 cites commit ids, and PR 10 promotes citation integrity to a model-promotion gate. Delete-and-reinsert would churn every id on every resync and fail that gate for reasons that look like a model problem.

---

## Rejected alternatives

- **REST instead of GraphQL.** Rejected on measurement: the list-commits endpoint returns no stats, so per-commit detail requests would exhaust the hourly budget on one candidate. See above.
- **The `octokit` meta-package.** Rejected in favour of `@octokit/graphql`: the REST client, `restEndpointMethods`, `paginateRest`, and the retry/throttling plugins are all either unused or deliberately delegated to Inngest.
- **A hand-rolled `fetch` client mirroring `voyage.ts`.** Tempting and dependency-free, but `voyage.ts` justifies itself by Voyage having no SDK. It would also have to reimplement `errors[]`-on-200 parsing, content-type guarding for HTML 502s, and `Retry-After` handling — three behaviours that are exactly what the SDK provides.
- **Ingesting the contribution calendar instead of individual commits.** Much cheaper, but it is a rendered aggregate with no repo, language, or message attached — useless for claim verification.
- **Storing diffs now.** See Scope.

---

## Verification

1. `bun run check` passes.
2. `bun run db:generate` emits `candidate_profile`, the four `github_*` tables, and two enum types; `bun run db:migrate` applies cleanly. *(User runs these.)* Note `candidate_profile` appears here because PR 01 changed the schema but no migration was ever generated for it.
3. Sign in with GitHub via the Better Auth social endpoint — there is no UI, so drive `/api/auth/sign-in/social` directly. Confirm a `github_account` row reaches `syncStatus = synced` and that repo, language, and commit counts match what the GitHub UI shows.
4. Sign up with **email/password** and confirm **no** ingestion is enqueued. Without the `providerId` filter every password signup fires a doomed job.
5. Sign in again; confirm a resync is enqueued, and that a second sign-in the same day is **skipped** rather than queued.
6. Fork a large repo without committing; confirm the repository row lands with `candidateCommitCount = 0` and no commit rows.
7. Cherry-pick or squash-merge someone else's commit; confirm it does not appear.
8. Commit a `node_modules` directory; confirm it lands as `bulk_import` **if** it clears the size threshold — and record that a small vendored commit will not be caught until Phase 2.
9. Re-run ingestion immediately; confirm `commitsSyncedThroughAt` suppresses refetching, and that **commit row ids are unchanged**.
10. Revoke the token mid-run; confirm `NonRetriableError`, `syncStatus = failed`, and `lastSyncError` populated. There is **no Sentry event** — error reporting is deliberately unwired (`01-foundations.md`), so the failure is visible only in the Inngest dashboard. That gap should close before real ingestion volume.
11. Make a repository private mid-sync; confirm the batch skips that alias, still persists the rest, and logs the skip rather than marking the sync `synced` with data silently missing.
12. Confirm `CHUNKS_EMBED` and `CLAIMS_VERIFY` appear in the Inngest dev server. Both currently have **zero registered functions**, so all that can be observed is that they were sent.

---

## Open questions

- **Private repo scope.** See above. Product decision, and close to irreversible once real users onboard.
- **Resync cadence.** `account.update.after` resyncs on sign-in, which is a stopgap. The intended answer is a scheduled ingest cron over candidates with stale `lastSyncedAt` — bounded, observable, and decoupled from login latency.
- **When diffs land (Phase 2), which repos?** Probable answer: top N by candidate-authored commit volume, capped, with the candidate able to nominate repos they consider representative.
- **Do we ingest organization repos the candidate contributed to but does not own?** Currently yes, via `ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]`, limited to what public access reveals. Note that organizations with OAuth App access restrictions enabled will silently under-report regardless of scopes — worth surfacing in the UI rather than looking like a bug.
- **Commits backdated past the overlap window** are missed on resync. Widening the window costs re-reads; the exact fix is paging until a page is entirely already-stored shas.
