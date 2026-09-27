# 07 — Assessment Activity and Metrics

## Goal

Ingest what happens in an assessment repository — commits, pull requests, reviews, and check runs — from webhooks, reconciled against GitHub so a missed delivery is a delay rather than a gap. Compute the code-shape metrics the company asked for (PR count, PR size, and their distributions), render them on the business dashboard under the disclosure the candidate accepted, and let reviewers score the rubric by hand.

`08` adds a model's scores beside the human ones. This PR is complete without it.

## Depends on

`06-assessment-lifecycle.md`.

---

## Ingestion

```text
push ──────────────► reconcile commits   (GraphQL history since watermark, installation token)
pull_request ──────► upsert PR from payload, then reconcile files/commits counts if absent
pull_request_review ► upsert review from payload
check_suite / check_run ► upsert check runs for the head SHA
member ────────────► (06) collaborator accepted
repository ────────► archived / deleted / renamed → repository row status, fullName
```

All of it runs inside `github-process-webhook-delivery` from `04`, which now gains `concurrency: { key: "event.data.repositoryGithubId", limit: 1 }` so two deliveries for one repository are processed in order. Every handler first resolves `repository.id` → `assessment_repository`; no row, `ignored`.

### Commits come from history, not from the push payload

The `push` payload carries at most twenty commits and no per-commit stats. Instead, a push enqueues `executeReconcileAssessmentCommitsActivity`, which runs the existing GraphQL `history` query (`build-repository-commits-query.ts` and `githubGraphqlRequest`, with the installation token in place of the OAuth token) since the repository's watermark, and upserts by `(assessmentRepositoryId, sha)`. Assessment repositories have dozens of commits, not thousands, so a full walk is cheap and the 30-day overlap trick from `02-github-ingestion.md` is unnecessary — the watermark is simply the newest `committedAt` stored, minus one day.

Commits at or before `baselineSha` (template history) are ingested and marked `isBaseline`, never counted. Commits whose author is not the candidate's login are ingested and marked `isCandidateAuthored = false`; a company reviewer who pushes a fix, or a bot, must not inflate the candidate's numbers, and marking rather than dropping keeps the record auditable.

### Pull requests come from the payload, reconciled on demand

`pull_request` payloads carry `additions`, `deletions`, `changed_files`, `commits`, state, `merged_at`, `draft`, and the head SHA. That is everything the metrics need, so the payload is upserted directly. A reconcile (`executeReconcileAssessmentPullRequestsActivity`) walks `GET /repos/{o}/{r}/pulls?state=all` and per-PR reviews; it runs from the `09` cron and from Submit, so the numbers a reviewer looks at were refreshed the moment the candidate finished.

### Checks

`check_run` deliveries upsert by `(assessmentRepositoryId, githubCheckRunId)` with `headSha`, `name`, `status`, `conclusion`, `completedAt`. The PR's CI result is the latest run per check name at the PR's head SHA. Missing checks are missing, not failed: a template with no workflow yields no rows and the dashboard says "no CI configured".

---

## Schema changes

```ts
export const assessmentCommit = pgTable(
  "assessment_commit",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    assessmentRepositoryId: text("assessment_repository_id")
      .notNull()
      .references(() => assessmentRepository.id, { onDelete: "cascade" }),
    sha: text("sha").notNull(),
    message: text("message").notNull(),
    authorLogin: text("author_login"),
    authoredAt: timestamp("authored_at").notNull(),
    committedAt: timestamp("committed_at").notNull(),
    additions: integer("additions").notNull().default(0),
    deletions: integer("deletions").notNull().default(0),
    changedFileCount: integer("changed_file_count"),
    isCandidateAuthored: boolean("is_candidate_authored").notNull(),
    isBaseline: boolean("is_baseline").notNull().default(false),
  },
  (table) => [
    uniqueIndex("assessment_commit_repo_sha_idx").on(table.assessmentRepositoryId, table.sha),
    index("assessment_commit_repo_committed_idx").on(table.assessmentRepositoryId, table.committedAt),
  ],
);

export const assessmentPullRequest = pgTable(
  "assessment_pull_request",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    assessmentRepositoryId: text("assessment_repository_id")
      .notNull()
      .references(() => assessmentRepository.id, { onDelete: "cascade" }),
    githubPullRequestId: text("github_pull_request_id").notNull(),
    number: integer("number").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    state: pullRequestStateEnum("state").notNull(),
    isDraft: boolean("is_draft").notNull().default(false),
    authorLogin: text("author_login").notNull(),
    baseRef: text("base_ref").notNull(),
    headRef: text("head_ref").notNull(),
    headSha: text("head_sha").notNull(),
    additions: integer("additions").notNull().default(0),
    deletions: integer("deletions").notNull().default(0),
    changedFileCount: integer("changed_file_count").notNull().default(0),
    commitCount: integer("commit_count").notNull().default(0),
    openedAt: timestamp("opened_at").notNull(),
    mergedAt: timestamp("merged_at"),
    closedAt: timestamp("closed_at"),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("assessment_pull_request_repo_number_idx").on(table.assessmentRepositoryId, table.number),
  ],
);
```

`assessment_pull_request_review` (`pullRequestId`, `githubReviewId` unique, `reviewerLogin`, `state`, `body`, `submittedAt`) and `assessment_check_run` (`assessmentRepositoryId`, `githubCheckRunId` unique, `headSha`, `name`, `status`, `conclusion`, `completedAt`, `htmlUrl`).

`assessment_human_review` is the reviewer's rubric: `assessmentId`, `reviewerUserId`, `criterionId` (→ `assessment_rubric_criterion`, restrict), `score` (1–5), `comment`, `updatedAt`, unique on `(assessmentId, reviewerUserId, criterionId)`. Several reviewers may score; the dashboard shows each and the mean.

Enums, both copies: `pull_request_state` (`open`, `closed`, `merged`), `pull_request_review_state` (`approved`, `changes_requested`, `commented`, `dismissed`), `check_run_status` (`queued`, `in_progress`, `completed`), `check_run_conclusion` (`success`, `failure`, `neutral`, `cancelled`, `timed_out`, `action_required`, `skipped`, `stale`).

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`.

---

## Metrics

`src/lib/helpers/assessments/compute-assessment-metrics.ts` — a pure function over the candidate-authored, non-baseline commits and the PRs. Unit-tested against fixtures, because it is the number the company reads and the thing most likely to be argued about.

| Metric | Definition |
|---|---|
| `pullRequestCount`, `mergedPullRequestCount` | Non-draft PRs; merged subset |
| `meanPullRequestSize`, `medianPullRequestSize` | `additions + deletions` per PR |
| `pullRequestSizeBuckets` | counts in `< 100`, `100–400`, `400–1000`, `> 1000` lines |
| `meanFilesPerPullRequest`, `meanCommitsPerPullRequest` | as named |
| `commitCount`, `totalAdditions`, `totalDeletions` | candidate-authored, non-baseline |
| `meanCommitSize`, `largestCommitSize` | per-commit `additions + deletions` |
| `reviewCount`, `changesRequestedCount` | from reviews |
| `ciPassRate` | PRs whose latest run for every check name at head is `success`, over PRs with any run; `null` with no runs |
| `daysFromAcceptToFirstPullRequest`, `daysFromAcceptToSubmit` | whole days from `acceptedAt`; milestone-derived, so permitted |

Nothing time-shaped below the milestone and PR-date level is computed, and nothing on the dashboard can be reconstructed into a working pattern. `commitCount` over a fortnight is not a calendar.

The metrics are computed on read, not stored. An assessment has tens of rows and the computation is microseconds; a stored aggregate is a second thing to keep right.

### Visibility is enforced at the loader, not the component

`load-assessment-dashboard.ts` returns `AssessmentDashboard`, whose shape is *the permitted set* for the assessment's `disclosureVersion`. Commit rows are never in the return type — only their aggregate. A component cannot leak what it was never handed. If a later disclosure version permits more, the loader grows a branch on the version and the return type grows a discriminant; it does not become a flag on a wide type.

---

## UI

Business — `src/app/org/[orgSlug]/assessments/[assessmentId]/`:

```text
components/
├── assessment-milestones.tsx         invited → accepted → started → submitted → completed, with dates
├── assessment-metric-tiles.tsx       PRs, merged, median PR size, commits, CI pass rate, days to first PR
├── assessment-size-distribution.tsx  the four buckets as a horizontal bar, semantic tokens only
├── pull-request-table.tsx            number, title, size, files, commits, CI, reviews, opened, merged; links out
├── pull-request-checks.tsx           per-check latest result at head
├── human-review-form.tsx             one row per criterion at the pinned brief version; score + comment
├── human-review-summary.tsx          each reviewer's scores and the weighted mean
└── assessment-brief-panel.tsx        the brief at its pinned version, for the reviewer's reference
```

**Metrics are tiles, not charts.** Four buckets and a handful of counts do not need a charting library, and a bar per bucket is a `div` with a width. If a chart is ever wanted, the `dataviz` guidance applies and a package decision is needed.

**The PR table links to GitHub.** The company already has access to the repository; the platform shows the shape and points at the substance.

Completing a review (`complete-assessment.ts`) requires at least one full set of human scores, transitions `submitted → completed`, and offers an optional lead stage move in the same step, so the decision and the move are one act.

Candidate — `src/app/dashboard/assessments/[assessmentId]/components/assessment-progress.tsx` grows a "What Acme can see right now" panel that renders the same tiles from the same loader, so the disclosure is demonstrably the same data. Human scores are not shown to the candidate in this PR; `08` decides both kinds together.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | five tables, four enums |
| `src/server/db/types.ts` | five row types |
| `src/lib/enums/assessments.ts` | PR, review, check enums |
| `src/lib/types/assessments.ts` | `AssessmentMetrics`, `AssessmentDashboard`, PR view models |
| `src/lib/constants/assessments.ts` | size buckets, score range |
| `src/lib/helpers/assessments/compute-assessment-metrics.ts`, `to-assessment-commit.ts`, `to-assessment-pull-request.ts`, `resolve-latest-check-runs.ts` | **new** — pure, tested |
| `src/lib/schemas.ts` | webhook payload subsets for `push`, `pull_request`, `pull_request_review`, `check_run`; human review schema |
| `src/server/services/assessment-activity/*.ts` | **new** — `upsert-commits`, `upsert-pull-request`, `upsert-review`, `upsert-check-run`, `load-assessment-dashboard`, `list-pull-requests` |
| `src/server/services/assessments/complete-assessment.ts`, `save-human-review.ts` | **new** |
| `workers/activities/assessment-activity/*.ts` | **new** — reconcile commits, reconcile PRs, per-event upserts |
| `workers/workflows/github/process-webhook-delivery.ts` | repository events; per-repository concurrency |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/components/*` | **new** |
| `src/app/dashboard/assessments/[assessmentId]/components/assessment-progress.tsx` | the mirror panel |
| `src/app/org/[orgSlug]/actions.ts` | human review, complete |
| `tests/unit/assessments/` | metrics, mappers, check resolution |

---

## Key decisions

**Reconcile from history on push.** One path for live and catch-up, reusing the existing query builder and client, with real per-commit stats.

**Mark, never drop.** Baseline and non-candidate commits are in the table with a flag, as excluded commits are in `github_commit`.

**Metrics computed on read from a loader whose return type is the disclosure.** The visibility constraint is a type, not a convention.

**Tiles over charts.** No dependency, and the data is small.

**Human review is per reviewer per criterion.** Two reviewers disagreeing is information; a single overwritten score is not.

---

## Rejected alternatives

- **Parsing commits off the push payload.** Twenty-commit cap, no stats, and it would still need reconcile for missed deliveries.
- **A stored `assessment_metrics` row.** Denormalized cache of a microsecond computation.
- **An activity calendar or "days active" count.** Exactly what constraint 1 forbids; recorded so the next person does not add it as a harmless tile.
- **Running the tests ourselves.** The template's CI does; the platform reads check runs.

---

## Verification

1. `bun run check` passes; `db:generate` emits five tables and four enums.
2. Push three commits to an assessment repository; confirm three rows with stats, `isCandidateAuthored = true`, and that template commits are `isBaseline = true` and excluded from `commitCount`.
3. Have a workspace member push a commit; confirm it lands with `isCandidateAuthored = false` and does not move any tile.
4. Open a PR; confirm the row from the payload with size, files, and commits. Push to the branch; confirm the head SHA and sizes update. Merge; confirm `merged` and `mergedAt`.
5. With a template carrying a workflow, confirm check runs arrive and `ciPassRate` reads correctly across a passing and a failing PR. With no workflow, confirm "no CI configured" and a `null` rate.
6. Disable the webhook forwarder, push and open a PR, re-enable, then run the reconcile activity by hand; confirm the rows appear and no duplicates.
7. Inspect the network payload of the business dashboard; confirm no commit row and no timestamp finer than a PR's opened or merged date is present.
8. Score the rubric as two reviewers; confirm both sets persist, the mean is weighted by criterion weight at the pinned brief version, and that editing the brief afterwards does not change what the review page shows.
9. Complete the assessment with a stage move; confirm the transition and the lead's new stage in one transaction.
10. Sign in as the candidate; confirm the mirror panel shows the same tile values and nothing about reviewers or scores.

---

## Open questions

- **PR opened and merged dates.** The disclosure permits them, and they are milestones in spirit — a PR is a deliberate act. But three PRs opened on three consecutive Sundays is a pattern. Dropping to "days since acceptance" (the same granularity as the milestone metrics) is a one-line change in the loader and a new disclosure version. This is the most likely revision in the series.
- **Do reviewers need a diff view in-app?** The table links to GitHub. An in-app diff is a package and a lot of UI for a thing GitHub does better; `08`'s citations link to GitHub hunks for the same reason.
- **Should a company see who pushed non-candidate commits?** `authorLogin` is stored; the loader does not return it. Probably harmless to show; deferred until someone asks.
