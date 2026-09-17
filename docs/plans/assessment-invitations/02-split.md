# 02 — PR split and build state

`02-invitation-record-and-deadlines.md` is one design but roughly 5,000 lines of work, so it ships as three PRs. This file records the split, what has landed, and what each remaining PR owns. The design doc stays the source of truth for behaviour; this file only says who builds which part, and in what order.

| PR | Branch | Scope | State |
|---|---|---|---|
| 02a | `invitation-record` | Invitation record, time rules, guards on Accept and Decline, overdue from one clock resolver | **Open:** PR #81 |
| 02b | — | Submit claim, candidate view resolver, refresh at a deadline, workbench and retry guards | Not started |
| 02c | — | Deadline jobs, `expired` edges, freeze on exit, close events, the ops re-send tool | Not started |

Order matters in one place: 02c's deadline-expiry job holds while a submit claim is live, so it needs 02b's `submitRequestedAt` column.

---

## What 02a landed

- `assessment_invitation` (recipient, resolution, time zone, expiry; no status column), the `assessment_open_brief_candidate_idx` partial unique index, and the `assessment_open_due_at_check` constraint. Migration `0032_panoramic_marvel_apes`.
- Pure time helpers, each unit tested: `roundUpToZonedHour`, `isDeadlinePassed`, `isDeadlineEnforced`, `resolveInvitationDeadlines`, `resolveAcceptedDueAt`, `resolveAssessmentClock`, `isValidTimeZone`. `isAssessmentOverdue` deleted.
- Issue rounds and range-checks both deadlines, guards the pipeline being open, writes the invitation, and translates the index violation to `AssessmentAlreadyOpenError`.
- Accept and Decline are judged at `receivedAt` from `createAuthenticatedAction`; Accept derives `dueAt` as calendar days in the invitation's zone and stamps `acceptedAt` at the request instant.
- Company and candidate surfaces show the expiry and due time in the invitation's zone.

Two scoping decisions taken during 02a that a reader of the design doc will not expect:

- **The unique index is dated** (`invited_at >= 2026-09-15`). Assessments issued before invitations existed can sit open in duplicate, and creating the index validates existing rows, so it could not be created unscoped. A brief that already has a legacy open copy can therefore still be duplicated.
- **Cancel has no clock guard yet**; it moves to 02c. Refusing Cancel past a deadline while nothing can write `expired` would strand those rows and hold the index slot against a re-issue.

`ASSESSMENT_DEADLINE_ENFORCED_FROM` is `2026-09-19`, so the three pre-existing assessments are never enforced and no longer show an Overdue badge.

---

## 02b — Submit claim and candidate view

Roughly 1,400 lines, about 850 of them production code. Design doc sections: "Submit: claim, verify, finalize", "Candidate view", "Time guards", "Workbench", "Refreshing at the deadline".

### Schema
- `assessment.submitRequestedAt` (`timestamp`), plus the `assessment_submit_requested_before_due_check` constraint (`submit_requested_at IS NULL OR due_at IS NULL OR submit_requested_at < due_at`).
- The column lands in this PR because this is the PR that first writes it.

### Pure helpers and types
- `resolve-submit-claim.ts` — the claim decision table, evaluated top to bottom: `AlreadySubmitted`, `NotInProgress`, `DeadlineNotEnforced`, `Claimed` (a pre-deadline request, or a retry inside `ASSESSMENT_SUBMIT_CLAIM_TTL_MS` of an existing claim), else `DeadlinePassed`. A pre-deadline request refreshes the claim with `max`; nothing ever moves it back, and it is never cleared.
- `resolve-candidate-assessment-view.ts` — exhaustive switch on status returning `CandidateAssessmentView`, including `SubmissionPending` when the deadline has passed but a claim is still live.
- `resolve-next-view-change-at.ts` — the next instant the view can change by time alone.
- `AssessmentLifecycleFacts` widens with `acceptedAt` and `submitRequestedAt`; `CandidateAssessmentViewInput` is introduced as the extension point 04 and 05 widen later.
- Timing constants: `ASSESSMENT_SUBMIT_CLAIM_TTL_MS` (15 min), `ASSESSMENT_SUBMIT_PULL_REQUEST_TIMEOUT_MS` (20 s), `ASSESSMENT_CANDIDATE_ACTION_MAX_DURATION_SECONDS` (60), `ASSESSMENT_DEADLINE_GRACE_MS` (2 min), and `tests/unit/assessments/assessment-timing-constants.test.ts` pinning grace > max duration and timeout < max duration.

### Services
- `submitAssessment` splits into claim, verify, finalize. The claim is a short locked transaction with no network call; verify reads the pull request outside any lock with an abort signal and now also returns its GitHub `createdAt`; finalize is a second locked transaction stamping `submittedAt` at the claimed instant. A pull request created at or after an enforced `dueAt` is refused on every retry (`AssessmentPullRequestAfterDeadlineError`).
- `readChosenPullRequest` currently lives inside `submit-assessment.ts` and returns only `{ state, mergedAt }`.
- Deadline guards at execution time on `openWorkbench` (before any sandbox insert) and `retryAssessmentProvisioning`.
- `loadCandidateAssessment` adds `view`, `submitRequestedAt`, `nextViewChangeAt`; `loadWorkbench` adds `dueAt` and `nextViewChangeAt`.

### UI
- `export const maxDuration = 60` on the candidate assessment page segment — a literal, because route segment config must be statically analysable, with a comment tying it to the constant.
- `candidate-assessment-panel.tsx` switches on `view` rather than status; new `assessment-closed.tsx`; `assessment-progress.tsx` branches on `view` and gains the `SubmissionPending` state ("we received your submission at …, finish by …").
- `use-refresh-at-instant.ts` and `refresh-at-instant.tsx` — a client component that calls `router.refresh()` when the next boundary passes, re-arming across the browser's timer cap and re-checking on `visibilitychange`. Mounted on the candidate page, the workbench layout and the company detail page.
- The workbench layout redirects when the clock for its `dueAt` reads `DeadlinePassed`, not only when the status is not `in_progress`.

### Verification
- Unit tests for every helper, including the S1–S10 fairness scenarios from the design doc's Verification section as sequences over `resolveSubmitClaim`.
- The rollback-transaction script pattern from 02a worked well for service behaviour: run every write inside one transaction against the real database, assert, then roll back. It leaves no rows and fires no after-commit events. Note that Accept and Submit send Inngest events after commit, so keep those out of a rolled-back transaction or accept the stray event.

### Out of scope for 02b
Anything that needs a job: the `expired` edges, `isFreezeRequiredOnExit`, close events, `lockAssessmentById`, the Cancel clock guard, and `resolveCompanyAssessmentActions`. All 02c.

---

## 02c — Deadline jobs

Roughly 1,950 lines. Three verifying jobs (invitation expiry, deadline freeze, deadline expiry) sent inside the transaction that commits the deadline, hops for the free plan's 7-day delay cap, the `invited → expired` and `accepted → expired` edges, freeze on every exit from `accepted` including the provisioning race, close events with `cancelOn`, and `ops:send-deadline-jobs` with `--backfill`, `--stuck` and `--assessment`.

**Blocking question to settle first.** Drizzle and raw `pg` read the same `timestamp` column seven hours apart on this machine: Drizzle treats the stored wall-clock value as UTC, the raw driver applies the local zone. 02a is self-consistent because every read and write goes through Drizzle, but 02c compares stored deadlines against `now() at time zone 'utc'` inside SQL (`listStuckAssessmentDeadlines`, and the job handlers' database clock). Confirm which convention Drizzle writes before building the handlers, or jobs will match the wrong rows — or none, since the match is to the millisecond.

---

## Environment notes

- **`bun run db:generate` publishes to `main`.** `scripts/db/migration-sync.ts` copies the migrations folder and `schema.ts` into a throwaway worktree and pushes. A migration that cannot apply reaches `main` before anything validates it; recovering means reverting that commit and regenerating. Check the data a new index or constraint will validate against *before* generating.
- **ESLint scans other worktrees.** `.claude/worktrees/**` is not in `globalIgnores` (only `.worktrees/**`), so a full `bun run lint` covers every worktree plus their `.next/` output. Lint changed files instead.
- **`bun run all` depends on how Bun is installed.** `Bun.spawn(["bun", …])` fails when `bun` on `PATH` is the npm shim rather than a real `bun.exe`; `process.execPath` would make it install-independent.
- **`.env` needs `INTEGRATION_ENCRYPTION_KEY`** or `bun run build` fails while collecting page data for the workbench route.
