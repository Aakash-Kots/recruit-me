# 02 — Invitation Record and Deadlines

## Goal

Give every new assessment an `assessment_invitation` row, make both deadlines real, and close the gaps in the lifecycle that deadlines expose. The company's existing **Issue assessment** dialog on the lead page gains a required invitation expiry and sends the browser's time zone. Both deadlines are rounded up to the hour in that zone. Accept, decline, cancel, submit, open workbench and provisioning's last step refuse to act once the relevant time has passed. A 5-minute cron is the only writer of `expired`. Every exit from `accepted` freezes the repository, including the one that races provisioning. One open assessment per candidate profile per brief is enforced by a partial unique index. The candidate page renders from one pure resolver, `resolveCandidateAssessmentView`.

This PR sends no email, issues no magic link and has no invite-by-email form. The lifecycle is complete and correct without them. `04` adds the brief-page invite form and the invitation email, and `07` adds closure emails. Both build on the services defined here.

## Depends on

Nothing in this series (README PR index). It builds on existing code:

- `issueAssessment`, `acceptAssessment`, `declineAssessment`, `cancelAssessment`, `submitAssessment` and `transitionAssessment` (`src/server/services/assessments/`).
- `lockAssessmentForCandidate` / `lockAssessmentForOrganization` (`helpers.ts`).
- `resolveAssessmentTransition` (`src/lib/helpers/assessments/`).
- `openWorkbench` (`src/server/services/workbench/open-workbench.ts`).
- The provisioning and freeze workflows (`workers/workflows/assessments/`).
- The cron template `pauseIdleSandboxesFunction`.
- `isUniqueViolation` (`src/server/services/organizations/helpers.ts`), used as in `create-lead.ts`.
- `formatDateTime` (`src/lib/helpers/common/format-date-time.ts`) and `useLocalTimeZone` (`src/hooks/use-local-time-zone.ts`).

Packages `date-fns` and `@date-fns/tz` are approved for this PR (README, Packages and environment). Install them with `bun add date-fns @date-fns/tz` when this PR is implemented.

---

## The invitation record

`assessment_invitation` holds facts, one row per assessment. In `02` those facts are recipient, resolution, time zone and expiry. It has **no status column**. An invitation is open exactly when its assessment is `invited` and `now < expiresAt`. `04`–`08` add columns in the PRs that first write them (README, Schema overview).

| Column | Written in `02` as |
|---|---|
| `assessmentId` | The assessment inserted in the same transaction (unique, cascade) |
| `organizationId` | The issuing workspace |
| `recipientEmail` | The lead profile's `user.email`, passed through `normalizeEmailAddress` (trim + lowercase) |
| `resolution` | `AssessmentInvitationResolution.Lead` (the only value in `02`) |
| `timeZone` | The sender's IANA zone from the form, validated |
| `expiresAt` | The rounded invitation expiry |

**Legacy assessments** are those issued before this PR. They have no invitation row, so they have no invitation expiry. Readers treat a missing row as "no expiry, zone `UTC`" (`ASSESSMENT_LEGACY_TIME_ZONE`). There is no backfill.

---

## Time rules

These pure helpers live in `src/lib/helpers/assessments/` and have unit tests. Every service, the cron and both resolvers use them. Nothing compares deadlines inline.

| Helper | Rule |
|---|---|
| `round-up-to-zoned-hour.ts` — `roundUpToZonedHour({ instant, timeZone })` | Floors to the hour **in the zone** (`startOfHour` on a `TZDate`). Returns `instant` unchanged when already on that hour, otherwise floor + 1 hour. Handles half- and quarter-hour offsets (`Asia/Kolkata`, `Asia/Kathmandu`) and DST gaps and overlaps. |
| `is-deadline-passed.ts` — `isDeadlinePassed({ deadline, now })` | `now.getTime() >= deadline.getTime()`. The one "passed" comparison. The cron's SQL filter (`<= now`) mirrors it only to pick candidates; each row is re-checked with this helper. |
| `is-deadline-enforced.ts` — `isDeadlineEnforced({ dueAt })` | `dueAt.getTime() >= ASSESSMENT_DEADLINE_ENFORCED_FROM.getTime()`. The one reader of the enforcement date; `resolveAssessmentClock` and `07`'s "Deadline passed" rule use it. |
| `resolve-invitation-deadlines.ts` — `resolveInvitationDeadlines({ requestedExpiresAt, requestedDueAt, timeZone, now }) → InvitationDeadlines` | Rounds both values. Throws `AssessmentInvitationExpiryInvalidError` when the rounded expiry has passed, is before `now + ASSESSMENT_INVITATION_MIN_EXPIRY_DAYS`, or is after `roundUp(now + ASSESSMENT_INVITATION_MAX_EXPIRY_DAYS)`. Throws `AssessmentDueBeforeInvitationExpiryError` when a rounded pinned `dueAt < expiresAt`. `04` reuses it. |
| `resolve-accepted-due-at.ts` — `resolveAcceptedDueAt({ pinnedDueAt, acceptedAt, deadlineDays, timeZone })` | `pinnedDueAt ?? roundUpToZonedHour(addDays(new TZDate(acceptedAt, timeZone), deadlineDays))`. Days are calendar days in the zone, so a 7-day window across DST keeps its wall-clock hour. The return type is `Date`, never null. |
| `resolve-assessment-clock.ts` — `resolveAssessmentClock({ assessment, invitation, now }) → AssessmentClockState` | `invited`: `InvitationExpired` when `invitation` exists and its `expiresAt` has passed. `accepted` / `in_progress`: `DeadlinePassed` when `dueAt` is set, `isDeadlineEnforced({ dueAt })` and it has passed. Everything else is `OnTime`. Before Accept only `expiresAt` matters; after Accept only `dueAt` does. |

```ts
/** Which deadline, if any, now blocks an assessment's next move. */
export enum AssessmentClockState {
  OnTime = "on_time",
  InvitationExpired = "invitation_expired",
  DeadlinePassed = "deadline_passed",
}
```

`AssessmentClockInput` is `{ assessment: AssessmentLifecycleFacts; invitation: AssessmentInvitationFacts | null; now: Date }`:

- `AssessmentLifecycleFacts` is `{ status, dueAt, acceptedAt }`.
- `AssessmentInvitationFacts` is `{ expiresAt }`.

The candidate-view resolver takes the same input. `04` adds `user` and `05` adds `githubReadiness`.

`ASSESSMENT_DEADLINE_ENFORCED_FROM` is a `Date` constant in `src/lib/constants/assessments.ts`, set to **00:00 UTC on the day after `02` deploys**. The value is written into the constant in the PR before merge. It must not be earlier than the deploy instant, or deadlines that passed between midnight and the deploy would expire on the first tick. It is read **only** by `isDeadlineEnforced` (the cron's SQL filter mirrors it to pick candidates), so no caller can forget it.

`isAssessmentOverdue` compares with `<`, covers `in_progress` only and ignores the enforcement date. That breaks "passed means `now ≥ t`", so it is **deleted**. Its four call sites use `resolveAssessmentClock(…) === AssessmentClockState.DeadlinePassed`:

- `readAssessmentSummaries` in `helpers.ts`
- `list-candidate-assessments.ts`
- both loaders in `load-assessment.ts`

`AssessmentOverdueInput` is replaced by `AssessmentClockInput`.

A server-side helper in `src/server/services/assessments/helpers.ts`, `readAssessmentClock({ row, now, database })`, loads the invitation row with `findAssessmentInvitation`, maps `row.status` through `toAssessmentStatus` and calls the resolver. Every guard below uses it on the row it has locked.

---

## Issuing from the lead page

`issueLeadAssessment` (`src/app/org/[orgSlug]/actions.ts`) passes three more fields. `issueAssessmentSchema` becomes:

```ts
/** An IANA time zone name the runtime can format dates in. */
export const timeZoneSchema = z
  .string()
  .min(1)
  .max(64)
  .refine(isValidTimeZone, { error: "Unknown time zone" });

export const issueAssessmentSchema = z.object({
  organizationId: z.string().min(1),
  leadId: z.string().min(1),
  briefId: z.string().min(1),
  invitationExpiresAt: z.iso.datetime(),
  dueAt: z.iso.datetime().nullable(),
  timeZone: timeZoneSchema,
});
```

`isValidTimeZone` (`src/lib/helpers/common/is-valid-time-zone.ts`) returns true when `new Intl.DateTimeFormat("en-US", { timeZone })` does not throw. It accepts aliases such as `Asia/Calcutta`, which browsers can report and `Intl.supportedValuesOf` omits.

`issueAssessment({ organizationId, actorUserId, leadId, briefId, invitationExpiresAt, dueAt, timeZone })`:

1. `assertOrganizationRole` with manager roles (unchanged).
2. `now = new Date()`. Then `resolveInvitationDeadlines({ requestedExpiresAt: invitationExpiresAt, requestedDueAt: dueAt, timeZone, now })` runs before the transaction because it is pure and needs no lock.
3. Transaction:
   1. `findLeadForOrganization` (unchanged). Then `findPipelineForOrganization` on the lead's pipeline; if it is not `open`, throw `PipelineClosedError`. This is the README's "pipeline open" guard, which the current code does not have.
   2. `lockBriefForOrganization`; the brief must be `active` (unchanged). Stamp `firstIssuedAt` (unchanged).
   3. Read the recipient: `candidateProfile` inner join `user` on `leadRow.candidateProfileId`. No row means the profile has no account, so throw `AssessmentRecipientNotFoundError`.
   4. Insert `assessment` with `dueAt: deadlines.dueAt`.
   5. Insert `assessment_invitation` with `{ assessmentId, organizationId, recipientEmail: normalizeEmailAddress(email), resolution: AssessmentInvitationResolution.Lead, timeZone, expiresAt: deadlines.expiresAt }`.
   6. `readAssessmentSummaries` (unchanged).
4. The `try/catch` wraps the whole `database.transaction` call, as in `create-lead.ts`. Postgres aborts a transaction on a constraint violation, so the translation must happen outside it. `isUniqueViolation(error)` → `AssessmentAlreadyOpenError`.

Only the partial index can raise a unique violation in this transaction: the invitation's `assessmentId` is a fresh id. So the existing unscoped `isUniqueViolation` is sufficient (Open questions).

---

## Transitions

`resolveAssessmentTransition` gains two edges. The pgEnum already has `expired`.

```ts
[AssessmentStatus.Invited]:  [Accepted, Declined, Cancelled, Expired],
[AssessmentStatus.Accepted]: [InProgress, Cancelled, Expired],
```

`LEGAL_EDGES` in `resolve-assessment-transition.test.ts` gains `[Invited, Expired]` and `[Accepted, Expired]`. The existing "every other pair is illegal" test then covers the rest.

`is-freeze-required-on-exit.ts` — `isFreezeRequiredOnExit({ from, to })` returns true when `from ∈ {accepted, in_progress}` and `to ∈ {cancelled, expired}`. Both `cancelAssessment` and the expiry resolver call it. Submit keeps its own unconditional freeze.

---

## Time guards

Each guard runs inside the transaction that writes the transition, on the row already locked `FOR UPDATE`. A failing guard throws and writes nothing. The cron catches up within one tick, and until then the resolver shows the closed view.

| Service | Lock | New guard (after the existing status check) | Error |
|---|---|---|---|
| `acceptAssessment` | `lockAssessmentForCandidate` | clock `InvitationExpired`; then, with the resolved `dueAt`, the clock for `accepted` is `DeadlinePassed` (legacy pinned dates only) | `AssessmentInvitationExpiredError` / `AssessmentDeadlinePassedError` |
| `declineAssessment` | `lockAssessmentForCandidate` | clock `InvitationExpired` | `AssessmentInvitationExpiredError` |
| `cancelAssessment` | `lockAssessmentForOrganization` | clock `InvitationExpired` / `DeadlinePassed` (README company table: the cron closes these) | matching typed error |
| `submitAssessment` | **new**: `lockAssessmentForCandidate` in a transaction around the transition | clock `DeadlinePassed`, checked twice | `AssessmentDeadlinePassedError` |
| `openWorkbench` | the claim transaction's `lockAssessmentForCandidate` | clock `DeadlinePassed`, before any `assessment_sandbox` insert | `AssessmentDeadlinePassedError` |
| `markAssessmentInProgress` (**new** service) | **new** `lockAssessmentById` | clock `DeadlinePassed` → outcome, not a throw | — |
| `retryAssessmentProvisioning` | `lockAssessmentForCandidate` (existing) | clock `DeadlinePassed`, before clearing `provisioningError` and re-sending the provision event | `AssessmentDeadlinePassedError` |

**Accept sets the deadline.** `dueAt = resolveAcceptedDueAt({ pinnedDueAt: locked.dueAt, acceptedAt: now, deadlineDays: brief.deadlineDays, timeZone: invitation?.timeZone ?? ASSESSMENT_LEGACY_TIME_ZONE })`. The local `MILLISECONDS_PER_DAY` constant is removed.

A pinned date was rounded at issue and satisfies `expiresAt ≤ dueAt`. Accept requires `now < expiresAt`, so for any assessment issued by this PR a pinned date is always in the future at Accept. The second accept check only matters for legacy pinned dates.

**Submit checks twice.** The GitHub pull-request read cannot hold a row lock. So the service:

1. Does a fast pre-check before calling GitHub: `findAssessmentForCandidate`, status `in_progress`, and the clock is not `DeadlinePassed`.
2. Verifies the pull request.
3. In a transaction: locks, re-checks status and clock, then transitions `in_progress → submitted`.

A cron expiry that commits between the pre-check and the lock makes the transition's `expectedFrom` fail (`AssessmentInvalidTransitionError`). A deadline that passes during the GitHub call fails the re-check.

**Open workbench** refuses only new opens. A workbench already open past `dueAt` is closed by the freeze that the cron sends. Freeze terminates the sandbox, and `terminateEndedSandboxes` is the backstop.

---

## Freeze on every exit from `accepted`

### Cancel

`cancelAssessment` returns `from` from the transaction. After commit it sends `assessment-freeze-${assessmentId}` when `isFreezeRequiredOnExit({ from, to: Cancelled })`. Today that happens only for `in_progress`; now `accepted` is included. With no repository yet, freeze is a no-op (`freeze-collaborator.ts` returns early).

### Provisioning's last step

`markAssessmentInProgress({ assessmentId, now })` (`src/server/services/assessments/mark-assessment-in-progress.ts`):

1. Transaction: `lockAssessmentById`, then `readAssessmentClock`.
2. `resolveAssessmentStartOutcome({ status, clock }) → AssessmentStartResult` (pure, `src/lib/helpers/assessments/`):

| Locked status | Clock | Outcome | `freezeRequired` | Write |
|---|---|---|---|---|
| `accepted` | `OnTime` | `Started` | false | `transitionAssessment(accepted → in_progress)` |
| `accepted` | `DeadlinePassed` | `DeadlinePassed` | true | none; the cron expires it |
| `in_progress` | any | `AlreadyStarted` | false | none (a replay after commit) |
| anything else | any | `Closed` | true | none |

`executeMarkAssessmentInProgressActivity` returns this `{ outcome, freezeRequired }` instead of throwing `AssessmentInvalidTransitionError`. The object is JSON-safe. The workflow orchestrates the event:

```ts
const start = await step.run("mark-in-progress", () =>
  executeMarkAssessmentInProgressActivity({ assessmentId }),
);

// Keyed on the triggering event: the cancel or expiry already spent the plain
// freeze id, and Inngest would drop a second send of it for 24 hours.
if (start.freezeRequired) {
  await step.sendEvent("freeze-closed-assessment", {
    id: `assessment-freeze-${assessmentId}-provisioning-${event.id}`,
    name: INNGEST_EVENT_ASSESSMENT_FREEZE,
    data: { assessmentId },
  });
}
```

`freezeAssessmentRepositoryFunction` replaces `singleton: { key: "event.data.assessmentId", mode: "skip" }` with `concurrency: [{ key: "event.data.assessmentId", limit: 1 }]`. A second freeze now **queues** instead of being dropped. Every freeze step is idempotent: the collaborator PUT, mark frozen, terminate sandbox, and a rollup that recomputes. So running freeze twice is harmless, and skipping the second can be harmful. The workflow's header comment is updated to list every sender.

### The race this closes

| Step | Company or cron | Provisioning run | Freeze |
|---|---|---|---|
| 1 | — | `create-repository` | — |
| 2 | Cancel: `accepted → cancelled`; sends `assessment-freeze-A` | `invite-candidate` (push access) | Run 1: no repository row, so downgrade is a no-op. A workbench run then sleeps `WORKBENCH_TELEMETRY_LATE_GRACE_MS` (15 min). |
| 3 | — | `record-repository` | — |
| 4 | — | `mark-in-progress` → `Closed`, `freezeRequired` | — |
| 5 | — | `sendEvent` `assessment-freeze-A-provisioning-<eventId>` | Run 2 queues behind run 1, then downgrades the candidate to `pull` |

- **Today:** step 2 sends nothing. Step 4 throws `AssessmentInvalidTransitionError`, which becomes `NonRetriableError`. `onFailure` is scoped to `accepted` and writes nothing. The candidate keeps push access to the repository of a cancelled assessment.
- **Reusing the id `assessment-freeze-A` at step 5:** Inngest's 24-hour idempotency drops it.
- **Keeping `singleton: skip`:** a workbench assessment drops run 2 while run 1 sleeps.

Both repository-granting writes (`invite-candidate`, `record-repository`) come before `mark-in-progress`. So any freeze sent from step 5 finds the repository row. An expiry of an `accepted` assessment follows the same path.

---

## Expiry cron

### Constants (`src/lib/constants/assessments.ts`)

| Constant | Value |
|---|---|
| `ASSESSMENT_EXPIRY_CRON` | `"*/5 * * * *"` |
| `ASSESSMENT_EXPIRY_RETRIES` | `3` |
| `ASSESSMENT_EXPIRY_BATCH_SIZE` | `200` (per branch; bounds step count and step output) |
| `ASSESSMENT_DEADLINE_ENFORCED_FROM` | 00:00 UTC on the day after `02` deploys |
| `ASSESSMENT_LEGACY_TIME_ZONE` | `"UTC"` |
| `ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS` / `_MIN_` / `_MAX_` | `7` / `1` / `30` |

### Services

`listOverdueAssessmentIds({ now, limit, database }) → string[]` (`list-overdue-assessments.ts`) runs two queries, each ordered by its deadline ascending and limited to `limit`:

- `assessment.status = invited` inner join `assessment_invitation` on `assessmentId`, where `expiresAt <= now`.
- `assessment.status in (accepted, in_progress)`, `dueAt <= now`, `dueAt >= ASSESSMENT_DEADLINE_ENFORCED_FROM`. This uses `assessment_due_status_idx (status, dueAt)`.

It returns the ids only. This is a candidate filter, not the decision.

`expireAssessment({ assessmentId, now, database }) → AssessmentExpiryResult` (`expire-assessment.ts`):

1. Transaction: `lockAssessmentById` (the cron has no user or workspace scope), then `findAssessmentInvitation`.
2. `resolveAssessmentExpiry({ assessment, invitation, now }) → AssessmentExpiryDecision` (pure):

| Locked row | Outcome | `freezeRequired` |
|---|---|---|
| gone (cascaded away) or clock `OnTime` and not `expired` | `Skipped` | false |
| `invited`, clock `InvitationExpired` | `InvitationExpired` | false |
| `accepted` / `in_progress`, clock `DeadlinePassed` | `DeadlinePassed` | `isFreezeRequiredOnExit` → true |
| already `expired` | `AlreadyExpired` | `acceptedAt !== null` |

3. For `InvitationExpired` / `DeadlinePassed`: `transitionAssessment({ to: Expired, expectedFrom: <locked status> })`, which stamps `closedAt`.
4. Return `{ assessmentId, outcome, freezeRequired }`. There are no dates and no rows.

`AlreadyExpired` exists for one case: a step retried after its transaction committed but before Inngest checkpointed the result. Re-reporting `freezeRequired` re-sends a freeze that the stable id dedupes if it was already sent, and supplies it if it was not. The list query never returns `expired` rows, so only such a retry reaches this row.

### Workflow

`workers/workflows/assessments/expire-overdue-assessments.ts`:

```text
id: "assessments-expire-overdue"   retries: ASSESSMENT_EXPIRY_RETRIES   concurrency: { limit: 1 }
trigger: { cron: ASSESSMENT_EXPIRY_CRON }
  step.run("list-overdue")              → executeListOverdueAssessmentsActivity()        string[]
  step.run(`expire-${assessmentId}`)    → executeExpireAssessmentActivity({ assessmentId })
                                          one per id, in parallel (Promise.all); a step that
                                          exhausts its retries is caught → { outcome: Failed }
  step.sendEvent("freeze-expired")      → one batch, ids where freezeRequired,
                                          id `assessment-freeze-${assessmentId}`
  return { listedCount, expiredCount, failedCount }
```

- **Step ids use the assessment id, not the loop index** (`inngest.md`). A crash mid-run replays the memoized results and rebuilds the freeze batch identically.
- **`concurrency: { limit: 1 }`** stops a slow run from overlapping the next tick. Row locks would make the overlap safe anyway, but it would double the work.
- **A failing row does not block the others.** It is counted and appears in the next tick's list.
- **Activities** (`workers/activities/assessments/list-overdue-assessments.ts`, `expire-assessment.ts`) pass `now: new Date()` and wrap errors with the existing `toInngestError`.
- **Registered** in `workers/workflows/functions.ts`.

**Seams for `04` and `07`.** Outcomes only drive the freeze batch. No email depends on them, because a commit and an enqueue can't be atomic, so every owed email is re-derived from database state (README, Emails). Both PRs append steps after `freeze-expired` and change neither the services nor the decision tables above:

| PR | Appended steps | Selects |
|---|---|---|
| `04` | An initial-send sweep | `invited`, open (`now < expiresAt`), `firstSentAt IS NULL`, created more than `ASSESSMENT_INVITATION_SEND_SWEEP_DELAY` ago and within `ASSESSMENT_INVITATION_SEND_SWEEP_WINDOW` |
| `07` | Reminder and closure sweeps ("expiry before reminders"), enqueuing owed sends with time-bucketed ids to `04`'s send function | `invitationReminderSentAt` / `deadlineReminderSentAt` / `closureEmailSentAt` IS NULL, each against its own window. Closure email 4 when `status = expired` and `acceptedAt IS NULL`. Closure email 7 when `status = expired`, `acceptedAt` is set and `dueAt ≥ ASSESSMENT_DEADLINE_ENFORCED_FROM`. |

`07`'s send function stamps the relevant `*SentAt` column only after Resend accepts the send — the same send-then-stamp pattern `04` uses for `firstSentAt`. There is no claim step.

Because `07`'s steps run after the expiry fan-out in the same run, a row expired by this tick is picked up in the same tick. A row whose send fails before the stamp commits is still selected on a later tick, and the bucketed enqueue id only dedupes a replay within the same tick (`07` covers a send that is retried after failing).

---

## Candidate view

```ts
// Only the views reachable in 02. 04 adds VerifyEmail; 05 replaces
// AwaitingAcceptance with ConnectGithub, GithubImporting and ReadyToAccept.
/** The one screen the candidate assessment page renders. */
export enum CandidateAssessmentView {
  InvitationClosed = "invitation_closed",
  AwaitingAcceptance = "awaiting_acceptance",
  Provisioning = "provisioning",
  InProgress = "in_progress",
  DeadlinePassed = "deadline_passed",
  Submitted = "submitted",
  Completed = "completed",
  Declined = "declined",
  Cancelled = "cancelled",
}
```

`resolveCandidateAssessmentView({ assessment, invitation, now })` (`src/lib/helpers/assessments/resolve-candidate-assessment-view.ts`) is an exhaustive `switch` on status:

| Status | View |
|---|---|
| `invited` | clock `InvitationExpired` → `InvitationClosed`; else `AwaitingAcceptance` |
| `accepted` | clock `DeadlinePassed` → `DeadlinePassed`; else `Provisioning` |
| `in_progress` | clock `DeadlinePassed` → `DeadlinePassed`; else `InProgress` |
| `expired` | `acceptedAt === null` → `InvitationClosed`; else `DeadlinePassed` |
| `submitted`, `completed`, `declined`, `cancelled` | the same-named view |

`loadCandidateAssessment` adds `view`, `invitationExpiresAt: Date | null` and `displayTimeZone` (the invitation's zone, or `UTC`) to `AssessmentCandidateDetail`.

## Company actions

`resolveCompanyAssessmentActions(input: AssessmentClockInput) → CompanyAssessmentActions` (`src/lib/helpers/assessments/resolve-company-assessment-actions.ts`) resolves `clock = resolveAssessmentClock(input)` and returns `{ canCancel }`. `canCancel` is `resolveAssessmentTransition({ from: input.assessment.status, to: Cancelled }) !== null && clock === OnTime`. These are the same two checks `cancelAssessment` makes (clock guard, then the transition gate). It reproduces the README's Cancel column: yes for open `invited`, `accepted` / `in_progress` before `dueAt`, and `submitted`; no for expired-but-not-yet-swept and terminal rows. Taking the full clock input, rather than a precomputed `clock`, lets `04`'s `canResendInvitation` and `07`'s `canResendAccessLink` tell an open invitation from a legacy row with none by reading `input.invitation` themselves; both are added to the same type, computed from this one resolved clock.

`loadBusinessAssessment` adds `invitation: AssessmentInvitationView | null` (`{ expiresAt, timeZone }`), `displayTimeZone` and `actions`. `readAssessmentSummaries` makes one more query, invitations by `inArray(assessmentId, …)`, and adds `invitationExpiresAt` and `displayTimeZone` to `AssessmentSummary`.

---

## State handling

| Write | Guard | Transaction / lock | After commit | Idempotency / retry |
|---|---|---|---|---|
| Issue: insert `assessment` + `assessment_invitation`, stamp brief `firstIssuedAt` | Manager role; lead in workspace; pipeline `open`; brief `active`; profile has a user; `resolveInvitationDeadlines` (future, 1–30 days, `expiresAt ≤ dueAt`); partial unique index | One transaction; brief `FOR UPDATE` (existing). A concurrent insert of the same `(candidateProfileId, briefId)` waits on the index entry, then fails. | Nothing (`04` adds the invitation email) | Not idempotent by design. A double submit's second insert raises the unique violation, which becomes `AssessmentAlreadyOpenError`, caught outside the aborted transaction. |
| Accept: `invited → accepted`, `dueAt`, `disclosureVersion` | Visible to the user; status `invited`; clock ≠ `InvitationExpired`; GitHub linked; clock for the resolved `dueAt` ≠ `DeadlinePassed` | Assessment `FOR UPDATE` | Provision event `assessment-provision-${id}` (existing) | A second accept fails `expectedFrom` with `AssessmentInvalidTransitionError`. A send retry is deduped by id. |
| Decline: `invited → declined` | Visible; clock ≠ `InvitationExpired` | Assessment `FOR UPDATE` | — | A second decline fails `expectedFrom`. |
| Cancel: `* → cancelled` | Manager role; clock `OnTime`; transition legal | Assessment `FOR UPDATE` (workspace-scoped) | `assessment-freeze-${id}` when `isFreezeRequiredOnExit` (`accepted` or `in_progress`) | A second cancel fails `expectedFrom`. The freeze id dedupes resends. |
| Submit: `in_progress → submitted`, PR number | Pre-check (status, clock) before GitHub; PR open or merged; re-check status and clock | **New** transaction around the transition; assessment `FOR UPDATE` | Freeze + reconcile (existing ids) | The loser of a race with the cron fails `expectedFrom`. |
| Open workbench: insert `assessment_sandbox` | Environment `workbench`; status `in_progress`; clock ≠ `DeadlinePassed` | Existing claim transaction; assessment `FOR UPDATE` | Provider work (existing) | Unchanged (live-sandbox partial index) |
| Retry provisioning: clear `provisioningError`, re-send provision | Visible; status `accepted`; clock ≠ `DeadlinePassed` | Assessment `FOR UPDATE` (existing) | Provision event with a fresh retry id (existing) | Unchanged. Once the deadline has passed, a retry throws and sends nothing. |
| Mark in progress: `accepted → in_progress` | `resolveAssessmentStartOutcome` = `Started` | **New** transaction; `lockAssessmentById` `FOR UPDATE` | Workflow sends `assessment-freeze-${id}-provisioning-${event.id}` when `freezeRequired` | A replay after commit returns `AlreadyStarted` (no throw, no freeze). A replayed `Closed` re-sends the same id, which is deduped. |
| Expire: `invited/accepted/in_progress → expired` | `resolveAssessmentExpiry` re-checked on the locked row with a fresh `now` | One transaction per id; `lockAssessmentById` `FOR UPDATE`; cron `concurrency: 1` | Workflow batch `step.sendEvent` of `assessment-freeze-${id}` for `freezeRequired` | A retry after commit sees `AlreadyExpired` and re-reports `freezeRequired`, which is deduped. Races with accept, submit or cancel are serialised by the lock; the loser fails `expectedFrom` or re-check. |
| Freeze function config | — | `concurrency` per assessment, limit 1 (queue, not skip) | — | Every step is idempotent, so a queued second run is harmless. |

### Invariants established

| # | Invariant | Enforced by | Unit tests |
|---|---|---|---|
| 2 | Stored `expiresAt` / `dueAt` are on the hour in the invitation's zone | Issue writes only `resolveInvitationDeadlines` output. Accept writes only `resolveAcceptedDueAt`, which keeps a pinned value (already rounded) or rounds in the zone (`UTC` for legacy). Nothing else writes either column. | `round-up-to-zoned-hour` (on-hour input unchanged; +1 ms rounds up; `Asia/Kolkata`, `Asia/Kathmandu`; `America/New_York` spring-forward and fall-back); `resolve-invitation-deadlines`; `resolve-accepted-due-at` (unpinned across DST lands on the hour in zone) |
| 3 | Pinned `dueAt` ⇒ `expiresAt ≤ dueAt` | `resolveInvitationDeadlines` compares **after** rounding. Accept never rewrites a pinned date. | `resolve-invitation-deadlines` (equal after rounding passes; earlier throws; unrounded order differs from rounded) |
| 4 | `accepted` / `in_progress` ⇒ `dueAt` not null | The only edge into `accepted` is Accept, which writes a non-null `resolveAcceptedDueAt` result in the same `UPDATE`. `in_progress` is reachable only from `accepted`. | `resolve-accepted-due-at` (null pinned → derived); `resolve-assessment-transition` (the only edges into `accepted` / `in_progress`) |
| 5 | No action succeeds on `invited` past `expiresAt`, or on `accepted` / `in_progress` past `dueAt` | Clock guard under lock in accept, decline, cancel, submit, open workbench, retry provisioning and mark in progress. The Cancel button uses `resolveCompanyAssessmentActions`. | `is-deadline-passed` (`now == t` is passed); `resolve-assessment-clock` (boundary ±1 ms; no invitation → never `InvitationExpired`; `dueAt` before `ASSESSMENT_DEADLINE_ENFORCED_FROM` → never `DeadlinePassed`; `invited` ignores `dueAt`; terminal → `OnTime`); `resolve-company-assessment-actions` (every README Cancel row); `resolve-assessment-start-outcome` |
| 6 | Only the cron writes `expired` | `expireAssessment` is the only caller passing `to: AssessmentStatus.Expired`. Guards throw rather than write. | `resolve-assessment-expiry` (the decision). There is no pure test for "only caller"; Verification step 11 checks it by search until DB mocks exist. |
| 11 | Exit from `accepted` other than to `in_progress` ⇒ freeze event | Cancel and expiry call `isFreezeRequiredOnExit`. Provisioning's `freezeRequired` covers a close that raced it. Freeze queues rather than skips. | `is-freeze-required-on-exit` (every legal edge out of `accepted` except `in_progress` is true); `resolve-assessment-transition` (the out-edge set of `accepted`); `resolve-assessment-expiry`; `resolve-assessment-start-outcome` (`Closed` / `DeadlinePassed` → true) |
| 12 | At most one open assessment per profile per brief | Partial unique index `assessment_open_brief_candidate_idx`, translated to `AssessmentAlreadyOpenError` | None pure; Verification steps 4–5 (service test once DB mocks exist) |

---

## Schema changes

```ts
export const assessmentInvitationResolutionEnum = pgEnum(
  "assessment_invitation_resolution",
  ["lead"],
);

// Facts about how an assessment was offered, one row per assessment. No status:
// an invitation is open exactly when its assessment is invited and unexpired.
export const assessmentInvitation = pgTable("assessment_invitation", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  assessmentId: text("assessment_id")
    .notNull()
    .unique()
    .references(() => assessment.id, { onDelete: "cascade" }),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  // Normalised (trimmed, lowercased): Better Auth lowercases on every lookup.
  recipientEmail: text("recipient_email").notNull(),
  resolution: assessmentInvitationResolutionEnum("resolution").notNull(),
  // The sender's IANA zone; every deadline is rounded to the hour in it.
  timeZone: text("time_zone").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});
```

Add to `assessment`'s index list (precedent: `assessment_sandbox_live_idx`):

```ts
// One open copy of a brief per candidate across every pipeline of the
// workspace; a closed one frees the slot, so retakes stay possible.
uniqueIndex("assessment_open_brief_candidate_idx")
  .on(table.candidateProfileId, table.briefId)
  .where(sql`status in ('invited', 'accepted', 'in_progress', 'submitted')`),
```

- `src/lib/enums/assessments.ts`: `AssessmentInvitationResolution { Lead = "lead" }`, with the "Mirrors the `assessment_invitation_resolution` pgEnum" comment. `AssessmentClockState`, `CandidateAssessmentView`, `AssessmentStartOutcome` and `AssessmentExpiryOutcome` are TS-only.
- `src/server/db/types.ts`: `AssessmentInvitation`.
- No new index on `expires_at`. The invited branch of the cron walks `assessment_due_status_idx`'s `status` prefix and joins on the unique `assessment_id`.

> After editing `schema.ts`, tell the user to merge `origin/main`, run `bun run db:generate` (one table, one enum, one partial unique index), and **before** `bun run db:migrate` run the duplicate check in Open questions. Existing duplicate open assessments would make the index creation fail.

---

## UI

### Company

**`issue-assessment-form.tsx`**:

```text
Issue an assessment
  Brief                     [select]                         (unchanged)
  Invitation expires by     [datetime-local, required]       min now+1d · max now+30d
                            Expires Tue, Sep 19, 5:00 PM PDT ← roundUpToZonedHour preview
  Due date (optional)       [datetime-local]                 min = the expiry value
                            Due Fri, Sep 26, 11:00 AM PDT    ← preview when set
  Times are in America/Los_Angeles
                                              [Issue assessment]
```

- The default (`now + ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS`) is filled in the dialog's `onOpenChange(true)` handler. That avoids a server-rendered clock and an effect.
- The zone comes from `useLocalTimeZone()`. Submit stays disabled while it is `null`, and the handler sends it as `timeZone`.
- The previews use `formatDateTime` in that zone. The server is authoritative, and its typed errors show in the existing `Alert`.

**`assessment-card.tsx`** (lead page) and **the `assessment-detail-panel.tsx` Timeline card** show:

- `Invitation expires {formatDateTime(invitationExpiresAt, displayTimeZone)}` while `invited`.
- `Due {formatDateTime(dueAt, displayTimeZone)}`, replacing `formatCalendarDate`.

For example, "Invitation expires Tue, Sep 19, 5:00 PM PDT". Both are server components with a fixed zone, so there is no hydration mismatch. The Cancel button renders on `isManager && detail.actions.canCancel` instead of `!isTerminal`.

### Candidate

`candidate-assessment-panel.tsx` switches on `detail.view` and renders one component per value:

| View | Component |
|---|---|
| `AwaitingAcceptance` | `assessment-acceptance.tsx` (existing GitHub-linked branch unchanged), plus a line "Invitation expires …" and, when pinned, "Due …" |
| `Provisioning`, `InProgress`, `Submitted`, `Completed` | `assessment-progress.tsx`, which takes `view` and branches on it instead of `status`: awaiting repository ⇔ `Provisioning`; workbench button and submit form ⇔ `InProgress` |
| `InvitationClosed`, `DeadlinePassed`, `Declined`, `Cancelled` | **new** `assessment-closed.tsx`: title and one sentence per view (e.g. "This invitation expired Tue, Sep 19, 5:00 PM PDT. Ask {workspace} for a new one."), plus the repository link when one exists (read access remains) |

Phosphor icons, semantic tokens and `cursor-pointer` throughout. No new shadcn installs.

---

## Files added / changed

| Path | Change |
|---|---|
| `package.json`, `bun.lock` | `date-fns`, `@date-fns/tz` (approved) |
| `src/server/db/schema.ts` | `assessment_invitation_resolution` enum, `assessment_invitation`, `assessment_open_brief_candidate_idx` |
| `src/server/db/types.ts` | `AssessmentInvitation` |
| `src/lib/enums/assessments.ts` | `AssessmentInvitationResolution`; TS-only `AssessmentClockState`, `CandidateAssessmentView`, `AssessmentStartOutcome`, `AssessmentExpiryOutcome` |
| `src/lib/types/assessments.ts` | `AssessmentLifecycleFacts`, `AssessmentInvitationFacts`, `AssessmentClockInput` (replaces `AssessmentOverdueInput`), `InvitationDeadlines`, `AssessmentStartResult`, `AssessmentExpiryDecision`, `AssessmentExpiryResult`, `CompanyAssessmentActions`, `AssessmentInvitationView`; `view` / `invitationExpiresAt` / `displayTimeZone` on `AssessmentCandidateDetail`; `invitation` / `displayTimeZone` / `actions` on `AssessmentBusinessDetail`; `invitationExpiresAt` / `displayTimeZone` on `AssessmentSummary` |
| `src/lib/errors/assessments.ts` | `AssessmentAlreadyOpenError`, `AssessmentInvitationExpiredError`, `AssessmentDeadlinePassedError`, `AssessmentRecipientNotFoundError`, `AssessmentInvitationExpiryInvalidError`, `AssessmentDueBeforeInvitationExpiryError` |
| `src/lib/constants/assessments.ts` | The constants table above |
| `src/lib/schemas.ts` | `timeZoneSchema`; `issueAssessmentSchema` gains `invitationExpiresAt`, `timeZone` |
| `src/lib/helpers/common/is-valid-time-zone.ts` | **new**: pure, tested |
| `src/lib/helpers/auth/normalize-email-address.ts` | **new** unless `03` merged first (same path and export as `03`) |
| `src/lib/helpers/assessments/round-up-to-zoned-hour.ts`, `is-deadline-passed.ts`, `is-deadline-enforced.ts`, `resolve-assessment-clock.ts`, `resolve-invitation-deadlines.ts`, `resolve-accepted-due-at.ts`, `is-freeze-required-on-exit.ts`, `resolve-assessment-start-outcome.ts`, `resolve-assessment-expiry.ts`, `resolve-candidate-assessment-view.ts`, `resolve-company-assessment-actions.ts` | **new**: pure, tested |
| `src/lib/helpers/assessments/resolve-assessment-transition.ts` | `invited → expired`, `accepted → expired` |
| `src/lib/helpers/assessments/is-assessment-overdue.ts` | **deleted** |
| `src/server/services/assessments/helpers.ts` | `lockAssessmentById`, `findAssessmentInvitation`, `readAssessmentClock`; `readAssessmentSummaries` reads invitations and uses the clock |
| `src/server/services/assessments/issue-assessment.ts` | Deadlines, pipeline-open guard, recipient, invitation insert, unique-violation translation |
| `src/server/services/assessments/accept-assessment.ts` | Invitation-expiry guard, `resolveAcceptedDueAt`, deadline guard |
| `src/server/services/assessments/decline-assessment.ts` | Invitation-expiry guard |
| `src/server/services/assessments/cancel-assessment.ts` | Clock guard; freeze via `isFreezeRequiredOnExit` |
| `src/server/services/assessments/submit-assessment.ts` | Pre-check, locked transaction, re-check |
| `src/server/services/assessments/retry-assessment-provisioning.ts` | Deadline guard under the existing lock |
| `src/server/services/assessments/mark-assessment-in-progress.ts`, `list-overdue-assessments.ts`, `expire-assessment.ts` | **new** |
| `src/server/services/assessments/load-assessment.ts`, `list-candidate-assessments.ts` | Clock instead of `isAssessmentOverdue`; invitation, view, actions, display zone |
| `src/server/services/workbench/open-workbench.ts` | Deadline guard in the claim transaction |
| `workers/activities/assessments/mark-assessment-in-progress.ts` | Calls the service; returns `AssessmentStartResult` |
| `workers/activities/assessments/list-overdue-assessments.ts`, `expire-assessment.ts` | **new** |
| `workers/workflows/assessments/provision-repository.ts` | `freeze-closed-assessment` send |
| `workers/workflows/assessments/freeze-repository.ts` | `singleton` → per-assessment `concurrency` limit 1; header comment |
| `workers/workflows/assessments/expire-overdue-assessments.ts` | **new** |
| `workers/workflows/functions.ts` | Register `expireOverdueAssessmentsFunction` |
| `src/app/org/[orgSlug]/actions.ts` | `issueLeadAssessment` passes `invitationExpiresAt`, `timeZone` |
| `src/app/org/[orgSlug]/leads/[leadId]/components/issue-assessment-form.tsx` | Expiry field, zone, previews |
| `src/app/org/[orgSlug]/leads/[leadId]/components/assessment-card.tsx` | Expiry and due times in zone |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-panel.tsx` | Times in zone; Cancel on `actions.canCancel` |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/candidate-assessment-panel.tsx` | Switch on `view` |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-acceptance.tsx`, `assessment-progress.tsx` | Expiry line; branch on `view` |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-closed.tsx` | **new** |
| `tests/unit/assessments/` | `resolve-assessment-transition` (edit); new: `round-up-to-zoned-hour`, `is-deadline-passed`, `is-deadline-enforced` (`dueAt` equal to the date → true, 1 ms earlier → false), `resolve-assessment-clock`, `resolve-invitation-deadlines`, `resolve-accepted-due-at`, `is-freeze-required-on-exit`, `resolve-assessment-start-outcome`, `resolve-assessment-expiry`, `resolve-candidate-assessment-view`, `resolve-company-assessment-actions`, `assessment-invitation-schemas` |
| `tests/unit/common/is-valid-time-zone.test.ts`, `tests/unit/auth/normalize-email-address.test.ts` | **new** (the latter shared with `03`) |

---

## Key decisions

**One clock resolver, one comparison.** Every guard, the cron's re-check, the candidate view and the company actions go through `resolveAssessmentClock`. So the "passed" rule, the legacy rule and the enforcement date each exist once, and the UI cannot offer what a service refuses.

**Guards throw; the cron writes.** A timed-out action writes nothing. `expired` has one writer, and `acceptedAt` records whether the expiry was of the invitation or of the deadline.

**Rounding is server policy.** The browser sends raw instants and a zone. `resolveInvitationDeadlines` rounds, range-checks and orders on the server. The form's preview uses the same pure helper, so what the sender sees is what gets stored.

**Calendar days in the zone at Accept.** `addDays` on a `TZDate` keeps "due at 5:00 PM" at 5:00 PM across DST, where multiplying by 24 hours would not.

**The partial unique index is the duplicate guard.** A pre-read would race. The index makes the second concurrent send fail and be translated.

**Provisioning reports an outcome instead of throwing.** A closed assessment is an expected result of the race, not a failure. Returning `{ outcome, freezeRequired }` lets the workflow send the freeze as orchestration, keeps `onFailure` for real failures, and keeps the decision in a tested pure helper.

**A distinct freeze id for provisioning, and a queue rather than a skip.** A stable id bounds how often a freeze is enqueued, and per-assessment concurrency bounds how many run at once. The race needs a second freeze to run after the first, so neither the dedupe nor the singleton may swallow it.

**The cron decides per row inside a memoized step and sends freezes as one batch step.** Outcomes survive replays, and a retry after commit re-reports `freezeRequired` instead of losing the freeze. Emails never read outcomes. `04` and `07` append sweep steps that re-derive what is owed from database state and send-then-stamp it.

---

## Rejected alternatives

- **A status column on `assessment_invitation`.** It would be a second lifecycle that can drift (README, Where state lives).
- **Writing `expired` from the action whose guard failed.** That gives several writers of one state, each needing freeze and, later, closure-email plumbing.
- **A per-assessment Inngest `step.sleepUntil(dueAt)` timer.** It means one long-lived run per assessment, cancelling and rescheduling on every change, and silent loss if a run is cancelled. A 5-minute sweep plus hour rounding is simpler and self-healing.
- **Reusing `assessment-freeze-${id}` from provisioning.** Inngest drops it for 24 hours when the cancel's no-op freeze already used that id. See the race table.
- **Keeping `singleton: skip` on freeze.** A workbench freeze sleeps 15 minutes, which silently drops the one freeze that finds the repository.
- **One activity sweeping every overdue row** (the `terminateEndedSandboxes` shape). A failure after a commit loses the freeze send, and one failing row fails the whole sweep.
- **Rounding in the browser.** Untrusted input, and `04`'s email form would need to repeat it.
- **Checking `expiresAt ≤ dueAt` before rounding.** Two values in the same hour can be out of order raw and equal once rounded (README: "if set, rounded, and …").
- **Keeping `isAssessmentOverdue` as a wrapper over the clock.** It would only forward the call, and its strict `<` and in-progress-only scope contradict the time rules.

---

## Verification

1. `bun run check` passes. `db:generate` emits one table, one enum and one partial unique index.
2. Unit tests: every file listed under Files, including the DST, half-hour-zone and boundary (`now == t`) cases and every README Cancel row.
3. Ask the user to start the stack. Open **Issue assessment** on a lead: the expiry field defaults to 7 days, the previews show hour-rounded times in the browser zone, and the row stores `time_zone`, a rounded `expires_at`, the normalised `recipient_email` and `resolution = lead`.
4. Issue the same brief to the same candidate again, from the same lead and from another pipeline's lead: both return `AssessmentAlreadyOpenError`. Cancel the first, then issue again: it succeeds.
5. Double-click Issue: exactly one assessment exists.
6. Try an expiry below 1 day, above 30 days, and a due date before the expiry. Each returns its typed error and writes nothing. Issue to a lead whose profile has no user and get `AssessmentRecipientNotFoundError`. Issue on a closed pipeline and get `PipelineClosedError`.
7. Set `expires_at` in the past on an invited assessment:
   - The candidate page shows `InvitationClosed`.
   - Accept and Decline return `AssessmentInvitationExpiredError`.
   - Cancel is hidden, and the service refuses it.
   - Invoke `assessments-expire-overdue` from the Inngest dashboard: the row becomes `expired` with `closed_at` set and `accepted_at` null, and no freeze is sent.
8. Accept an open invitation with no pinned date. `due_at` is `accepted_at + deadlineDays`, rounded up to the hour in the invitation zone.
9. Set `due_at` in the past on an `in_progress` assessment:
   - The page shows `DeadlinePassed`.
   - Submit and Open workbench return `AssessmentDeadlinePassedError`. So does Retry provisioning on an `accepted` row past `due_at`.
   - The cron run writes `expired` and sends `assessment-freeze-<id>`. The collaborator becomes `pull` and the sandbox terminates.
   - Replaying the expire step shows `AlreadyExpired` and no second freeze run.
10. Set `due_at` before `ASSESSMENT_DEADLINE_ENFORCED_FROM` on an `in_progress` row. The cron ignores it, and the page shows `InProgress`.
11. Search for `to: AssessmentStatus.Expired`: it matches only `expire-assessment.ts`.
12. **Provisioning race.** Accept, then cancel while the provisioning run is between `create-repository` and `mark-in-progress` (pause it in the dev server).
    - The cancel sends `assessment-freeze-<id>`, which runs as a no-op.
    - Provisioning's last step returns `Closed` and sends `assessment-freeze-<id>-provisioning-<eventId>`.
    - A second freeze run queues, then downgrades the candidate to `pull`.
    - The provisioning run completes without `provisioningError`.
13. Cancel an `accepted` assessment with no race and confirm a freeze run starts.
14. Company pages show "Invitation expires …" and "Due …" in the invitation's zone. Legacy assessments show UTC.

---

## Open questions

- **Existing duplicate open assessments block the migration.** Today's `issueAssessment` allows them. *Proposed:* before `db:migrate`, the user runs `select candidate_profile_id, brief_id, count(*) from assessment where status in ('invited','accepted','in_progress','submitted') group by 1, 2 having count(*) > 1;` and cancels the extras from the UI.
- **Workbench-internal actions are not time-guarded in `02`** (worktrees, agent sessions, telemetry ingest). *Proposed:* leave them to the freeze, which terminates the sandbox within one cron tick.
- **`normalizeEmailAddress` ownership.** `03` defines `src/lib/helpers/auth/normalize-email-address.ts`, and `02` needs it for `recipientEmail`. The two PRs run in parallel. *Proposed:* whichever merges first adds the file with `03`'s name and test; the other rebases onto it.
- **How the 1-day minimum is measured.** Against the rounded expiry and the server clock. A picker set exactly to `now + 1 day` on an exact hour can fail by seconds. *Proposed:* accept; the input's `min` attribute prevents it in practice.
- **Unscoped `isUniqueViolation`.** It does not check the constraint name. *Proposed:* accept for `02`, because only the partial index can fire in that transaction. Scope it by name if `04`'s guest transaction adds another unique write. (`04`'s only other unique write, the lead insert, runs in a savepoint and handles its violation there, so the outer catch still sees only the partial index.)
- **A legacy `invited` assessment with no invitation row** never expires, and with a pinned past `dueAt` after the enforcement date it cannot be accepted. *Proposed:* accept (README: legacy rows have no invitation expiry); the company can cancel it.
- **Provisioning still creates a repository for an assessment closed before `load-context` ran.** The closing freeze makes it read-only. *Proposed:* leave. Short-circuiting provisioning is not needed for correctness, and the repository belongs to the company.
