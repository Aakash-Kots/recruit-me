# T2 — Ready state and candidate Start

**PR title:** `feat(assessments): ready state and candidate Start`

Part of the MVP split in [07](../07-mvp-pr-split.md). Implements [02 — Clock and enforcement](../02-clock-and-enforcement.md) §1 (a `ready` status), §2 (Start) and §4 (GitHub access under a timer).

## Context

After T1, a timed brief can be authored but not issued. This PR makes a timed assessment live up to the moment the clock starts:
- provisioning invites the candidate **read-only** and ends at a new `ready` status, not `in_progress`;
- the candidate accepts the GitHub invite, reads the starter code, and presses **Start**;
- Start upgrades them to write access and then moves `ready → in_progress`, stamping `startedAt` and `dueAt = startedAt + time_limit_minutes`.

It also:
- removes the "not available yet" half of T1's issue guard, so timed assessments can be issued. `assertTimedBriefIssuable` stays, still refusing a timed brief with a due date;
- teaches every status site about `ready`.

Take-homes are untouched and still go `accepted → in_progress`.

What it does **not** ship:
- **Deadline jobs, auto-collect, the `expired` edges, the late-work flag and the submit deadline guard.** These belong to T3. **Between T2 and T3 a timed deadline is shown but not enforced**, which is the same as take-homes today. Merge T3 before any real company issues a timed brief.
- **Countdown, warnings and time-up screens.** These belong to T4.

## Depends on

- **T1:**
  - `AssessmentFormat`;
  - the pinned `format`, `time_limit_minutes`, `start_window_hours` and `start_by` columns;
  - `resolveStartBy`;
  - the rewritten `assessment_open_due_at_check`;
  - `assertTimedBriefIssuable`, whose final throw and `AssessmentTimedFormatUnavailableError` this PR deletes.
- **Migrations are one branch at a time.** Rebase onto `main` after T1's migration is published, before the user generates T2's.

## Reconciliation with what shipped (read before coding)

Verified against `main` at `b0b6d4b` (T1 merged).

**No CHECK change in T2.**
- 07's first draft said T2 "relaxes `assessment_open_due_at_check` for `ready`". T1's rewrite already admits `ready` with a null `due_at`, because it names only `in_progress` and `accepted`.
- This is deliberate. drizzle-orm's Postgres migrator runs all pending migrations in **one transaction**, and Postgres rejects any use of an enum value added by `ALTER TYPE ... ADD VALUE` in the same transaction.
- So nothing in T2's migration may name `'ready'`. The same holds for any migration the user applies in the same `db:migrate` run as T2's.

**The open-brief unique index must change. 07 omits this.**
- `assessment_open_brief_candidate_idx` is partial on `status in ('invited', 'accepted', 'in_progress', 'submitted') and invited_at >= timestamp '2026-09-15 00:00:00'`.
- A `ready` row would fall outside it, freeing the slot for a duplicate issue of the same brief to the same candidate.
- Rewrite the predicate without naming `ready`:

```sql
status not in ('completed', 'declined', 'expired', 'cancelled')
  and invited_at >= timestamp '2026-09-15 00:00:00'
```

This is the same set of rows today, and it covers `ready` and any future live status. The copilot's own open-assessment check in `build-action-tools.ts` already uses `notInArray(assessment.status, [...ASSESSMENT_TERMINAL_STATUSES])`, so it matches.

**The open list already counts `ready`, but live counts do not.**
- 07's first draft said "`assessment-list.tsx` counts `ready` as live". It splits on `ASSESSMENT_TERMINAL_STATUSES`, so `ready` lands in the open list with no change.
- What *does* need `Ready` is `ASSESSMENT_LIVE_STATUSES` in `src/lib/constants/assessments.ts`. The overview stats, `assessment-detail-body.tsx` and `assessment-review-section.tsx` read it.

**The action and the service would collide on one name.** 07's first draft named both the candidate action and the service `startAssessment`.
- `src/app/dashboard/actions.ts` imports services by name, and its actions carry distinct names (`acceptAssessmentInvitation`, `submitAssessmentWork`).
- The service keeps 07's `startAssessment` in `start-assessment.ts`.
- The action takes 02's name, `startTimedAssessment`.
- The schema keeps 07's `startAssessmentSchema`.

**The GitHub gate needs a way back from a missed webhook.**
- Start is gated on `assessment_repository.status = collaborator_accepted`. Only `executeApplyMemberWebhookActivity` sets that, and it silently ignores a `member added` delivery for a repository with no row yet (`markAssessmentRepositoryStatus` returns null).
- The provisioning workflow invites the candidate in `invite-candidate` and writes the row one step later in `record-repository`. A lost or early webhook, or a dev stack without its tunnel, would therefore leave Start disabled forever.
- T2 adds a candidate-triggered re-check against GitHub (below).

**Transitions are guarded updates, not locks.** `transitionAssessment` updates `WHERE id = ? AND status = expectedFrom`, re-reads on zero rows, and throws `AssessmentInvalidTransitionError`. Start relies on this, like `submitAssessment` does. It holds no row lock across the GitHub call.

**A second freeze can't be the rollback.**
- `freeze-repository.ts` runs with `singleton: { key: "event.data.assessmentId", mode: "skip" }`.
- For an instrumented environment, the cancel's freeze sleeps `WORKBENCH_TELEMETRY_LATE_GRACE_MS` (15 min) in `await-late-telemetry`. A second freeze sent during that sleep is skipped, so the candidate would keep push.
- Start's rollback is a new, singleton-free downgrade function instead (step 6).

**T1's guard helper stays.**
- `assertTimedBriefIssuable` (`src/lib/helpers/assessments/assert-timed-brief-issuable.ts`) also throws `AssessmentTimedDueAtNotAllowedError` for a timed brief with a due date. That rule outlives T2.
- T2 deletes only its final `throw new AssessmentTimedFormatUnavailableError()`, the error class, and the "Until Start exists" line of its comment.
- Both call sites, `issue-assessment.ts` and copilot `build-action-tools.ts`, stay unchanged.

**`repos.checkCollaborator` has no precedent in the code.**
- Octokit throws on its 404 rather than returning a status.
- Catch `Reflect.get(error, "status") === 404` before `toGithubRestError`, as `workers/activities/assessments/write-harness-settings.ts` does.

**`resolveAssessmentClock` is checked too.** It is an exhaustive switch with no `default`, so `tsc` flags the missing `Ready` case as well as the `Record<AssessmentStatus, …>` maps.

**A closed `ready` window reads "Ready to start" plus the amber "Overdue" pill.** `AssessmentStatusLabel` shows the pill from `isOverdue`, which the `Ready` clock case sets once `start_by` passes. This is intended.

## Schema changes

| Change | Where |
|---|---|
| `ready` added to `assessmentStatusEnum`, between `accepted` and `in_progress` | `src/server/db/schema.ts` |
| `Ready = "ready"` added to `AssessmentStatus`, in the same position | `src/lib/enums/assessments.ts` |
| `assessment_open_brief_candidate_idx` predicate rewritten as above | `src/server/db/schema.ts` |

**Migration owed.**
- The user runs `bun run db:generate`, then `bun run db:migrate`. Agents never run db commands or hand-write migrations.
- The generated SQL should be one `ALTER TYPE "assessment_status" ADD VALUE 'ready' BEFORE 'in_progress'`, plus a drop and re-create of the index.
- If it names `'ready'` anywhere else, stop and fix `schema.ts`.

## Transitions and clock

`ALLOWED_TRANSITIONS` in `src/lib/helpers/assessments/resolve-assessment-transition.ts` (a helper, not a service):
- `Accepted` → `[InProgress, Ready, Cancelled]`;
- the new key `Ready` → `[InProgress, Cancelled]`.

The `expired` edges arrive in T3.

`MILESTONE_BY_STATUS` in `transition-assessment.ts` is a `Partial`, so `Ready` gets no milestone column. The time a row became ready is not needed, since `start_by` was fixed at accept.

`resolveAssessmentClock` gains a `Ready` case:
- `AssessmentLifecycleFacts` in `src/lib/types/assessments.ts` gains `startBy: Date | null`.
- `Ready` returns `DeadlinePassed` when `startBy` is set and `isDeadlinePassed({ deadline: startBy, now })`. Otherwise it returns `OnTime`.
- It uses `isDeadlinePassed` alone, with no `isDeadlineEnforced`, because `start_by` is a new column.
- This reuses the existing state, rather than adding a new clock state, so every `isOverdue` consumer flags a missed start with no new branch.
- Callers that build the facts pass `startBy: row.startBy`:
  - `readAssessmentClock` and `readAssessmentSummaries` in `services/assessments/helpers.ts`;
  - `list-candidate-assessments.ts`, which selects explicit columns, so `startBy` must also be added to its `.select`;
  - `accept-assessment.ts`, which passes `null`.

## Provisioning a timed assessment

`AssessmentProvisioningContext` gains:
- `format: AssessmentFormat`;
- `startBy: string | null`, an ISO string, because the context crosses a step boundary;
- `timeLimitMinutes: number | null`.

`loadAssessmentProvisioningContext` fills them from the `assessment` row. Its `status !== Accepted` guard is unchanged.

| Step in `provision-repository.ts` | Take-home | Timed |
|---|---|---|
| `invite-candidate` | `ASSESSMENT_COLLABORATOR_WORKING_PERMISSION` (`push`) | new `ASSESSMENT_COLLABORATOR_PRE_START_PERMISSION` (`pull`) |
| `write-harness-settings` (own-harness) | token expiry `dueAt + HARNESS_REPO_TOKEN_GRACE_MS` | `startBy + timeLimitMinutes + HARNESS_REPO_TOKEN_GRACE_MS`, replacing today's 30-day `HARNESS_PUSH_TOKEN_TTL_MS` fallback, which every timed row would otherwise hit |
| last step | `mark-in-progress` | new `mark-ready`, running `executeMarkAssessmentReadyActivity`: `accepted → ready`, in the style of `mark-assessment-in-progress.ts` |

- **The branch is deterministic across replays.** It reads `context.format` from the memoised `load-context` output.
- **A replay after Start cannot downgrade the candidate.** `load-context` refuses any status other than `accepted`, and the `invite-candidate` step always runs before `mark-ready`.
- **The ingest gate needs no code change.** `isTelemetryIngestOpen` opens only for `InProgress` or within `WORKBENCH_TELEMETRY_LATE_GRACE_MS` of `submittedAt` / `closedAt`, and both are null for a `ready` row. A test pins this.

## Start

**Service:** `src/server/services/assessments/start-assessment.ts`.

```ts
startAssessment({ userId, assessmentId, requestedAt, database = db }): Promise<StartedAssessment>
```

`StartedAssessment` is `{ startedAt: Date; dueAt: Date }` and lives in `src/lib/types/assessments.ts`.

Exact order:
1. **Read, don't lock.**
   - `findAssessmentForCandidate` → `AssessmentNotFoundError`.
   - `findAssessmentGithubContext` → `AssessmentProvisioningError("The assessment repository is not ready yet")` when it is null. This throws before eligibility, so Start never sees a null repository status. That case only matters in `loadCandidateAssessment`.
2. **Judge eligibility at `requestedAt`**, the action's `receivedAt`, as accept does: `resolveStartEligibility({ status, startBy, repositoryStatus, now: requestedAt })`.
   - Starting has **no grace**: `requestedAt >= startBy` is closed.
   - T3's `ASSESSMENT_DEADLINE_GRACE_MS` only delays the expire job, so that a Start already in flight can land.

   | Result | Thrown |
   |---|---|
   | `NotReady`, with status `in_progress` | nothing: return the row's `startedAt` / `dueAt` (idempotent success, no GitHub calls) |
   | `NotReady`, any other status | `AssessmentInvalidTransitionError()` |
   | `StartWindowClosed` | `AssessmentStartWindowClosedError` |
   | `AwaitingGithubInvite` | `AssessmentCollaboratorPendingError` |

3. **Confirm on GitHub.** Call `repos.checkCollaborator` for `candidateGithubLogin`.
   - A 404 throws `AssessmentCollaboratorPendingError`. The candidate left, or the row is stale.
   - Octokit throws on the 404. Catch `Reflect.get(error, "status") === 404` before `toGithubRestError`; every other error goes through it.
   - This must run before the PUT. On a non-collaborator, `addCollaborator` would create a fresh **push** invitation, which is a way to push without starting the clock.
4. **Upgrade.** Call `repos.addCollaborator({ permission: ASSESSMENT_COLLABORATOR_WORKING_PERMISSION })`, outside any transaction.
   - For an existing collaborator this changes the permission at once.
   - Any failure goes through `toGithubRestError` and is thrown. No row has changed, so the clock has not started and the candidate can retry.
5. **Stamp.**
   - Take `startedAt = new Date()`, taken *after* the upgrade, so the GitHub round-trip never eats the candidate's time.
   - Set `dueAt = startedAt + timeLimitMinutes × 60 000`.
   - Call `transitionAssessment({ to: InProgress, expectedFrom: Ready, dueAt, milestoneAt: startedAt })`.
   - The guarded update makes a double press safe.
6. **If the transition throws `AssessmentInvalidTransitionError`,** re-read the row with `findAssessmentForCandidate`. Never map the failure blindly.

   | Row is now | Start does |
   |---|---|
   | `in_progress` | A concurrent press won. Return that row's `startedAt` / `dueAt` (idempotent success). No rollback |
   | `expired` | T3's expire-unstarted job won. Send the rollback downgrade, then throw `AssessmentStartWindowClosedError` |
   | `cancelled` | A cancel won. Send the rollback downgrade, then rethrow `AssessmentInvalidTransitionError` |

   About the rollback downgrade:
   - It is a new event, `INNGEST_EVENT_ASSESSMENT_COLLABORATOR_DOWNGRADE = "assessment/collaborator.downgrade"`, with data `{ assessmentId }` and the id `assessment-downgrade-${assessmentId}-start-rollback`.
   - **Start sends it rather than relying on the terminal transition's freeze.** Cancel (T2) and expiry (T3) both send `assessment-freeze-${assessmentId}`, and that event can run *before* step 4's PUT. It would then leave push access behind.
   - **It is not a second freeze.** The freeze workflow is a `skip` singleton per assessment and, for an instrumented environment, sleeps 15 min after its downgrade. A rollback freeze sent during that sleep is skipped.
   - The consumer is new `workers/workflows/assessments/downgrade-collaborator.ts`: id `assessments-downgrade-collaborator`, retries `ASSESSMENT_FREEZE_RETRIES`, **no singleton**, one step reusing `executeFreezeCollaboratorActivity`. It is registered in `workers/workflows/functions.ts`.
   - The activity downgrades without checking status, so a downgrade on top of the freeze's is harmless.
7. **After commit,** send `{ id: \`assessment-started-${assessmentId}\`, name: INNGEST_EVENT_ASSESSMENT_STARTED, data: { assessmentId, dueAt: dueAt.toISOString() } }`.

**Who owns the started event: T2.** T2 defines all of it:
- the constant `INNGEST_EVENT_ASSESSMENT_STARTED = "assessment/clock.started"` in `src/lib/constants/inngest-events.ts`;
- `assessmentStartedEventSchema` (`{ assessmentId: z.string(), dueAt: z.iso.datetime() }`) and its type `AssessmentStartedEvent` in `src/lib/schemas.ts`. `dueAt` is what T3's consumer sleeps until;
- its entry in the event map in `workers/workflows/inngest-client.ts`;
- the send.

T3 only adds the consumer, `enforce-deadline.ts`. It also owns `INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED`, sent at accept, and `findAssessmentById`; T2 needs neither. This clarifies 07's "T2 only defines the send site":
- a send with no function is a harmless no-op in Inngest;
- the send is exercised and tested where it is written;
- rows started between T2 and T3 get no job retroactively, and T3's `ops:send-deadline-jobs --stuck` covers them.

**Action.**
- `startTimedAssessment = createAuthenticatedAction({ schema: startAssessmentSchema, handler: ({ input, user, receivedAt }) => startAssessment({ userId: user.id, assessmentId: input.assessmentId, requestedAt: receivedAt }) })` in `src/app/dashboard/actions.ts`.
- `startAssessmentSchema` is `{ assessmentId: z.string().min(1) }`.

**Re-check.**
- Service: `src/server/services/assessments/confirm-assessment-collaborator.ts`, exporting `confirmAssessmentCollaborator({ userId, assessmentId, database })`. It returns `boolean`.
  - It requires `ready`.
  - It runs `repos.checkCollaborator`, catching the 404 the same way as Start. A 404 returns `false`.
  - On a 204 it calls `markAssessmentRepositoryStatus({ by: AssessmentId, status: CollaboratorAccepted })`.
- Action: `confirmAssessmentGithubInvite`, with schema `confirmAssessmentCollaboratorSchema` (`{ assessmentId }`).

**Typed errors.** New classes go in `src/lib/errors/assessments.ts`.

| Error | Code | When |
|---|---|---|
| `AssessmentStartWindowClosedError` (new) | `ASSESSMENT_START_WINDOW_CLOSED` | `requestedAt >= start_by`, or lost the race to T3's expiry: "The window to start this assessment has closed" |
| `AssessmentCollaboratorPendingError` (new) | `ASSESSMENT_COLLABORATOR_PENDING` | DB or GitHub says they aren't a collaborator: "Accept the GitHub invite before you start" |
| `AssessmentInvalidTransitionError` (existing) | `ASSESSMENT_INVALID_TRANSITION` | not `ready` or `in_progress`; lost the race to a cancel |
| `AssessmentNotFoundError`, `AssessmentProvisioningError` (existing) | — | not theirs; no repository row |
| `GithubTransientError`, `GithubRateLimitError`, `GithubTokenInvalidError`, `GithubRestError` (existing) | — | the upgrade or check failed. Start did nothing |

## Failure modes

| What happens | Result |
|---|---|
| GitHub outage or rate limit during the upgrade | Typed GitHub error. Still `ready`, clock not started. Retry |
| Candidate never accepted the invite, or left the repository | Start refused before any write. The start screen shows the invite gate |
| `member added` webhook lost or early | Start stays disabled until "I've accepted it" re-checks GitHub and marks `collaborator_accepted` |
| Double click, or two tabs | One transition wins. The other re-reads `in_progress` and returns the same `startedAt` / `dueAt`. No rollback |
| Cancel lands mid-Start | The transition fails, the rollback downgrade returns the repository to `pull` even while the cancel's freeze sleeps, and the cancel stands |
| `start_by` passes mid-Start | Eligibility was judged at `requestedAt < start_by`. T3's expire job waits until `start_by + ASSESSMENT_DEADLINE_GRACE_MS`, so Start normally lands first and expiry then leaves the `in_progress` row alone. If expiry wins, Start re-reads `expired`, sends the rollback downgrade and throws `AssessmentStartWindowClosedError` |
| `start_by` is far off | Windows are not necessarily short. T1 falls back to the invitation expiry, up to 30 days, which is past Inngest's 7-day sleep cap. T3 hops its sleeps; nothing in T2 depends on the window's length |
| Started-event send fails after commit | The action reports an error, but the clock is running. A refresh shows in progress. T3's ops backfill re-sends |
| Provisioning fails for a timed row | Stays `accepted` with `provisioningError`. The existing retry button applies. `start_by` keeps running, and T3 expires it |
| Candidate connects the harness while `ready` | `mintHarnessConnection` already requires `in_progress`, so it refuses |

## Cancel

`cancel-assessment.ts` sends the freeze when `from` is `InProgress` **or** `Ready`, because a ready candidate is a read collaborator whose access should end with the assessment. `wasInProgress` becomes `hadRepositoryAccess`.

In `build-action-tools.ts`, the copilot's CancelAssessment preview computes `freezesRepository` the same way.

## Status sites that need a `ready` branch

Found by grepping `AssessmentStatus\.`, `case AssessmentStatus` and the status constants across `src/`, `server/` and `workers/`. `tsc` catches only the `Record<AssessmentStatus, …>` maps and the exhaustive switch in `resolveAssessmentClock`.

| Site | Change |
|---|---|
| `src/lib/constants/assessments.ts` `ASSESSMENT_STATUS_LABELS` | `Ready` → "Ready to start". Both audiences inherit it |
| `…` `ASSESSMENT_STATUS_TONES` | Candidate: `Amber` (their move). Business: `Gray` (waiting on the candidate, like `Invited`) |
| `…` `ASSESSMENT_LIVE_STATUSES` | add `Ready` |
| `…` `ASSESSMENT_TERMINAL_STATUSES`, `ASSESSMENT_MIRRORED_STATUSES` | unchanged: nothing to mirror before Start |
| `resolve-assessment-transition.ts` | edges above |
| `resolve-assessment-clock.ts` | `Ready` case above |
| `transition-assessment.ts` `MILESTONE_BY_STATUS` | none (Partial) |
| `build-assessment-time-window.ts` | falls to `default: null`. The timed window is T4's |
| `describe-delivery.ts` | `Ready` case in its null-window switch: "Ready, waiting for them to press Start." with pill `{ Gray, "Not started" }`. Today it would fall to "Nothing was delivered." |
| `describe-candidate-next-step.ts` | `Ready`: "{title} ready · start window closes in {distance}", Gray |
| `build-overview-attention-items.ts` `toOverdueSince` | `Ready` reads `startBy` |
| `(overview)/components/attention-box.tsx` | `Ready` overdue: "{title} was never started" |
| `candidates/[id]/components/candidate-person-kpi-strip.tsx` `describeAssessmentTile` | `Ready`: value "Ready to start", detail "start by in {distance}". `describeAiWorkflowTile`: `Ready` joins the "Scored at submission" branch |
| `candidates/[id]/components/candidate-current-assessment.tsx` `describeWindowPosition` | Not a status switch: the `Ready` branch goes inside its `timeWindow === null` branch. "Start window closes in {distance}". `isRunning` is unchanged, since a ready candidate can't push |
| `assessments/components/assessment-list-row.tsx` | `Ready`: "start by {date}" in place of "due …" |
| `leads/[leadId]/components/assessment-card.tsx` | `Ready`: "Start by {date}" line, like "Invitation expires" |
| `assessments/[assessmentId]/components/assessment-delivered-section.tsx` `listMilestoneRows` | gains a "Start by" row, gated like "Invite expires" |
| `dashboard/(shell)/assessments/components/candidate-assessments-panel.tsx` | `Ready`: "Start by {date}", via `LocalDateTime` (browser zone, not `displayTimeZone`) |
| `dashboard/(shell)/assessments/[assessmentId]/components/candidate-assessment-panel.tsx` | `Ready` branch renders `AssessmentStartScreen` |
| `cancel-assessment.ts`; copilot `build-action-tools.ts` `freezesRepository` | freeze from `Ready` |
| copilot `build-action-tools.ts`, IssueAssessment proposal | none: the `assertTimedBriefIssuable` call stays, and now only refuses a due date |
| copilot `build-action-tools.ts`, CancelAssessment tool description | "Work already started has its repository frozen" is wrong for `ready`: a ready candidate never had push, and the freeze leaves them at read, as before |
| copilot `copilot-action-card.tsx`, Cancel preview | "Frozen, so the candidate can no longer push" is wrong for `ready` in the same way. Word it for both cases |
| `workers/workflows/assessments/freeze-repository.ts` comment | "cancel-while-in-progress" becomes cancel from `ready` or `in_progress` |
| copilot IssueAssessment preview (`schemas.ts` + `copilot-action-card.tsx`) | the preview gains `briefTimeLimitMinutes: z.number().int().nullable().default(null)`, so stored previews still parse. The Due row reads "No due date · 90 minutes from when they press Start" |
| copilot `listAssessmentsInputSchema`, CancelAssessment `fromStatus` | `z.enum(AssessmentStatus)` widens itself |
| **No change needed** (verified) | `submit-assessment.ts`, `mint-harness-connection.ts`, `create-agent-session.ts`, `create-worktree.ts`, `open-workbench.ts` and the workbench `layout.tsx` all require `InProgress`. `retry-assessment-provisioning.ts`, `mark-assessment-provisioning-error.ts` and `load-provisioning-context.ts` require `Accepted`. `decline-assessment.ts` requires `Invited`. `save-human-review.ts`, `complete-assessment.ts` and `list-organization-assessments.ts` use `Submitted`. `split-` / `order-candidate-assessments.ts`, `list-briefs.ts` and `terminate-ended-sandboxes.ts` split on terminal. `list-reasoning-snapshot-candidates.ts` has nothing to snapshot before Start. `is-released-to-candidate.ts`, `list-assessment-detail-sections.ts` and `to-assessment-status.ts` (uses `Object.values`) need nothing |

Summaries gain what the sites read:
- `AssessmentSummary`, `AssessmentBusinessDetail` and `AssessmentCandidateSummary` gain `startBy: Date | null`;
- `AssessmentCandidateDetail` gains `startEligibility`, computed in `loadCandidateAssessment` with `new Date()`.

## Candidate start screen

The new `dashboard/(shell)/assessments/[assessmentId]/components/assessment-start-screen.tsx` is a `"use client"` component. It takes the detail's fields.

Top to bottom:
1. **Header:** the brief title and `AssessmentStatusLabel` (Candidate audience: amber "Ready to start").
2. **Facts:**
   - "Time limit: 90 minutes, from when you press Start";
   - "Start by: {startBy}", formatted in `displayTimeZone`;
   - "Where you work: {environment label}". `ASSESSMENT_ENVIRONMENT_LABELS` is business-worded ("Their own machine"), so T2 adds `ASSESSMENT_ENVIRONMENT_CANDIDATE_LABELS` in `src/lib/constants/assessments.ts`.
3. **Rules**, as plain sentences:
   - "The clock can't be paused or restarted once you start."
   - "When time runs out, your last pushed commit on `{defaultBranch}` is your submission."
   - "You can read the starter code now. You can push once you start."
4. **Repository card:** `fullName`, linking to `htmlUrl`.
5. **`GithubInviteGate`** sub-component, shown while `startEligibility` is `AwaitingGithubInvite`:
   - an `AlertBanner` reading "Accept the GitHub invite first", linking to `{htmlUrl}/invitations`;
   - a secondary "I've accepted it" button calling `confirmAssessmentGithubInvite`.
   - If GitHub still says no, it shows "GitHub doesn't list you as a collaborator yet".
6. **Start button:** "Start the 90-minute clock". It is disabled unless `Eligible`, and opens `StartConfirmDialog`, a **controlled** shadcn `AlertDialog` (`open` / `onOpenChange`):
   - title: "Start now?";
   - body: "You'll have 90 minutes, until about {now + limit}. The clock can't be paused.";
   - buttons: "Not yet" and "Start now". "Start now" is a plain `Button`, not `AlertDialogAction`, which closes the dialog on click and would lose the error.

   While the call runs, the button reads "Starting…". Success calls `router.refresh()`, which renders today's `AssessmentProgress` for `in_progress`. An idempotent "already started" also returns success and refreshes. An error shows its message inside the dialog, and `AssessmentStartWindowClosedError` also refreshes into the closed state.
7. **`StartWindowClosed`:** no button; "The window to start closed at {startBy}."

**Start is deliberately not optimistic.** It is irreversible, and the server's `startedAt` and `dueAt` are the truth. So the UI shows a pending state instead of the repo's default optimistic update.

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts`, `src/lib/enums/assessments.ts` | `ready`; index predicate |
| new `src/lib/enums/assessments.ts` `AssessmentStartEligibility` | `Eligible`, `NotReady`, `StartWindowClosed`, `AwaitingGithubInvite` |
| new `src/lib/helpers/assessments/resolve-start-eligibility.ts` | pure `resolveStartEligibility(input: ResolveStartEligibilityInput)` |
| `src/lib/constants/assessments.ts` | labels, tones, live set, `ASSESSMENT_COLLABORATOR_PRE_START_PERMISSION`, `ASSESSMENT_ENVIRONMENT_CANDIDATE_LABELS` |
| `src/lib/constants/inngest-events.ts`, `workers/workflows/inngest-client.ts` | started event; `INNGEST_EVENT_ASSESSMENT_COLLABORATOR_DOWNGRADE` |
| `src/lib/schemas.ts` | `startAssessmentSchema`, `confirmAssessmentCollaboratorSchema`, `assessmentStartedEventSchema`, `assessmentCollaboratorDowngradeEventSchema`, copilot preview field |
| `src/lib/errors/assessments.ts` | two new errors; delete `AssessmentTimedFormatUnavailableError` |
| `src/lib/types/assessments.ts` | `StartedAssessment`, `ResolveStartEligibilityInput`; fields listed above |
| new `src/server/services/assessments/start-assessment.ts`, `confirm-assessment-collaborator.ts` | Start; re-check |
| `src/lib/helpers/assessments/assert-timed-brief-issuable.ts` | delete the final "unavailable" throw; the due-date refusal stays |
| `…/cancel-assessment.ts`, `helpers.ts`, `load-assessment.ts`, `list-candidate-assessments.ts`, `load-provisioning-context.ts` | as above |
| new `workers/activities/assessments/mark-assessment-ready.ts` | `accepted → ready` |
| new `workers/workflows/assessments/downgrade-collaborator.ts`; `workers/workflows/functions.ts` | rollback downgrade; register it |
| `workers/workflows/assessments/freeze-repository.ts` | comment only |
| `workers/workflows/assessments/provision-repository.ts`; `workers/activities/assessments/invite-candidate-collaborator.ts`, `write-harness-settings.ts` | timed branch |
| `src/app/dashboard/actions.ts` | `startTimedAssessment`, `confirmAssessmentGithubInvite` |
| new `…/[assessmentId]/components/assessment-start-screen.tsx`; `candidate-assessment-panel.tsx` | start screen |
| status sites in the table | `ready` branches |

## Verification

**Unit tests:**
- `tests/unit/assessments/resolve-assessment-transition.test.ts`:
  - `LEGAL_EDGES` gains the three edges;
  - `accepted → ready`, `ready → in_progress` and `ready → cancelled` are allowed;
  - `ready → submitted` and `in_progress → ready` are null.
- new `tests/unit/assessments/resolve-start-eligibility.test.ts`:
  - each result;
  - `now` exactly at `startBy` is closed;
  - a null repository is `AwaitingGithubInvite` (the `loadCandidateAssessment` case).
- `tests/unit/assessments/assert-timed-brief-issuable.test.ts`: a timed brief with no due date passes; one with a due date still throws.
- `tests/unit/assessments/resolve-assessment-clock.test.ts`: `ready` before and after `startBy`.
- `tests/unit/assessments/describe-delivery.test.ts`: `ready` with no window.
- `tests/unit/workbench/is-telemetry-ingest-open.test.ts`: `ready` is closed.
- new `tests/unit/assessments/start-assessment.test.ts`, mocked like `submit-assessment.test.ts`:
  - the call order is check → PUT push → transition → send;
  - a failed PUT means no transition;
  - a 404 check means no PUT;
  - a closed window means no GitHub call at all;
  - a lost race to `in_progress` returns that row's times with no rollback;
  - a lost race to `expired` sends the rollback downgrade and throws `AssessmentStartWindowClosedError`;
  - a lost race to `cancelled` sends the rollback downgrade and throws `AssessmentInvalidTransitionError`;
  - a null GitHub context throws `AssessmentProvisioningError` before eligibility;
  - an already-`in_progress` row makes no GitHub calls;
  - the started event carries `dueAt`;
  - `dueAt` equals `startedAt + limit`.
- new `tests/unit/assessments/cancel-assessment.test.ts`: freeze is sent from `ready` and `in_progress`, and not from `invited`.
- Fixtures gain `startBy` once the types do: `tests/unit/organizations/_build-overview-inputs.ts`, `tests/unit/candidates/describe-candidate-next-step.test.ts`, `tests/unit/copilot/build-workspace-tools.test.ts`, `tests/unit/organizations/build-overview-attention-items.test.ts`, `tests/unit/assessments/resolve-assessment-clock.test.ts`.

**`bun run check`** must pass.

**Migration owed:** `bun run db:generate`, then `bun run db:migrate`, run by the user. Check the generated SQL as described under Schema changes.

**By hand, on the user's stack** (Hono, Inngest and the webhook tunnel running):
1. Issue a timed brief and accept it as the candidate. `start_by` is stamped, `due_at` is null, and the status goes `accepted → ready`.
2. The GitHub invite arrives at **Read**, and Start is disabled with the invite gate.
3. Accept on github.com. After the webhook, a refresh enables Start. With the tunnel stopped instead, "I've accepted it" enables it.
4. Clone and try to push before Start: rejected.
5. Press Start and confirm. The permission becomes Write, the status is `in_progress`, and `due_at = started_at + limit`. A push succeeds. The Inngest dev UI shows `assessment/clock.started` with no consumer.
6. Press Start again in a stale second tab: it succeeds with no change and refreshes into the in-progress view.
7. On another timed assessment, cancel from `ready`. The freeze runs and the repository is Read.
8. Own-harness timed: the committed settings token expiry is `start_by + limit + 7 days`.
9. A take-home issued, accepted and submitted end to end still goes `accepted → in_progress`.

## Decided

- **Own-harness connect before Start** (2026-09-26): `mintHarnessConnection` keeps refusing `ready`. Committed settings (08a) still capture from the first session after Start.
