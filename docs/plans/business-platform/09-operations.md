# 09 — Operations

## Goal

Everything that keeps the business platform honest once real workspaces use it: the reconcile and expiry crons, webhook delivery recovery and retention, rate limits on the new write paths, repository archival, deletion semantics for data about identifiable people, the notification gap stated plainly, and runbooks.

Nothing here is a feature. All of it is what turns the previous eight PRs from working into dependable.

## Depends on

`07-assessment-activity-and-metrics.md`. `08` is independent.

---

## Scheduled functions

Three crons, each an Inngest function with `{ cron }` as its trigger and `singleton: { mode: "skip" }` so an overrunning tick never overlaps the next.

| Function | Cadence | What it does |
|---|---|---|
| `assessments-reconcile-active` | hourly | For every `assessment_repository` whose assessment is `in_progress` or `submitted` in the last 24h: run the commit and PR reconcile activities from `07`. Catches missed deliveries; also refreshes check runs at each open PR's head. |
| `assessments-expire-overdue` | hourly | `in_progress` with `dueAt < now()` → `expired`, through `transition-assessment.ts`, then the freeze workflow. Batched, keyed per assessment so a failure on one does not stop the rest. |
| `recover-pending-deliveries` | every 5 min | Any `webhook_delivery` still `pending` and older than two minutes gets its Inngest event re-sent with the same `id`, for every provider. Closes the gap named in `04`'s verification step 10. |

Reconcile fans out one step per repository, keyed on the repository id — never a loop index — and returns counts only. A workspace with fifty active assessments is fifty cheap GraphQL calls an hour against a 5,000-point budget per installation; the `assert-rate-limit-headroom` pattern from GitHub ingestion applies unchanged.

---

## Retention and deletion

These are decisions about data on identifiable people, and they are recorded here because `docs/ideas/02` said deletion semantics must be decided with the schema, not after.

| Data | Owner in spirit | On candidate account deletion | On workspace deletion | Retention |
|---|---|---|---|---|
| `lead`, `lead_note`, `lead_stage_transition` | The workspace, about the candidate | Cascade (FK from `candidate_profile`) | Cascade | Until either deletion |
| `call`, `call_participant` | The workspace | Cascade | Cascade | Until either deletion |
| `assessment`, `assessment_repository`, activity, human reviews | The workspace | Cascade | Cascade | Until either deletion |
| `assessment_model_review` + scores | The platform, about the candidate's work | Cascade | Cascade | Until either deletion |
| The GitHub repository | The company | Untouched | Untouched | The company's choice |
| `webhook_delivery` | The platform | Not linked | Not linked | **30 days**, purged by a daily cron, all providers |
| `cal_unmatched_booking` (`10`) | The platform | Not linked | Attendee name and email | **30 days**, and the purge is mandatory rather than optional — these rows hold PII for someone who is not a lead and so do not cascade from `candidate_profile`. See `10`'s open questions. |
| `llm_usage` rows for reviews | The platform | Not linked (no subject id, by design) | Not linked | Indefinite; carries no PII |

The cascade from `candidate_profile` means a candidate who deletes their account takes every note a workspace wrote about them. That is the correct default for a platform that holds the data and the one most data-protection regimes expect; a workspace that wants its notes to survive is asking for a copy, and a "your notes on X were removed because X left the platform" line on the lead list is more honest than silently keeping them.

**Archiving a repository.** `archive-assessment-repository.ts` calls `PATCH /repos/{o}/{r}` with `archived: true` and marks the row `archived`. Offered on the business dashboard for `completed`, `expired`, and `cancelled` assessments; never automatic. The repository stays the company's.

**The 30-day delivery purge** is a daily cron. The payload is the replay source, and a bug found after thirty days is replayed from GitHub's own redelivery UI (which keeps deliveries for 30 days too) rather than from the table.

---

## Rate limits

New write paths that a single account could spam, each a `RateLimiterRedis` with the `RateLimiterMemory` insurance the resume upload already uses:

| Path | Key | Bound |
|---|---|---|
| Create workspace | `userId` | Low — a handful per day |
| Invite member | `organizationId` | Modest |
| Issue assessment | `organizationId` | Modest — every issue is a provisioning run and a GitHub invitation email |
| Webhook ingress (Cal.com, `10`) | `organizationId` | Generous — a dropped booking is a lost call, so the limit is a backstop against abuse, not a throttle |
| Webhook ingress | `installationId` | Generous — GitHub's own bursts on a busy repository are the ceiling, and a limit here returns 429 which GitHub treats as a failed delivery and redelivers |
| Model review | `assessmentId` | The per-assessment budget from `08` is the real limit; no Redis limiter |

The search stream's limit already moved to `organizationId:userId` in `01`.

---

## The notification gap

Nothing in this series sends an email or a push. (`10` connects Cal.com, which sends its own booking confirmations. That is Cal.com emailing attendees it already has; the platform still has no email provider, and this gap is unchanged. `11`–`13` connect a member's mailbox read-only and give the platform a per-lead address book, which makes the *reversal* below cheaper to aim but closes none of it: one scope is requested, `gmail.readonly`, and nothing in the series can send.) Every state change a person would want to hear about — an invitation to a workspace, a scheduled call, an assessment invitation, a submission, a completed review — is visible only when they next open the app.

This is stated rather than solved because it is a vendor decision. The reversal, whenever it is taken:

1. Pick a provider; add its key to `src/env.ts`.
2. `src/server/notifications/send-email.ts` behind a `Notification` discriminated union in `src/lib/types/notifications.ts`.
3. One Inngest function, `notifications-deliver`, triggered by `NOTIFICATION_SEND`, so a provider outage is a retry and not a failed action.
4. Call sites: the Better Auth `sendInvitationEmail` hook (`01`), `schedule-call.ts` (`03`), `issue-assessment.ts` and `submit-assessment.ts` (`06`), `complete-assessment.ts` (`07`).

Until then, the candidate dashboard's sidebar shows a count of pending invitations and upcoming calls, which is the in-app version of the same thing.

---

## Runbooks

### Webhook secret rotation

Register the new secret on the App with the old one still configured, update `GITHUB_APP_WEBHOOK_SECRET`, deploy, then remove the old. The signature check accepts one secret; during the window, deliveries signed with the old secret fail and are redelivered by GitHub once the deploy lands. Expect a few `failed` deliveries, not lost ones.

### Cal.com webhook secret rotation (`10`)

Not the same shape, and the difference matters: **Cal.com does not redeliver**, so a failed delivery is a lost booking rather than a delayed one. The secret is also per workspace and in the database, not an environment variable, so rotation is self-serve and there is no deploy. `10` therefore keeps the previous secret alongside the current one for 24 hours and verifies against either — rotation loses nothing, and the reconcile cron in `10` catches anything that still slips.

### App private key rotation

Generate the new key on the App, set `GITHUB_APP_PRIVATE_KEY`, deploy, revoke the old. Installation tokens already minted stay valid for their hour; the per-process memo is cleared by the deploy.

### A delivery stuck `pending`

The recovery cron re-sends. If it stays pending after ten minutes, the Inngest function is failing before its first step; check the run in the dashboard, fix, and the next cron tick re-sends again. Never edit the row's status by hand — the processing function is idempotent and the row is its lock.

### Provisioning failed

`assessment.provisioningError` holds the message; the assessment sits `accepted`. Common causes: installation suspended (the settings page will say so), template repository un-templated, candidate login changed on GitHub. Fix the cause and replay the run from Inngest; every step is idempotent and a half-created repository is found by name.

### An installation is suspended or removed

Every assessment in that workspace stops receiving deliveries and reconcile throws `GithubInstallationInactiveError`, which is non-retriable. The dashboard banner names it. Reconnecting creates a new installation id; existing `assessment_repository` rows reference the old one by `installationId`, so `connect-installation.ts` must re-point active repositories when the new installation's account login matches the old.

### A model review looks wrong

`assessment_model_review.modelId` says which model produced it; `llm_usage` says what it cost and whether it retried. Reviewing the citations is the first check — a wrong review with valid citations is a rubric-wording problem, and a wrong review with weak citations is a model or prompt problem. Bumping the prompt version constant and re-sending the event produces a new row beside the old.

### GitHub rate-limit exhaustion on an installation

Same signal and same handling as candidate ingestion: `RetryAfterError` with GitHub's reset time. An installation has its own 5,000-point budget; one busy workspace cannot starve another.

---

## Golden set for review calibration

`08` ships uncalibrated. Every completed assessment produces `(diff, rubric, human scores, model scores)`, which is the calibration set `10c-model-bakeoff.md` had to construct by hand for adjudication. An `eval:review-calibration` script under `scripts/eval/` reads completed assessments, computes agreement between the model and the human mean per criterion, and reports it the way `10b`'s harness does. It gates nothing until there are enough rows to gate on; the number is recorded on the dashboard's model-review label once it exists ("agrees with reviewers on N of M criteria across K assessments").

---

## Files added / changed

| Path | Change |
|---|---|
| `workers/workflows/assessments/reconcile-active.ts`, `expire-overdue.ts` | **new** crons; registered |
| `workers/workflows/github/recover-pending-deliveries.ts`, `purge-old-deliveries.ts` | **new** crons; registered |
| `workers/activities/assessments/list-active-repositories.ts`, `expire-assessment.ts` | **new** |
| `workers/activities/github-app/list-pending-deliveries.ts`, `purge-deliveries.ts` | **new** |
| `src/server/services/assessments/archive-assessment-repository.ts`, `expire-assessment.ts` | **new** |
| `src/server/services/github-app/connect-installation.ts` | re-point repositories on reconnect |
| `src/app/org/[orgSlug]/actions.ts`, `src/app/org/[orgSlug]/assessments/[assessmentId]/components/archive-repository-button.tsx` | archive |
| `src/app/org/[orgSlug]/components/installation-status-banner.tsx` | **new** |
| `src/app/dashboard/components/dashboard-sidebar.tsx` | pending counts |
| `src/lib/constants/assessments.ts`, `src/lib/constants/github-app.ts` | cron cadences, retention days, limiter bounds |
| `scripts/eval/run-review-calibration.ts` | **new** |
| `package.json` | `eval:review-calibration` |

No new environment variables and no packages. The notification provider, when chosen, adds both.

---

## Key decisions

**Crons over sleeps for expiry.** A `step.sleepUntil(dueAt)` per assessment is elegant and leaves a sleeping run per assessment that a due-date edit has to cancel and recreate. An hourly scan over an indexed `(status, dueAt)` is boring and correct.

**Cascade on candidate deletion.** The platform holds data about a person; when the person leaves, it goes.

**Archive, never delete, repositories.** The company's.

**Recovery keyed on the same Inngest id.** The delivery table is the source of truth and the event id is the dedup key; the cron is a retry, not a new path.

**Name the notification gap.** A doc that implies emails exist is worse than one that says they do not.

---

## Verification

1. `bun run check` passes.
2. Disable the forwarder, push to an assessment repository, wait for the reconcile tick (or trigger it from Inngest); confirm the commits appear.
3. Set an assessment's `dueAt` to the past; confirm the next tick expires it, freezes the repository, and the candidate page shows expired.
4. Insert a `pending` delivery by hand with a stale `receivedAt`; confirm the recovery cron re-sends and it processes.
5. Insert a delivery 31 days old; confirm the purge removes it and a 29-day one survives.
6. Delete a candidate account with leads, calls, and an assessment across two workspaces; confirm every row cascades and both repositories remain on GitHub.
7. Archive a completed assessment's repository; confirm GitHub shows it archived and the row is `archived`.
8. Suspend the installation from GitHub; confirm the banner, that reconcile marks a non-retriable failure, and that reconnecting re-points the repositories.
9. Create workspaces in a loop from one account; confirm the limiter.
10. Run `eval:review-calibration` against a database with three completed, model-reviewed assessments; confirm the agreement table renders and the script exits non-zero on zero rows with a message saying so.

---

## Open questions

- **Should workspaces be able to export their data?** Notes and reviews are theirs in spirit and cascade on candidate deletion. A JSON export per workspace is small and is the honest counterpart to the cascade.
- **How long should the freeze last?** Forever, in this design: read access after submission. Removing the candidate after N days would need a reason.
- **Notification provider.** The gap above. Resend is the obvious candidate for a stack this shape; it is still a decision.
- **Is the golden set consented?** Human scores and diffs used to calibrate a model are a secondary use of the candidate's work. The disclosure in `06` does not mention it, and it should before the calibration script runs on real data.
