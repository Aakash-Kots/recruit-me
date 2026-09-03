# 03 — Merged pull requests

## Goal

Record pull requests the candidate authored that **someone else merged into a repository the candidate does not own**. A maintainer accepting a change is peer review that already happened, and this connection reaches repositories outside the affiliation set the current sync sees — the candidate need not be a collaborator on a repository to have had work merged into it.

## Depends on

Nothing. This is a self-contained ingestion PR. `04-verification-integration.md` renders and cites the rows.

---

## Scope

- **In:** merged pull requests from `viewer.pullRequests`, with enough about each pull request and its repository to weigh it, persisted per account; self-merge and own-repository detection at ingest time.
- **Out:** open or closed-unmerged pull requests; pull request bodies and review comments; anything in the evidence bundle (`04`); embedding pull requests as `profile_chunk` rows (an open question).

---

## Source

`viewer.pullRequests(states: MERGED, first: 100, orderBy: { field: CREATED_AT, direction: DESC })` with:

```text
id
number
title
createdAt
mergedAt
additions
deletions
changedFiles
authorAssociation
mergedBy { login }
reviews { totalCount }
repository {
  databaseId
  nameWithOwner
  owner { login }
  isPrivate
  isFork
  stargazerCount
  primaryLanguage { name }
}
```

About one point per page. Pages are read newest-first until `GITHUB_PULL_REQUEST_LIMIT = 500` or the end of the connection; `github_account.pullRequestListTruncated` is persisted when the cap stops the walk. Newest-first means a truncated history loses the oldest pull requests, which is the right end to lose for verifying recent claims and the one a reader will assume.

Private repositories appear in the connection when the token can see them (the candidate's own private repositories, and organization repositories that grant the OAuth app access). Their rows are **stored and counted but never rendered or cited** — the same lock `resolveCitedEvidence` already applies to private repositories.

---

## Schema changes

### Tables

```ts
export const githubPullRequest = pgTable(
  "github_pull_request",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    githubAccountId: text("github_account_id")
      .notNull()
      .references(() => githubAccount.id, { onDelete: "cascade" }),
    githubPullRequestId: text("github_pull_request_id").notNull(),   // node id
    number: integer("number").notNull(),
    title: text("title").notNull(),                                  // capped at GITHUB_COMMIT_MESSAGE_LIMIT
    repositoryGithubRepoId: integer("repository_github_repo_id").notNull(),
    repositoryOwnerLogin: text("repository_owner_login").notNull(),
    repositoryName: text("repository_name").notNull(),
    isRepositoryPrivate: boolean("is_repository_private").notNull(),
    isRepositoryFork: boolean("is_repository_fork").notNull(),
    repositoryStargazerCount: integer("repository_stargazer_count").notNull(),
    repositoryPrimaryLanguage: text("repository_primary_language"),
    prCreatedAt: timestamp("pr_created_at", { withTimezone: true }).notNull(),
    mergedAt: timestamp("merged_at", { withTimezone: true }).notNull(),
    additions: integer("additions").notNull(),
    deletions: integer("deletions").notNull(),
    changedFileCount: integer("changed_file_count"),
    reviewCount: integer("review_count").notNull(),
    mergedByLogin: text("merged_by_login"),
    isSelfMerged: boolean("is_self_merged").notNull(),
    isOwnRepository: boolean("is_own_repository").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("github_pull_request_account_pr_idx").on(table.githubAccountId, table.githubPullRequestId),
    index("github_pull_request_account_merged_idx").on(table.githubAccountId, table.mergedAt),
  ],
);
```

> **Repository fields are denormalized on the row, not foreign-keyed to `github_repository`.**

The point of this signal is repositories the candidate does not own and may never have been a collaborator on, which `github_repository` will not contain. Where the repository *is* ingested, the gatherer joins on `repositoryGithubRepoId` at read time to reach the language table and commit history. Where it is not, the denormalized fields are all the bundle needs.

`isSelfMerged` is `mergedByLogin === githubAccount.login`; `isOwnRepository` is `repositoryOwnerLogin === githubAccount.login`. Both are computed once in the pure mapper so the gatherer never repeats the comparison.

### Columns on `github_account`

| Column | Type | Meaning |
|---|---|---|
| `pullRequestListTruncated` | `boolean`, default `false` | The walk stopped at `GITHUB_PULL_REQUEST_LIMIT` with pages remaining. |

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | Add `github_pull_request`; add `pullRequestListTruncated` on `github_account`. |
| `src/lib/constants/github.ts` | Add `GITHUB_PULL_REQUEST_LIMIT = 500`, `GITHUB_PULL_REQUEST_PAGE_SIZE = 100`. |
| `src/lib/types/github.ts` | Add `GithubPullRequestNode`, `IngestedPullRequest`. |
| `src/lib/helpers/github/to-ingested-pull-request.ts` | **new** — pure: node + account login → `IngestedPullRequest`, computing `isSelfMerged`, `isOwnRepository`, truncating `title`. |
| `src/server/services/github/upsert-github-pull-requests.ts` | **new** — batch upsert on `(githubAccountId, githubPullRequestId)`; sets the truncation flag. |
| `workers/activities/github/sync-pull-requests.ts` | **new** — pages sequentially with `assertRateLimitHeadroom`, persists each page, returns `{ pullRequestCount, privateCount, isTruncated }`. |
| `workers/workflows/github/ingest-account.ts` | Add step `sync-pull-requests` after `sync-repositories`. |
| `tests/unit/github/to-ingested-pull-request.test.ts` | **new** — self-merge detection (case-insensitive login), own-repository detection, null `mergedBy` (deleted user), title truncation, null primary language. |

---

## Workflow structure

```text
github-ingest-account
  start-sync
  sync-repositories
  sync-organizations                (02, if landed)
  sync-contribution-months          (01, if landed)
  sync-pull-requests                ← new; up to five pages inside one activity
  sync-commits-<githubRepoId> …
  apply-exclusions
  complete-sync
  trigger-downstream
```

The activity persists page by page so a rate-limit stop mid-walk keeps the pages already read; on retry, the upsert makes re-reading them idempotent.

---

## Anti-gaming rules

The weak cases are known and are stored rather than dropped, because the gatherer needs to report them:

| Pattern | Why it is weak | How it is surfaced |
|---|---|---|
| Self-merged (`isSelfMerged`) | Nobody else reviewed or accepted the work. | `selfMergedCount` as an undercutting fact; rendered on the row. |
| Own repository (`isOwnRepository`) | Merging into your own project is indistinguishable from pushing to it. | `ownRepositoryCount`; excluded from "external" counts. |
| External but zero stars and forked-from-nothing | A second account of the candidate's, or a friend's empty repo. | `zeroStarExternalCount`; `repositoryStargazerCount` rendered on the row. |
| Fork of a substantial project | Merging into your own fork of Kubernetes is not merging into Kubernetes. | `isRepositoryFork` rendered; `isOwnRepository` usually true as well. |

What is left after those — a pull request merged by a different login into a non-fork repository owned by someone else with real history — costs a real maintainer's cooperation to fake. That is the cost the signal is buying.

---

## Key decisions

- **`viewer.pullRequests`, not search.** The REST search endpoint (`is:pr author:… is:merged`) has its own 30-requests-a-minute bucket, returns less per item, and has no advantage over the connection the token already exposes.
- **Merged only.** An open pull request proves the candidate opened it; a closed one proves someone declined it. Neither corroborates a claim, and both would double the row count.
- **Titles, not bodies.** Bodies are prose the platform cannot cite meaningfully, sometimes contain secrets or internal ticket links, and are a poor fit for `evidenceSnapshot`. The title joins the `domain` term scan in `04`; that is all it is for.
- **Denormalized repository fields.** See the callout above. A foreign key would either exclude the rows that matter most or force ingesting every touched repository, which is what `GITHUB_COMMIT_SYNCED_REPOSITORY_LIMIT` exists to avoid.
- **Language attributed at the repository's HEAD.** Same caveat as commits: `repositoryPrimaryLanguage` describes the repository now, not the pull request's diff. The rubric already carries this rule.

---

## Rejected alternatives

- **Fetching each pull request's `files` connection** to attribute language per pull request. One request per pull request, up to 500 per candidate; not worth it when repository language plus the HEAD caveat is what commits already get.
- **Storing review bodies and reviewer logins.** Reviewers are third parties who did not consent to appearing in a candidate's evidence bundle. `reviewCount` carries the weight without the names.
- **Skipping private pull requests entirely.** They must be *counted* so coverage can say "12 of 40 merged pull requests were into private repositories and are not shown". Skipping them makes the cap invisible.

---

## Verification

1. Unit tests for `toIngestedPullRequest` cover: `mergedBy.login` equal to the account login in a different case → `isSelfMerged: true`; `mergedBy: null` → `isSelfMerged: false`, `mergedByLogin: null`; owner login equal to the account login → `isOwnRepository: true`; title longer than `GITHUB_COMMIT_MESSAGE_LIMIT` is truncated; `primaryLanguage: null` maps to `null`.
2. After an ingest of an account with fewer than 500 merged pull requests, row count equals the connection's `totalCount` and `pullRequestListTruncated` is `false`.
3. After an ingest of an account with more than 500, row count is 500, the oldest `mergedAt` is later than the account's oldest merged pull request, and the flag is `true`.
4. `select count(*) … where is_repository_private` matches the `privateCount` the activity returned.
5. A second ingest changes no rows (idempotent upsert) and reads the same number of pages.
6. `bun run check` passes.

---

## Open questions

- **Should merged pull requests become `profile_chunk` rows (Seam 1)?** A query like "has contributed to Kubernetes" retrieves on nothing today. A chunk per external, non-self-merged pull request — "Merged PR into kubernetes/kubernetes: <title>" — would make it retrievable and rerankable. Probably yes, as its own PR after `04`, because it needs a chunk type and an embedding backfill.
- **Should the walk stop at a date instead of a count?** Five hundred newest-first covers most careers; a prolific contributor with 2,000 merged pull requests over fifteen years would lose the oldest. A lookback bound (mirroring `01`) may be friendlier than a count. Either way the flag must be set.
- **Do organization OAuth App restrictions hide pull requests into that org's repositories?** Likely yes, in which case the same under-reporting caveat `02-github-ingestion.md` raises applies here and is neutral by the fairness invariant.
