# 02 — Invitation Record and Deadlines

## Goal

Give every new assessment an `assessment_invitation` row, make both deadlines real, and close the gaps in the lifecycle that deadlines expose. The company's existing **Issue assessment** dialog on the lead page gains a required invitation expiry and sends the browser's time zone. Both deadlines are rounded up to the hour in that zone. Accept, decline and submit are judged at the instant the server received the request. Cancel, open workbench, retry provisioning and provisioning's last step refuse to act once the relevant time has passed. Timed work is a **deadline job**: an Inngest event with a future `ts`, sent inside the transaction that commits the deadline. At its time, a handler locks the assessment and acts only if the row still matches the deadline the job was scheduled for. Actions that close an invitation or a deadline send a best-effort cancel event after commit, which saves runs but is never needed for correctness. The expiry handlers are the only writers of `expired`. Pushes stop at `dueAt`. Every exit from `accepted` freezes the repository, including the one that races provisioning. One open assessment per candidate profile per brief is enforced by a partial unique index. The candidate page renders from one pure resolver, `resolveCandidateAssessmentView`, and refreshes itself when its next deadline passes.

This PR sends no email, issues no magic link and has no invite-by-email form. The lifecycle is complete and correct without them. `04` adds the brief-page invite form and the invitation email, and `07` adds reminders and closure emails. Both schedule their sends the same way and build on the services defined here.

## Depends on

Nothing in this series (README PR index). It builds on existing code:

- `issueAssessment`, `acceptAssessment`, `declineAssessment`, `cancelAssessment`, `submitAssessment` and `transitionAssessment` (`src/server/services/assessments/`).
- `lockAssessmentForCandidate` / `lockAssessmentForOrganization` (`helpers.ts`).
- `resolveAssessmentTransition` (`src/lib/helpers/assessments/`).
- `openWorkbench` (`src/server/services/workbench/open-workbench.ts`) and `loadWorkbench` (`load-workbench.ts`).
- `createAuthenticatedAction` (`src/server/action-helpers.ts`) and the candidate actions in `src/app/dashboard/actions.ts`.
- The provisioning and freeze workflows (`workers/workflows/assessments/`), and the Inngest client and event map (`workers/workflows/inngest-client.ts`, re-exported by `src/server/inngest.ts`).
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

**Legacy assessments** are those issued before this PR. They have no invitation row, so they have no invitation expiry. Readers treat a missing row as "no expiry, zone `UTC`" (`ASSESSMENT_LEGACY_TIME_ZONE`). There is no invitation backfill.

---

## Time rules

These pure helpers live in `src/lib/helpers/assessments/` and have unit tests. Every service, every deadline-job handler and every resolver use them. Nothing compares deadlines inline.

| Helper | Rule |
|---|---|
| `round-up-to-zoned-hour.ts` — `roundUpToZonedHour({ instant, timeZone })` | Floors to the hour **in the zone** (`startOfHour` on a `TZDate`). Returns `instant` unchanged when already on that hour, otherwise floor + 1 hour. Handles half- and quarter-hour offsets (`Asia/Kolkata`, `Asia/Kathmandu`) and DST gaps and overlaps. |
| `is-deadline-passed.ts` — `isDeadlinePassed({ deadline, now })` | `now.getTime() >= deadline.getTime()`. The one "passed" comparison. |
| `is-deadline-enforced.ts` — `isDeadlineEnforced({ dueAt })` | `dueAt.getTime() >= ASSESSMENT_DEADLINE_ENFORCED_FROM.getTime()`. The one reader of the enforcement date; `resolveAssessmentClock`, `resolveDeadlineJobsOnEntry`, `resolveSubmitClaim`, the backfill and `07`'s "Deadline passed" rule use it. |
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

- `AssessmentLifecycleFacts` is `{ status, dueAt, acceptedAt, submitRequestedAt }`.
- `AssessmentInvitationFacts` is `{ expiresAt }`.

The candidate-view resolver takes `CandidateAssessmentViewInput`, an extension point defined here as `AssessmentClockInput & { … }`: in `02` it adds nothing, `04` adds `user: CandidateViewUser` (`{ emailVerified }`) and `resolution`, and `05` adds `githubReadiness` and `isStalled`. Each PR widens the type in `src/lib/types/assessments.ts`; the clock input stays unchanged.

`ASSESSMENT_DEADLINE_ENFORCED_FROM` is a `Date` constant in `src/lib/constants/assessments.ts`, set to **00:00 UTC on the day after `02` deploys**. The value is written into the constant in the PR before merge. It must not be earlier than the deploy instant, or deadlines that passed between midnight and the deploy would be backfilled as already due and expire at once. It is read **only** by `isDeadlineEnforced` (the backfill's SQL filter mirrors it to pick rows), so no caller can forget it.

`isAssessmentOverdue` compares with `<`, covers `in_progress` only and ignores the enforcement date. That breaks "passed means `now ≥ t`", so it is **deleted**. Its four call sites use `resolveAssessmentClock(…) === AssessmentClockState.DeadlinePassed`:

- `readAssessmentSummaries` in `helpers.ts`
- `list-candidate-assessments.ts`
- both loaders in `load-assessment.ts`

`AssessmentOverdueInput` is replaced by `AssessmentClockInput`.

A server-side helper in `src/server/services/assessments/helpers.ts`, `readAssessmentClock({ row, now, database })`, loads the invitation row with `findAssessmentInvitation`, maps `row.status` through `toAssessmentStatus` and calls the resolver. Every guard below uses it on the row it has locked.

### Timing constants

`src/lib/constants/assessments.ts`:

| Constant | Value | Meaning |
|---|---|---|
| `ASSESSMENT_DEADLINE_GRACE_MS` | 2 minutes | Delay between a deadline and the handler that writes `expired`. Must exceed the longest candidate request. |
| `ASSESSMENT_CANDIDATE_ACTION_MAX_DURATION_SECONDS` | `60` | Mirrors the `maxDuration` literal on the candidate assessment page segment |
| `ASSESSMENT_SUBMIT_CLAIM_TTL_MS` | 15 minutes | How long after a pre-deadline submit request a retry may still finish |
| `ASSESSMENT_SUBMIT_PULL_REQUEST_TIMEOUT_MS` | 20 seconds | Abort signal on the pull-request read, below `maxDuration` |
| `ASSESSMENT_DEADLINE_JOB_RETRIES` | `20` | Retries for every deadline-job function (the SDK maximum) |
| `ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS` | 10 minutes | How long after an event's `ts` a handler treats "assessment not found" as an uncommitted transaction and retries. Must exceed the maximum duration of any request that sends inside a transaction. |
| `ASSESSMENT_DEADLINE_ENFORCED_FROM` | 00:00 UTC on the day after `02` deploys | |
| `ASSESSMENT_LEGACY_TIME_ZONE` | `"UTC"` | |
| `ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS` / `_MIN_` / `_MAX_` | `7` / `1` / `30` | |

`src/lib/constants/inngest.ts` (**new**):

| Constant | Value | Meaning |
|---|---|---|
| `INNGEST_MAX_EVENT_DELAY_MS` | 7 days | The free plan's cap on an event's future `ts` and on `step.sleepUntil`. The JSDoc names the plan; a paid plan (1 year) removes hops. |
| `INNGEST_EVENT_DELAY_SAFETY_MARGIN_MS` | 1 hour | Kept below the cap, so the hop step `H = INNGEST_MAX_EVENT_DELAY_MS − margin` (6 days 23 hours) is never rejected |
| `INNGEST_MIN_EVENT_HOP_MS` | 1 minute | A next wake closer than this sleeps in the run instead of sending another event |

`tests/unit/assessments/assessment-timing-constants.test.ts` asserts `ASSESSMENT_DEADLINE_GRACE_MS > ASSESSMENT_CANDIDATE_ACTION_MAX_DURATION_SECONDS * 1000`, `ASSESSMENT_SUBMIT_PULL_REQUEST_TIMEOUT_MS < ASSESSMENT_CANDIDATE_ACTION_MAX_DURATION_SECONDS * 1000`, `ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS > ASSESSMENT_CANDIDATE_ACTION_MAX_DURATION_SECONDS * 1000` (the test every PR's pre-commit handling relies on), and `INNGEST_MIN_EVENT_HOP_MS < INNGEST_EVENT_DELAY_SAFETY_MARGIN_MS < INNGEST_MAX_EVENT_DELAY_MS`. The grace constant's JSDoc names the page file whose `maxDuration` literal it mirrors.

---

## What enforces a deadline, and when

Guards and views compare the stored `expiresAt` / `dueAt` with a clock through `resolveAssessmentClock`. They flip at the exact instant, whatever `assessment.status` says. The `expired` status write lags by the grace period plus any delivery delay, and nothing user-facing may depend on it.

| Effect | Enforced by | When |
|---|---|---|
| Accept and Decline refused | Guard on `requestedAt` under the assessment lock | `requestedAt ≥ expiresAt`, judged at receipt |
| Submit refused | `resolveSubmitClaim` on `requestedAt` | `requestedAt ≥ dueAt` with no claim, or `≥ submitRequestedAt + ASSESSMENT_SUBMIT_CLAIM_TTL_MS` with one |
| Open workbench, retry provisioning, Cancel, mark in progress refused | Clock at execution | Exactly at `expiresAt` / `dueAt` |
| Candidate page, workbench, company pages show the closed state | Clock at render; `RefreshAtInstant` re-renders an open page | At the deadline; an open page within a second |
| Push access removed, sandbox terminated | Deadline freeze job, a delayed event with `ts: dueAt`, sends the freeze | At `dueAt` |
| `status = expired`, `closedAt` | Invitation expiry / deadline expiry job | Deadline + grace (+ a submit claim hold), plus any delivery delay |
| Status-filtered SQL reads and the partial unique index | `assessment.status` | When `expired` is written |

Push access is the one effect that needs a job at the deadline itself. Inngest stores the event and calls the handler at `ts`, so no poll or sweep sets how late it runs.

**Reads that filter on status lag.** A list or count that buckets by `assessment.status` shows `in_progress` until the deadline expiry job runs, normally at `dueAt + grace`. Where closed-ness is shown to a user, readers derive it from the clock, as `readAssessmentSummaries` already does for overdue. The partial unique index still counts the row as open for that window, so re-issuing the same brief is refused until the job runs (Open questions).

---

## The deadline pipeline

This section shows the pipeline end to end. The mechanics (payloads, ids, hops, the decision table, recovery) are in Deadline jobs.

### One job's life

```text
server action ── captures requestedAt (Accept, Decline, Submit)
     │
     ▼
Postgres transaction
  lock row FOR UPDATE ─► guard ─► write ─► send deadline job (last, before COMMIT)
     │                                          │
     │ COMMIT                                   ▼
     │                                    Inngest stores the delayed event (ts = wake)
     ▼                                          │
after COMMIT (optional, best effort)            │
  close event ─────────── cancelOn ───────────► pending run cancelled
                                                │ (not cancelled)
                                                ▼
                                   at ts: handler locks the row, reads now(),
                                   compares status and deadline with deadlineAt
                                                │
            ┌──────────────────┬────────────────┼──────────────────────────────┐
            ▼                  ▼                ▼                              ▼
         Stale           Hop / Waiting     Held (claim)                       Act
     no-op; chain ends   re-send the job   sleep until            write expired and/or send
                         at the next wake, claim+TTL+grace,       assessment/repository.freeze
                         or sleep in run   then decide again                   │
                                                                               ▼
                                                               freeze function: revoke push,
                                                               terminate sandbox; workbench:
                                                               sleep 15 min, final rollup
```

### Timeline of an accepted assessment

Not to scale; grace is 2 minutes and the claim TTL 15 minutes.

```text
issue                accept               expiresAt  +2m
  ├── invitation open ──┼ · · · · · · · · · · ┤       ✕  invitation expiry job (sent at issue),
  │                     │                                cancelled by Accept's invitation.closed
  │                     │
  │                     ├──────────────── working time ────────────────┤ dueAt    +2m         claim+15m+2m
  │                     │                                              ●        ●              ●
  │                     │  deadline freeze and deadline expiry         │        │              │
  │                     │  jobs sent in the accept transaction   freeze job:   expiry job:    expiry job
  │                     │                                        revoke push   no live claim  after the hold:
  │                     │                                                      → expire +     expire + freeze
  │                     │                                                      freeze; live
  │                     │                                                      claim → Held
```

On the free plan, any job more than about 6 days 23 hours away wakes once partway (a hop), re-verifies and sends itself again for the rest.

### Triggers

| Action | Sent inside the transaction (last; must succeed) | Sent after commit (a lost send is harmless) |
|---|---|---|
| Issue | One send: `assessment/invitation.expire` at `expiresAt + grace`; `04`'s first invitation send (`ts: now`); `07`'s `assessment/invitation.remind` when its window holds | — |
| Accept (judged at `requestedAt`) | One send: `assessment/deadline.freeze` at `dueAt` and `assessment/deadline.expire` at `dueAt + grace`, when enforced; `07`'s `assessment/deadline.remind` when its window holds | `assessment/invitation.closed`; provision event (existing) |
| Decline | — | `assessment/invitation.closed` |
| Cancel from `invited` | — | `assessment/invitation.closed` |
| Cancel from `accepted` / `in_progress` | — | `assessment/deadline.closed`; `assessment/repository.freeze` |
| Submit claim (own transaction, before GitHub) | none (writes `submitRequestedAt`) | — |
| Submit finalize | — | `assessment/deadline.closed`; freeze, reconcile, prompt score (existing) |
| Provisioning's last step | — | Freeze with the `-provisioning-<eventId>` id when the assessment closed or its deadline passed |
| `06` transfer cancelling a duplicate copy | — | `assessment/invitation.closed` (`06` adds this) |

Scheduling a job is atomic with its state change because a lost job is a bug; cancelling happens after commit because a lost cancel only costs a wake that returns `Stale`.

### Handler outcomes

The decision table in Deadline jobs is the source of truth for row order. This table shows which of `02`'s jobs can reach which outcome; `07`'s reminder kinds reach `NotCommitted`, `Stale`, `Waiting`, `Hop` and `ReminderDue`.

| Outcome | When | Effect | Invitation expiry | Deadline freeze | Deadline expiry |
|---|---|---|---|---|---|
| `AlreadyApplied` | A step replayed after its expiry committed | Re-reports `freezeRequired` (and `07`'s closure email) | yes | — | yes |
| `NotCommitted` | The row isn't visible yet, within `ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS` of `ts` | Throws a retriable error; Inngest retries | yes | yes | yes |
| `Stale` | The row no longer matches status and `deadlineAt` | None; the chain ends | yes | yes | yes |
| `Waiting` | The next wake is less than `INNGEST_MIN_EVENT_HOP_MS` away | Sleeps in the run, decides again | yes | yes | yes |
| `Hop` | The target is further than the next wake | Sends the same job for the next wake | yes | yes | yes |
| `InvitationExpired` | `invited`, target reached | `invited → expired` | yes | — | — |
| `Frozen` | `accepted` / `in_progress`, `dueAt` reached | Sends the freeze; status unchanged | — | yes | — |
| `Held` | `in_progress`, target reached, live submit claim | Sleeps until `claim + TTL + grace`, decides again | — | — | yes |
| `DeadlineExpired` | `accepted` / `in_progress`, target reached, no live claim | `→ expired`; sends the freeze (and `07`'s closure email) | — | — | yes |
| `ReminderDue` (`07`) | A reminder kind reached `deadline − 24h` on a matching row | Sets `reminderEmailKind`; the run sends the email event | — | — | — (reminder kinds only) |

Every job function has `retries: 20`, `concurrency` 1 per assessment, `cancelOn` its close event, and an `onFailure` that logs. The freeze function (`assessment/repository.freeze`) has five senders: the deadline freeze job; the deadline expiry job (effective only when the freeze job didn't run, since the shared id is dropped otherwise); Cancel; Submit; and provisioning.

### What never waits on the pipeline

The rows of What enforces a deadline, and when, split in two:

- **Never waits:** Accept, Decline and Submit refusals (judged at `requestedAt`); the clock guards on Cancel, open workbench, retry provisioning and mark in progress; the candidate, workbench and company views, including an open tab's refresh.
- **Depends on a job running:** push revocation and sandbox termination at `dueAt`; the `expired` write and `closedAt`; status-filtered reads and the partial unique index; `07`'s emails. When jobs are late (an outage, an exhausted quota), only these wait, and `--stuck` recovers them (Deadline jobs).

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
   7. **Last, before the callback returns:** one `sendAssessmentEventsInTransaction` with the composed events: `buildDeadlineJobEvent` for each of `resolveDeadlineJobsOnEntry({ status: Invited, invitationExpiresAt: deadlines.expiresAt, dueAt: deadlines.dueAt })` (in `02`, the invitation expiry job; `07` adds its reminder facts to the input and the invitation reminder to the output), plus `04`'s `Issued` send event. A failed send throws and rolls the issue back (Sending inside the transaction).
4. The `try/catch` wraps the whole `database.transaction` call, as in `create-lead.ts`. Postgres aborts a transaction on a constraint violation, so the translation must happen outside it. `isUniqueViolation(error)` → `AssessmentAlreadyOpenError`. A unique violation fails the insert before the send is reached, so no job is sent for a refused issue.

Only the partial index can raise a unique violation in this transaction: the invitation's `assessmentId` is a fresh id. So the existing unscoped `isUniqueViolation` is sufficient (Open questions).

---

## Transitions

`resolveAssessmentTransition` gains two edges. The pgEnum already has `expired`.

```ts
[AssessmentStatus.Invited]:  [Accepted, Declined, Cancelled, Expired],
[AssessmentStatus.Accepted]: [InProgress, Cancelled, Expired],
```

`LEGAL_EDGES` in `resolve-assessment-transition.test.ts` gains `[Invited, Expired]` and `[Accepted, Expired]`. The existing "every other pair is illegal" test then covers the rest.

`is-freeze-required-on-exit.ts` — `isFreezeRequiredOnExit({ from, to })` returns true when `from ∈ {accepted, in_progress}` and `to ∈ {cancelled, expired}`. Both `cancelAssessment` and the deadline-job decision call it. Submit keeps its own unconditional freeze.

`TransitionAssessmentInput` gains `milestoneAt?: Date`, defaulting to `new Date()`. Accept passes `requestedAt` and Submit passes the judged submit instant, so the stamped milestone is the instant the decision was judged at. `transitionAssessment` does not touch jobs. The services that close an invitation or a deadline send a close event after commit to cancel pending runs, and a job that still runs finds its row no longer matches and does nothing (Deadline jobs).

---

## Time guards

Each guard runs inside the transaction that writes, on the row already locked `FOR UPDATE`. A failing guard throws and writes nothing. The page already shows the closed view from the clock, and the expiry job writes `expired` after the grace period.

### Candidate decisions are judged at receipt

`createAuthenticatedAction`'s handler gains `receivedAt: Date`, captured as the wrapper's first line, before `getUser()` and schema parsing. `acceptAssessmentInvitation`, `declineAssessmentInvitation` and `submitAssessmentWork` pass it to their service as `requestedAt`. Client time is never trusted. Latency before the server receives the request is not covered (Open questions).

`src/app/dashboard/(shell)/assessments/[assessmentId]/page.tsx` exports `export const maxDuration = 60`. That page renders `assessment-acceptance.tsx` and `submit-assessment-form.tsx`, and a server action runs with the route segment config of the page that invokes it. It is a literal because Next.js requires route segment config to be statically analysable, so it can't import `ASSESSMENT_CANDIDATE_ACTION_MAX_DURATION_SECONDS`; a comment ties the two together. The web app deploys separately from the Hono server (the `Dockerfile` header: "The Next.js web app deploys separately (e.g. Vercel)"), and the platform kills a request at `maxDuration`. That kill is what makes "grace exceeds the longest request" a hard bound rather than an expectation.

| Service | Lock | `now` for the guard | New guard (after the existing status check) | Error |
|---|---|---|---|---|
| `acceptAssessment` | `lockAssessmentForCandidate` | `requestedAt` | clock `InvitationExpired`; then, with the resolved `dueAt`, the clock for `accepted` is `DeadlinePassed` (legacy pinned dates only) | `AssessmentInvitationExpiredError` / `AssessmentDeadlinePassedError` |
| `declineAssessment` | `lockAssessmentForCandidate` | `requestedAt` | clock `InvitationExpired` | `AssessmentInvitationExpiredError` |
| `submitAssessment` | **new**: `lockAssessmentForCandidate` in a claim transaction and a finalize transaction | `requestedAt` | `resolveSubmitClaim` (below); the pull request was created before an enforced `dueAt` | `AssessmentDeadlinePassedError` / `AssessmentPullRequestAfterDeadlineError` |
| `cancelAssessment` | `lockAssessmentForOrganization` | `new Date()` | clock `InvitationExpired` / `DeadlinePassed` (README company table: the expiry job closes these) | matching typed error |
| `openWorkbench` | the claim transaction's `lockAssessmentForCandidate` | `new Date()` | clock `DeadlinePassed`, before any `assessment_sandbox` insert | `AssessmentDeadlinePassedError` |
| `markAssessmentInProgress` (**new** service) | **new** `lockAssessmentById` | `new Date()` | clock `DeadlinePassed` → outcome, not a throw | — |
| `retryAssessmentProvisioning` | `lockAssessmentForCandidate` (existing) | `new Date()` | clock `DeadlinePassed`, before clearing `provisioningError` and re-sending the provision event | `AssessmentDeadlinePassedError` |

Cancel, open workbench, retry provisioning and mark in progress record no candidate decision, so they use the clock when they run.

**Accept and Decline need no claim.** Neither makes a network call to GitHub, so each runs as one transaction. The invitation expiry job runs at `expiresAt + grace` or later, and a request received before `expiresAt` commits or is killed within `maxDuration`, which is shorter than the grace. So an accept received before `expiresAt` always commits before the job can read the row.

**Accept sets the deadline.** `dueAt = resolveAcceptedDueAt({ pinnedDueAt: locked.dueAt, acceptedAt: requestedAt, deadlineDays: brief.deadlineDays, timeZone: invitation?.timeZone ?? ASSESSMENT_LEGACY_TIME_ZONE })`. The local `MILLISECONDS_PER_DAY` constant is removed. In the same transaction:

1. `transitionAssessment({ to: Accepted, expectedFrom: Invited, dueAt, disclosureVersion, milestoneAt: requestedAt })`.
2. **Last, before the callback returns:** one `sendAssessmentEventsInTransaction` with `buildDeadlineJobEvent` for each of `resolveDeadlineJobsOnEntry({ status: Accepted, invitationExpiresAt: null, dueAt })` (`07` adds `hasInvitation`, `acceptedAt: requestedAt` and its other facts): the deadline freeze job and the deadline expiry job, only when `isDeadlineEnforced({ dueAt })`, and `07`'s deadline reminder when its window holds. A failed send throws and rolls the accept back.

After commit: `sendAssessmentJobCancellations` with `invitation.closed`, which cancels the pending invitation expiry run (if the cancel is lost, the run finds `accepted` and returns `Stale`), and the provision event (existing, unchanged).

**Decline and Cancel send close events too.** After commit, Decline sends `invitation.closed`. Cancel sends `invitation.closed` when `from` is `invited`, and `deadline.closed` when `from` is `accepted` / `in_progress`.

A pinned date was rounded at issue and satisfies `expiresAt ≤ dueAt`. Accept requires `requestedAt < expiresAt`, so for any assessment issued by this PR a pinned date is always after `requestedAt`. The second accept check only matters for legacy pinned dates.

### Submit: claim, verify, finalize

The pull-request read is a network call and cannot hold a row lock. So `submitAssessment({ userId, assessmentId, pullRequestNumber, requestedAt })` runs three steps:

1. **Claim.** A short transaction with no network call. `lockAssessmentForCandidate`, then `resolveSubmitClaim({ status, dueAt, submitRequestedAt, requestedAt })`, then commit. The claim is durable before GitHub is called, so it survives a crash.
2. **Verify** the pull request, outside any lock: `findAssessmentGithubContext`, `createInstallationOctokit` and the existing `readChosenPullRequest`, whose `octokit.pulls.get` call passes `request: { signal: AbortSignal.timeout(ASSESSMENT_SUBMIT_PULL_REQUEST_TIMEOUT_MS) }`. `readChosenPullRequest` also returns the pull request's GitHub `created_at` as `createdAt`. No open or merged pull request → `AssessmentNoPullRequestError`. When the claim outcome was `Claimed` (the deadline is enforced) and `createdAt ≥ dueAt` → `AssessmentPullRequestAfterDeadlineError`: pushes are frozen at `dueAt`, and a pull request opened after it doesn't count, even with a live claim. In both cases the claim is **not** cleared. A transient GitHub error or the timeout surfaces as a retryable error; the candidate retries within the TTL and keeps the claimed instant.
3. **Finalize.** Transaction: `lockAssessmentForCandidate`. `submitted` → return success. Not `in_progress` → `AssessmentInvalidTransitionError`. Otherwise `transitionAssessment({ to: Submitted, expectedFrom: InProgress, submissionPullRequestNumber, milestoneAt: locked.submitRequestedAt ?? requestedAt })`. After commit, `sendAssessmentJobCancellations` sends `deadline.closed`, which cancels the pending deadline runs (one that still runs finds `submitted` and returns `Stale`), and the existing freeze, reconcile and workbench prompt-score sends run unchanged (still after commit; Open questions).

`resolve-submit-claim.ts` — `resolveSubmitClaim(input: SubmitClaimInput) → SubmitClaimDecision`, evaluated top to bottom:

| Locked row and request | Outcome (`SubmitClaimOutcome`) | Write | Service |
|---|---|---|---|
| `submitted` | `AlreadySubmitted` | none | returns success; no GitHub call |
| status ≠ `in_progress` | `NotInProgress` | none | `AssessmentInvalidTransitionError` |
| `dueAt` null, or `isDeadlineEnforced({ dueAt })` false | `DeadlineNotEnforced` | none | continues to verify; finalize stamps `requestedAt` |
| `requestedAt < dueAt` | `Claimed`, `claimedAt = max(submitRequestedAt, requestedAt)` | `submitRequestedAt = claimedAt` | continues; verify requires `createdAt < dueAt` |
| `submitRequestedAt` set and `requestedAt < submitRequestedAt + ASSESSMENT_SUBMIT_CLAIM_TTL_MS` | `Claimed`, `claimedAt = submitRequestedAt` | none | continues; verify requires `createdAt < dueAt` |
| otherwise | `DeadlinePassed` | none | `AssessmentDeadlinePassedError` |

- **A pre-deadline request refreshes the claim; nothing moves it back.** Keeping the first claim would lock out a candidate whose early attempt found no pull request, days before `dueAt`, once that claim's TTL passed. The write happens under the lock, so `max` is monotonic. Every pre-deadline claim commits before `dueAt + grace`, so the claim is fixed by the time the deadline expiry job reads it, and the `CHECK` `submit_requested_at < due_at` holds.
- **The claim is never cleared.** Clearing it on `AssessmentNoPullRequestError` would strip the claim from a parallel submit with a valid pull request. It is also unnecessary: pushes are frozen at `dueAt`, so a claim cannot be used to add work.
- **The pull request must predate `dueAt`.** A live claim extends only the time to submit, not the time to open a pull request. A pull request created at or after an enforced `dueAt` is refused on every retry, because `createdAt` doesn't change. GitHub's `created_at` is GitHub's clock; the skew against the database is negligible next to an hour-rounded deadline.
- **A double click submits once.** Both requests claim. The first finalize submits; the second finds `submitted` at claim or at finalize and returns success. The stored pull request number is the first finalize's.
- **Legacy deadlines write no claim.** An unenforced `dueAt` is not a deadline, and a claim after it would violate the `CHECK`.

### Workbench

**Open workbench** refuses only new opens. A workbench already open at `dueAt` is closed by the freeze that the deadline freeze job sends at `dueAt`: freeze terminates the sandbox, and `terminateEndedSandboxes` is the backstop. The workbench page itself leaves at `dueAt` too (UI).

---

## Freeze on every exit from `accepted`

### Cancel

`cancelAssessment` returns `from` from the transaction. After commit it sends the close event for `from` (above) and `assessment-freeze-${assessmentId}` when `isFreezeRequiredOnExit({ from, to: Cancelled })`. Today that happens only for `in_progress`; now `accepted` is included. With no repository yet, freeze is a no-op (`freeze-collaborator.ts` returns early).

### Provisioning's last step

`markAssessmentInProgress({ assessmentId, now })` (`src/server/services/assessments/mark-assessment-in-progress.ts`):

1. Transaction: `lockAssessmentById`, then `readAssessmentClock`.
2. `resolveAssessmentStartOutcome({ status, clock }) → AssessmentStartResult` (pure, `src/lib/helpers/assessments/`):

| Locked status | Clock | Outcome | `freezeRequired` | Write |
|---|---|---|---|---|
| `accepted` | `OnTime` | `Started` | false | `transitionAssessment(accepted → in_progress)`; `dueAt` is unchanged, so the pending deadline jobs still match |
| `accepted` | `DeadlinePassed` | `DeadlinePassed` | true | none; the deadline expiry job expires it |
| `in_progress` | any | `AlreadyStarted` | false | none (a replay after commit) |
| anything else | any | `Closed` | true | none |

`executeMarkAssessmentInProgressActivity` returns this `{ outcome, freezeRequired }` instead of throwing `AssessmentInvalidTransitionError`. The object is JSON-safe. The workflow orchestrates the event:

```ts
const start = await step.run("mark-in-progress", () =>
  executeMarkAssessmentInProgressActivity({ assessmentId }),
);

// Keyed on the triggering event: the cancel, the deadline freeze or the expiry
// already spent the plain freeze id, and Inngest drops a repeat for 24 hours.
if (start.freezeRequired) {
  await step.sendEvent("freeze-closed-assessment", {
    id: `assessment-freeze-${assessmentId}-provisioning-${event.id}`,
    name: INNGEST_EVENT_ASSESSMENT_FREEZE,
    data: { assessmentId },
  });
}
```

`freezeAssessmentRepositoryFunction` replaces `singleton: { key: "event.data.assessmentId", mode: "skip" }` with `concurrency: [{ key: "event.data.assessmentId", limit: 1 }]`. A second freeze now **queues** instead of being dropped. Every freeze step is idempotent: the collaborator PUT, mark frozen, terminate sandbox, and a rollup that recomputes. So running freeze twice is harmless, and skipping the second can be harmful. The workflow's header comment is updated to list every sender: submit, cancel, the deadline freeze job, the deadline expiry job and provisioning.

### The race this closes

| Step | Company or deadline job | Provisioning run | Freeze |
|---|---|---|---|
| 1 | — | `create-repository` | — |
| 2 | Cancel: `accepted → cancelled`; sends `assessment-freeze-A` | `invite-candidate` (push access) | Run 1: no repository row, so downgrade is a no-op. A workbench run then sleeps `WORKBENCH_TELEMETRY_LATE_GRACE_MS` (15 min). |
| 3 | — | `record-repository` | — |
| 4 | — | `mark-in-progress` → `Closed`, `freezeRequired` | — |
| 5 | — | `sendEvent` `assessment-freeze-A-provisioning-<eventId>` | Run 2 queues behind run 1, then downgrades the candidate to `pull` |

- **Today:** step 2 sends nothing. Step 4 throws `AssessmentInvalidTransitionError`, which becomes `NonRetriableError`. `onFailure` is scoped to `accepted` and writes nothing. The candidate keeps push access to the repository of a cancelled assessment.
- **Reusing the id `assessment-freeze-A` at step 5:** Inngest's 24-hour idempotency drops it.
- **Keeping `singleton: skip`:** a workbench assessment drops run 2 while run 1 sleeps.

Both repository-granting writes (`invite-candidate`, `record-repository`) come before `mark-in-progress`. So any freeze sent from step 5 finds the repository row. A deadline that passes while provisioning runs follows the same path: the deadline freeze job's freeze at step 2 is a no-op, and step 4 returns `DeadlinePassed` with `freezeRequired`.

---

## Deadline jobs

A deadline job is an Inngest event sent with a future `ts`. Inngest Cloud stores it, so our servers can stop or redeploy without losing it. At `ts` Inngest calls the Hono `/api/inngest` handler, which runs the job's function. `02` has three jobs; `07` adds the two reminder kinds marked below through the same machinery (Seams):

| Job (`AssessmentDeadlineJob`, TS-only) | Event constant (`src/lib/constants/inngest-events.ts`) | Sent in the transaction of | `deadlineAt` | Target (`resolveDeadlineJobTargetAt`) | Matches when the locked row has |
|---|---|---|---|---|---|
| `InvitationExpiry` | `INNGEST_EVENT_ASSESSMENT_INVITATION_EXPIRE = "assessment/invitation.expire"` | Issue, when it writes an invitation row | `invitation.expiresAt` | `deadlineAt + ASSESSMENT_DEADLINE_GRACE_MS` | status `invited` and `invitation.expiresAt = deadlineAt` |
| `DeadlineFreeze` | `INNGEST_EVENT_ASSESSMENT_DEADLINE_FREEZE = "assessment/deadline.freeze"` | Accept, when `isDeadlineEnforced({ dueAt })` | `dueAt` | `deadlineAt` | status `accepted` / `in_progress` and `dueAt = deadlineAt` |
| `DeadlineExpiry` | `INNGEST_EVENT_ASSESSMENT_DEADLINE_EXPIRE = "assessment/deadline.expire"` | Accept, same condition | `dueAt` | `deadlineAt + ASSESSMENT_DEADLINE_GRACE_MS` | status `accepted` / `in_progress` and `dueAt = deadlineAt` |
| `InvitationReminder` (`07`) | `INNGEST_EVENT_ASSESSMENT_INVITATION_REMIND = "assessment/invitation.remind"` | Issue, when the 48-hour window holds | `invitation.expiresAt` | `deadlineAt − 24h` | status `invited` and `invitation.expiresAt = deadlineAt` |
| `DeadlineReminder` (`07`) | `INNGEST_EVENT_ASSESSMENT_DEADLINE_REMIND = "assessment/deadline.remind"` | Accept, when enforced and the 48-hour window holds | `dueAt` | `deadlineAt − 24h` | status `accepted` / `in_progress` and `dueAt = deadlineAt` |

Every event carries the deadline it was scheduled for. The payload is `assessmentDeadlineJobEventSchema` (`src/lib/schemas.ts`), `{ assessmentId, deadlineAt: z.iso.datetime() }`, typed for every job name in `InngestEvents` (`workers/workflows/inngest-client.ts`). A scheduled event can wait up to 30 days across deploys, so the payload changes only additively. `deadlineAt` is serialised with `toISOString()`, which has millisecond precision (Deadline match precision).

`resolve-deadline-jobs-on-entry.ts` — `resolveDeadlineJobsOnEntry({ status, invitationExpiresAt, dueAt }) → AssessmentDeadlineJobSchedule[]` (`{ job, deadlineAt }`): `invited` with an invitation → `InvitationExpiry`; `accepted` / `in_progress` with an enforced `dueAt` → `DeadlineFreeze` and `DeadlineExpiry`; otherwise none. Issue, Accept and the re-send tool call it, so the rules exist once. `07` extends its input with `hasInvitation` (Accept passes `invitationExpiresAt: null`, so presence can't be read from it), `acceptedAt`, `firstSentAt`, `invitationReminderSentAt`, `deadlineReminderSentAt` and `now`, and Issue and Accept pass those facts. With them it adds the reminders: the invitation reminder's 48-hour window is measured from `firstSentAt ?? now`, the deadline reminder's from `acceptedAt`, and a reminder is skipped once its sent column is set or its deadline has passed.

**Extension points.** `07` adds its two reminder kinds by extending, in place, the `AssessmentDeadlineJob` enum, `resolveDeadlineJobTargetAt` (target `deadlineAt − 24h`), `resolveDeadlineJobsOnEntry` (above), the match rules and decision table below (outcome `ReminderDue`), and the result's `closureEmailKind` and `reminderEmailKind`. The workflow sends from those two fields without branching on job kind. `07` adds one function per reminder kind with the same configuration as `02`'s, plus `cancelOn` its close event. Nothing else in the machinery changes.

### Sending inside the transaction

Each transaction that schedules anything makes **one `inngest.send`, last**. Pure builders return event payloads; the service composes them into one list after all its writes and reads, and passes the list to `sendAssessmentEventsInTransaction({ events })` (`src/server/services/assessments/helpers.ts`). That helper is the only in-transaction sender: it skips an empty list, calls `inngest.send(events)` once, and lets a failure throw. Close events and other after-commit sends never go through it.

| Service | Composed events |
|---|---|
| Issue (both paths) | `02`'s invitation expiry job; `07`'s invitation reminder job; `04`'s `Issued` send event |
| Accept | `02`'s deadline freeze and deadline expiry jobs; `07`'s deadline reminder job |

`04`'s `insertInvitedAssessment` returns `{ assessmentId, schedules }` and sends nothing; its callers compose and send. `schedules` is `resolveDeadlineJobsOnEntry`'s output, so `07`'s `InvitationReminder` reaches Issue through it, beside `02`'s invitation expiry.

The send runs **after the writes and before the transaction callback returns**, so before `COMMIT`:

| Send | Commit | Result |
|---|---|---|
| Fails | — | The send throws, the transaction rolls back, and the action returns an error the user can retry. Nothing commits without its jobs. |
| Succeeds | Fails, or the process dies | The event fires later, finds no row or one that doesn't match its `deadlineAt`, and does nothing. |
| Succeeds | Succeeds | The job runs on time. |
| Succeeds, and the handler runs before `COMMIT` (any `ts` at or near now) | Succeeds later | The handler can't see the row yet. "Assessment not found" throws the retriable `AssessmentRowNotCommittedError` (`src/lib/errors/assessments.ts`, shared by every handler whose event is sent inside a transaction: `02`'s jobs, `04`'s send function, `07`'s reminders) while `now < event.ts + ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS`, so Inngest retries until the commit is visible; after the window it is `Stale`. |

- **Not before the transaction.** `dueAt` comes from locked values: the pinned date, or the brief's `deadlineDays`, which a company can edit. An event sent before the lock can carry a deadline that differs from the committed one.
- **Not after commit.** A crash between the commit and the send loses the job.
- **One send, not several.** Two sends in one transaction could half-succeed: the first stored, the second failed and rolled back, leaving an orphaned event and a retry that sends it again.
- **Cost.** The row lock and a pooled connection are held for one network call, about 100 ms. Acceptable at this scale.
- **The uncommitted-row window** (10 minutes) must exceed the maximum duration of any request that sends inside a transaction. The candidate page's is 60 seconds; the issue action runs on the company page with the platform's default maximum duration, which is shorter than 10 minutes on Vercel (unverified, Open questions). `assessment-timing-constants` asserts the window exceeds `ASSESSMENT_CANDIDATE_ACTION_MAX_DURATION_SECONDS`.
- **A handler that sees an uncommitted row as non-matching** (rather than missing) is `Stale`. For `02`'s jobs that can only happen to a deadline freeze whose pinned `dueAt` falls within `maxDuration` of Accept. It is harmless: no repository exists yet, provisioning's last step freezes on `DeadlinePassed`, and the deadline expiry job runs at `dueAt + grace`, after the commit.

`build-deadline-job-event.ts` — `buildDeadlineJobEvent({ job, assessmentId, deadlineAt, now }) → AssessmentDeadlineJobSend` (pure) returns `{ id, name, data: { assessmentId, deadlineAt }, ts }` with:

- `wakeAt = resolveNextWakeAt({ targetAt: resolveDeadlineJobTargetAt({ job, deadlineAt }), now, maxDelayMs: INNGEST_MAX_EVENT_DELAY_MS })` and `ts = wakeAt.getTime()`;
- `id = ${job}-${assessmentId}-${deadlineAt.getTime()}`, plus `-hop-${wakeAt.getTime()}` when `wakeAt < targetAt`.

Ids are deterministic and wake times sit on a grid anchored on the target (Hops). Two sends of the same job within one grid step carry the same id, and Inngest's 24-hour dedupe drops the second: a retried send, a re-accept that computed the same deadline, or a re-run of the re-send tool. Sends in different grid steps create two chains that converge on the same wake times and dedupe at their next shared hop, provided both hops are sent within 24 hours of each other. Otherwise both run, and each verifies.

### Hops

Inngest caps an event's delay (and `step.sleepUntil`) at 7 days on the free plan and 1 year on paid. An invitation expiry and `deadlineDays` (`ASSESSMENT_BRIEF_MAX_DEADLINE_DAYS = 30`) both reach 30 days.

`resolve-next-wake-at.ts` — `resolveNextWakeAt({ targetAt, now, maxDelayMs }) → Date`, with `H = maxDelayMs − INNGEST_EVENT_DELAY_SAFETY_MARGIN_MS` and `d = targetAt − now`:

- `d ≤ H` → `targetAt`;
- otherwise `k = ceil(d / H) − 1` and the result is `targetAt − k·H`.

The result is always in `(now, now + H]`, and it depends on `now` only through which grid step `now` falls in, so every sender at any time picks from the same wake times. The in-transaction send, the handler and the re-send tool all use it. A job due in 30 days wakes at `targetAt − 4H`, `− 3H`, `− 2H`, `− H`, then at the target, re-verifying each time. Hops are safe because every wake re-verifies, and they exist only because of the free-plan cap. With the 7-day defaults every surviving expiry or freeze job hops once, because rounding up to the hour and the 2-minute grace put the target beyond `H`; a reminder's target (`deadline − 24h`) does not.

### Handlers

`02`'s three functions, one per file, sharing one service and one decision helper (`07` adds its reminder functions the same way):

| File | Export | Function id | Trigger |
|---|---|---|---|
| `workers/workflows/assessments/expire-invitation.ts` | `expireAssessmentInvitationFunction` | `assessments-expire-invitation` | `INNGEST_EVENT_ASSESSMENT_INVITATION_EXPIRE` |
| `workers/workflows/assessments/freeze-at-deadline.ts` | `freezeAssessmentAtDeadlineFunction` | `assessments-freeze-at-deadline` | `INNGEST_EVENT_ASSESSMENT_DEADLINE_FREEZE` |
| `workers/workflows/assessments/expire-at-deadline.ts` | `expireAssessmentAtDeadlineFunction` | `assessments-expire-at-deadline` | `INNGEST_EVENT_ASSESSMENT_DEADLINE_EXPIRE` |

The deadline freeze is its own verifying job, **not** a delayed send of `INNGEST_EVENT_ASSESSMENT_FREEZE`. A delayed freeze left over from a rolled-back accept would otherwise freeze the repository of a later re-accept early.

Each function:

```text
retries: ASSESSMENT_DEADLINE_JOB_RETRIES (20)
concurrency: [{ key: "event.data.assessmentId", limit: 1 }]
cancelOn: [{ event: <its close event>, if: "async.data.assessmentId == event.data.assessmentId" }]
onFailure: console.error("[assessments-deadline-job]", { functionId, assessmentId, deadlineAt, error: event.data.error.message })

  result = step.run("run-deadline-job") → executeRunAssessmentDeadlineJobActivity({ job, assessmentId, deadlineAt, eventTs: event.ts })
  while result.outcome is Waiting or Held:
      step.sleepUntil(`wait-${untilMs}`, result.until)
      result = step.run(`run-deadline-job-${untilMs}`) → the same activity
  Hop:                step.sendEvent("send-next-hop", result.nextHop)
  freezeRequired:     step.sendEvent("freeze-repository", { id: `assessment-freeze-${assessmentId}`, name: INNGEST_EVENT_ASSESSMENT_FREEZE })
  closureEmailKind:   step.sendEvent("send-closure-email", …)                    (07)
  reminderEmailKind:  step.sendEvent("send-reminder-email", …)                   (07)
  return result
```

`runAssessmentDeadlineJob({ job, assessmentId, deadlineAt, eventTs, database }) → AssessmentDeadlineJobResult` (`run-assessment-deadline-job.ts`) runs one transaction:

1. `lockAssessmentById`, which has no user or workspace scope and is **never filtered by visibility** (`04`'s `email_user` rule applies to candidate reads only). Read `now` from the database: `now() at time zone 'utc'`, because every `schema.ts` timestamp is a UTC `timestamp` without time zone. `findAssessmentInvitation`.
2. `resolveDeadlineJobDecision({ job, deadlineAt, eventTs, assessment, invitation, now }) → AssessmentDeadlineJobDecision` (pure, `resolve-deadline-job-decision.ts`), top to bottom:

| # | Locked facts | Outcome (`AssessmentDeadlineJobOutcome`) | Write | `freezeRequired` |
|---|---|---|---|---|
| 1 | `InvitationExpiry` or `DeadlineExpiry`; status `expired`; its anchor (`expiresAt` / `dueAt`) equals `deadlineAt` | `AlreadyApplied` | none | `DeadlineExpiry` only |
| 2 | Assessment gone and `now < eventTs + ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS` | `NotCommitted`: the service throws `AssessmentRowNotCommittedError` (retriable) | none | — |
| 2a | Assessment gone, or the row doesn't match (table above) | `Stale` | none | false |
| 3 | `now < targetAt`, with `wakeAt = resolveNextWakeAt({ targetAt, now, maxDelayMs: INNGEST_MAX_EVENT_DELAY_MS })` and `wakeAt − now < INNGEST_MIN_EVENT_HOP_MS` | `Waiting`, with `until = wakeAt` | none | false |
| 3a | `now < targetAt` | `Hop`, with that `wakeAt` | none | false |
| 4 | `InvitationExpiry` | `InvitationExpired` | `transitionAssessment(invited → expired)` | false |
| 5 | `DeadlineFreeze` | `Frozen` | none | true |
| 6 | `DeadlineExpiry`; `in_progress`; `submitRequestedAt` set; `now < submitRequestedAt + TTL + grace` | `Held`, with `until = submitRequestedAt + TTL + grace` | none | false |
| 7 | `DeadlineExpiry` | `DeadlineExpired` | `transitionAssessment({ to: Expired, expectedFrom: <locked status> })` | `isFreezeRequiredOnExit` → true |
| 8 | `InvitationReminder` or `DeadlineReminder` (`07`) | `ReminderDue`, with `reminderEmailKind` | none | false |

3. Return `{ outcome, freezeRequired, until: string | null, nextHop: AssessmentDeadlineJobSend | null, closureEmailKind: InvitationEmailKind | null, reminderEmailKind: InvitationEmailKind | null }`. `nextHop` is `buildDeadlineJobEvent({ job, assessmentId, deadlineAt, now })` with the database `now`, built only for `Hop`. `closureEmailKind` and `reminderEmailKind` are always null in `02`; `07` owns them (Seams). The result is JSON-safe with no rows.

- **`Stale` covers every way a job becomes moot.** Submitted, cancelled, declined, a rolled-back accept (`invited` still), or a re-accept with a different `dueAt`. Cancellation (below) usually stops such a run first, but correctness never depends on it.
- **`NotCommitted` covers a run that beat its own transaction's commit** (Sending inside the transaction). Retrying until the window ends turns "not visible yet" into success, and a transaction that really rolled back becomes `Stale` after the window.
- **Pushes stop at `dueAt`.** Row 5 freezes while the status is still `accepted` / `in_progress`. Submit only reads the pull request, so a claim can still finish, and a pull request opened after `dueAt` is refused. The deadline expiry sends the same freeze id: dropped when the freeze job already sent it within 24 hours, and the only freeze if it didn't.
- **The claim hold.** When a submit claim holds (row 6), the run sleeps until `submitRequestedAt + TTL + grace` and re-decides in a new locked step. The claim is fixed after `dueAt + grace`, so the target never moves, and the sleep is at most TTL + grace, far under the cap. A second `Held` can only come from clock skew. Holding only until `claim + TTL` would let the expiry beat a retry received just before that boundary.
- **Short waits sleep in the run.** A run that wakes a little before its wake time (clock skew between Inngest and the database) would compute the same grid wake and hop id again, which Inngest would drop. A next wake less than `INNGEST_MIN_EVENT_HOP_MS` away is therefore `Waiting`: the run sleeps and re-decides instead of sending an event.
- **`AlreadyApplied`** covers a step retried after its transaction committed but before Inngest checkpointed the result. The replay re-reports `freezeRequired` (and, from `07`, `closureEmailKind`), and the stable ids dedupe them.
- **After-work sends are durable within the run.** `step.sendEvent` after a completed step is retried with the run, so the freeze and the closure email can't be lost to a crash after commit.
- **The database clock decides.** Job timing never depends on a worker's clock. `now()` is the transaction's start, never later than the real instant, so a wait on the lock can delay a decision but never advance it. The grace minus `maxDuration` (one minute) absorbs skew between the web app's clock, which stamps `requestedAt`, and the database's. Send-time email eligibility (`04`, `07`) uses `new Date()` at adopt or confirm.
- **Retries and outages.** 20 is the SDK's maximum (`retries?: 0 | … | 20` in `inngest/components/InngestFunction.d.ts`). With Inngest's default backoff (15 s, 30 s, 1 m, 2 m, 5 m, 10 m, 20 m, 40 m, 1 h, then 2 h per retry, ±30 s jitter; from Inngest's `pkg/backoff`, not the SDK), 20 retries survive about 24 hours of our server being unreachable; the default 4 survive about 4 minutes.
- **`onFailure` logs.** No alerting exists in the repo: the Inngest client's comment says failed runs are visible only in the Inngest dashboard, and the existing `onFailure` handlers repair state instead of logging. So these log one structured `console.error`, following `server/index.ts`'s `[server]` prefix style. There is no state to repair: guards and views already use the clock.
- **Activities.** `workers/activities/assessments/run-assessment-deadline-job.ts` calls the service and wraps errors with `toInngestError`, which passes `AssessmentRowNotCommittedError` through as retriable. All three functions are registered in `workers/workflows/functions.ts`.

### Cancelling pending runs

Cancellation saves runs and quota. It is never a correctness requirement, and the handler's check stays.

- **Events** (`src/lib/constants/inngest-events.ts`): `INNGEST_EVENT_ASSESSMENT_INVITATION_CLOSED = "assessment/invitation.closed"` and `INNGEST_EVENT_ASSESSMENT_DEADLINE_CLOSED = "assessment/deadline.closed"`. They share `assessmentJobCancelEventSchema` (`{ assessmentId }`, `src/lib/schemas.ts`) and are typed in `InngestEvents`.
- **`cancelOn`.** The invitation expiry function cancels on `invitation.closed`; the deadline freeze and deadline expiry functions cancel on `deadline.closed`. `07`'s reminder functions cancel on the same events (`assessment/invitation.remind` on `invitation.closed`, `assessment/deadline.remind` on `deadline.closed`), and they are the only functions besides `02`'s jobs with `cancelOn`; `04`'s shared send function never has it, because a resend or a closure email must not be cancelled by a close. Each uses `if: "async.data.assessmentId == event.data.assessmentId"`. The SDK types `cancelOn?: Cancellation[]` (`inngest/components/InngestFunction.d.ts`) with the fields `event`, `if`, `match` (deprecated in favour of `if`) and `timeout`, which defaults to "up to a year or until the function ends" (`inngest/types.d.ts`, type `Cancellation`). The repo's existing `cancelOn` uses the deprecated `match` (`workers/workflows/claims/extract-profile-claims.ts`); these use `if`.
- **Senders**, after commit and best effort, through `sendAssessmentJobCancellations({ assessmentId, closes })` (`helpers.ts`, beside `sendAssessmentEventsInTransaction`):
  - Accept, Decline and Cancel from `invited` send `invitation.closed` with id `invitation-closed-${assessmentId}`;
  - Submit finalize and Cancel from `accepted` / `in_progress` send `deadline.closed` with id `deadline-closed-${assessmentId}`.

  A failed send is logged and not rethrown: the action already committed.
- **Why the check stays.** Cancellation can miss:
  - a close event that lands between a run's hop `step.sendEvent` and the creation of the hop's run, which starts after the cancel and is not affected by it;
  - a close event whose send failed;
  - a run whose `ts` hasn't arrived. Inngest's docs say a future `ts` "has the same effect as running `await step.sleepUntil(event.ts)` at the start of the function" (https://www.inngest.com/docs/reference/events/send), and that cancellation can "prevent a scheduled Function run from running" (https://www.inngest.com/docs/features/inngest-functions/cancellation). They don't say explicitly that this covers a run created by a future-`ts` event, so Verification checks it. If it doesn't hold, `cancelOn` is dropped and nothing else changes.

### Deadline match precision

The match compares the row's anchor with `deadlineAt` by `getTime()`, at millisecond precision, while Postgres `timestamp` stores microseconds. Every deadline `02` writes is on the hour, and legacy `dueAt` values were written from JavaScript `Date`s, so they match. **Any future writer of `expires_at` or `due_at` must write millisecond-precision values**: a JavaScript `Date`, never SQL such as `now() + interval`. A sub-millisecond deadline would never match, and its jobs would return `Stale` forever (Open questions). `resolve-deadline-job-decision` has a test for equality to the millisecond.

### Re-sending jobs: backfill and recovery

`scripts/ops/send-assessment-deadline-jobs.ts` (package script `ops:send-deadline-jobs`, beside `ops:contradictions`) calls `resendAssessmentDeadlineJobs({ mode, assessmentId, database, now })` (`src/server/services/assessments/resend-assessment-deadline-jobs.ts`). It runs with `INNGEST_EVENT_KEY` set for the target app, sends in batches, and returns the sent count. The mode is `AssessmentDeadlineJobResendMode` (TS-only):

| Flag | Mode | Rows (`02`) |
|---|---|---|
| `--backfill` | `Backfill` | `accepted` / `in_progress` with `due_at >= ASSESSMENT_DEADLINE_ENFORCED_FROM`, due in the future or past. The one-off after deploy and before `ASSESSMENT_DEADLINE_ENFORCED_FROM`. `07` widens it to open `invited` rows that have an invitation, so their reminders are scheduled. |
| `--stuck` | `Stuck` | `listStuckAssessmentDeadlines` (below) |
| `--assessment=<id>` | `Assessment` | That one assessment, whatever its status |

For each selected row the tool sends `resolveDeadlineJobsOnEntry` through `buildDeadlineJobEvent` (first hop via `resolveNextWakeAt`). `02` defines the deadline-job selections, and `04` and `07` extend them. The tool is extensible in two places, so later PRs add to it rather than write their own:

- **Jobs per row** come from `resolveDeadlineJobsOnEntry`, so `07`'s reminder kinds are re-sent in every mode once `07` extends it. The sent-at columns make a re-sent reminder safe.
- **Selections per mode** are a list in the service. `07` widens `--backfill` to open `invited` rows with an invitation. `04` appends a `--stuck` selection, `listUnsentFirstInvitations`: `invited`, clock `OnTime`, `firstSentAt IS NULL`, and invitation `createdAt` more than `ASSESSMENT_INVITATION_UNSENT_STUCK_AFTER_MS` (10 minutes, at least `ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS`) ago. For those it re-sends `04`'s send event with the per-run id `assessment-invitation-<assessmentId>-stuck-<ms>`, because the plain `Issued` id is deduplicated for 24 hours.

`listStuckAssessmentDeadlines({ database })` (`src/server/services/assessments/list-stuck-assessment-deadlines.ts`) returns the rows that their jobs should already have closed:

```text
    status in ('accepted', 'in_progress')
    and due_at >= ASSESSMENT_DEADLINE_ENFORCED_FROM
    and now() at time zone 'utc' > due_at + ASSESSMENT_DEADLINE_GRACE_MS + ASSESSMENT_SUBMIT_CLAIM_TTL_MS
  union
    status = 'invited', joined to assessment_invitation
    and now() at time zone 'utc' > expires_at + ASSESSMENT_DEADLINE_GRACE_MS
```

- **Re-sending is always safe.** Handlers re-verify, and the grid-aligned ids dedupe a re-run within the same grid step; a re-run in a later step starts a chain that converges.
- **A `ts` in the past** is expected to run the job immediately. Inngest's docs describe only a future `ts`, so Verification checks it in the dev server.
- Legacy `invited` rows need nothing: no invitation row means no expiry.

**Runbook.** Run `bun run ops:send-deadline-jobs --stuck`:

- after any outage of the Hono server longer than a few minutes;
- whenever `[assessments-deadline-job]` or `04`'s `[assessments-invitation-email]` appears in the logs;
- after an exhausted Inngest quota resets or the plan is upgraded;
- on deploy days.

Replaying failed runs from the Inngest dashboard is not the process: the free plan keeps 24 hours of history (https://www.inngest.com/pricing), about the length of the retry window, so a failed run may already be gone.

### Plan limits and cost

Inngest's free (Hobby) plan (https://www.inngest.com/pricing, https://www.inngest.com/docs/usage-limits/inngest): 50,000 executions a month (a run plus each step), 500,000 events a month, 5 concurrent steps, a 7-day maximum sleep or delay, 24 hours of history, and "Hobby plans pause execution once the free quota is exhausted". The docs don't say whether `step.sendEvent` and sleeps count as executions, so the estimates count them.

Per assessment, with a 7-day expiry and a 7-day due date, for `02`'s jobs:

| Path | Events | Executions (without / with `cancelOn`) |
|---|---|---|
| Declined | 1 | ~2 / ~0 |
| Never accepted, expires | 2 | ~5 |
| Accepted, submitted early | 3 | ~6 / ~0 |
| Accepted, submitted in the last hour | 5 | ~12 / fewer |
| Accepted, never submitted | 5 | ~14, plus a freeze run (~7) |

Added by `04` and `07`:

| Job or send | Events | Executions |
|---|---|---|
| First invitation send (`04`) | 1 | ~2 |
| Invitation reminder (`07`) | ~1 | ~3 (≈0 when cancelled) |
| Deadline reminder (`07`) | ~1 | ~4 |
| Closure email (`07`) | 1 `step.sendEvent` | ~2 for the send run |

With the 7-day defaults every surviving expiry or freeze job hops once (Hops) and reminders don't; a paid plan makes each job one event. The worst case, a 30-day expiry and a 30-day due date, is about 50 executions for `02`'s jobs.

- **The main quota consumer is elsewhere.** `pauseIdleSandboxesFunction` (`*/5`, 3 steps) uses about 35,000 executions a month and is tracked separately.
- **An exhausted quota pauses every function**, including freezes, deadline jobs and emails. Candidate-facing enforcement still holds because it uses the clock; push revocation, `expired` writes and emails wait until the quota resets or the plan is upgraded, and `--stuck` recovers them afterwards.
- **Deadlines cluster on the hour** because of rounding, so jobs burst at :00. With 5 concurrent steps a burst queues for seconds, which delays a freeze by seconds, well inside the grace.

### Seams for `04` and `07`

Owed emails are scheduled the same way. Nothing sweeps.

| PR | What | Event and payload | Scheduled | Handled | `cancelOn` |
|---|---|---|---|---|---|
| `04` | First invitation send | `04`'s send event (`INNGEST_EVENT_ASSESSMENT_INVITATION_SEND`, `{ assessmentId, kind }`), trigger `Issued`, `ts: now` | Built by `04`'s pure builder and composed into Issue's one in-transaction send, on both issue paths | `assessments-send-invitation-email`, with retries 20 and an `onFailure` that logs `[assessments-invitation-email]`. It can run before `COMMIT`, so "assessment not found" is retriable within `ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS`. Eligibility is checked at send (`invited`, open, `firstSentAt IS NULL`) with `new Date()` | Never on the send function |
| `07` | `InvitationReminder` deadline-job kind | `assessment/invitation.remind`, `{ assessmentId, deadlineAt }` with `deadlineAt = expiresAt` | Target `deadlineAt − 24h`. Returned by `resolveDeadlineJobsOnEntry` (so it arrives through `insertInvitedAssessment`'s `schedules`) and composed into Issue's send when the pure 48-hour window helper holds, measured from `firstSentAt ?? now` | `02`'s machinery (`Waiting`, `Hop`, `Stale`); matches `invited` and `expiresAt = deadlineAt`. At the target the decision returns `ReminderDue` and the run `step.sendEvent`s `04`'s send event with the id `04`'s `buildInvitationEmailEventId` builds for the `Reminder` trigger: `assessment-<kind>-<assessmentId>-<deadlineAtMs>`. The send re-checks `expiresAt − firstSentAt ≥ 48h`; job-dispatched reminders drop `NotDue`, since the job owns the timing on the database clock | `invitation.closed`, on the reminder function |
| `07` | `DeadlineReminder` deadline-job kind | `assessment/deadline.remind`, `{ assessmentId, deadlineAt }` with `deadlineAt = dueAt` | Target `deadlineAt − 24h`. Composed into Accept's send when enforced and the helper holds on `dueAt − acceptedAt`; skipped once `deadlineReminderSentAt` is set or `dueAt` has passed | Matches `accepted` / `in_progress` and `dueAt = deadlineAt`; at the target returns `ReminderDue` and sends `04`'s send event with id `assessment-<kind>-<assessmentId>-<deadlineAtMs>` (`Reminder` trigger) | `deadline.closed`, on the reminder function |
| `07` | Closure emails 4 and 7 | `04`'s send event with id `assessment-<kind>-<assessmentId>` (`buildInvitationEmailEventId`, `Closure` trigger) | `step.sendEvent` from the expiry runs, from `closureEmailKind`: `InvitationExpired` → 4; `DeadlineExpired` → 7 when enforced and an invitation row exists; `AlreadyApplied` → the matching kind | Eligible only while `now < anchor + ASSESSMENT_CLOSURE_EMAIL_WINDOW_MS` (24h), with the anchor `expiresAt` for 4 and `dueAt` for 7, so a job delayed past 24 hours skips it. Templates show `expiresAt` / `dueAt`, never `closedAt` | — |

Each send stamps its `*SentAt` column only after Resend accepts; the columns stay the durable dedupe beyond Inngest's 24-hour id window. `06`'s transfer, when it cancels a duplicate copy, sends `invitation.closed` after commit.

---

## Transactions and constraints

Every guarantee in this PR is a Postgres transaction guarantee or a named backstop for what a transaction can't cover.

- **Isolation.** Every decision reads the row it locked `FOR UPDATE` in the transaction that writes, and every lifecycle write stays conditional (`transitionAssessment`'s `WHERE status = expectedFrom`). Under READ COMMITTED a conditional `UPDATE` that waited on a lock re-evaluates its `WHERE` against the latest row version, so a guard can't act on a stale read.
- **Atomicity.** The transition, the claim write and the one composed event send share one transaction. The send runs last inside it: a failed send rolls the writes back, and a send whose commit fails leaves an event that finds no matching row. Handlers verify, so a job and its deadline can't diverge.
- **The lock is held during the send.** Issue's brief lock and Accept's assessment lock, and their pooled connection, stay held for one Inngest call (about 100 ms).
- **Durability.** The submit claim commits before GitHub is called. A sent event is stored by Inngest Cloud.
- **Consistency backstops** on `assessment`, as `CHECK` constraints (the first `check()` in `schema.ts`; there is no precedent to follow):
  - `assessment_open_due_at_check`: `status NOT IN ('accepted', 'in_progress') OR due_at IS NOT NULL` (invariant 4).
  - `assessment_submit_requested_before_due_check`: `submit_requested_at IS NULL OR due_at IS NULL OR submit_requested_at < due_at`.
  - Plus the partial unique index `assessment_open_brief_candidate_idx`.
- **Transaction pooler.** The app connects through Supabase's transaction pooler (`.claude/rules/database.md`), so every guarantee lives inside one transaction. Nothing uses session advisory locks or `LISTEN`/`NOTIFY`.
- **Close events are outside the transaction on purpose.** They only cancel pending runs, so a lost one costs a `Stale` wake, not correctness.
- **What ACID can't cover** is the Inngest delivery itself (and, from `04`, Resend). Verification under the lock, deterministic grid-aligned event ids, durable in-run `step.sendEvent`, 20 retries, the idempotent freeze, and the `--stuck` re-send cover it.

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
  SubmissionPending = "submission_pending",
  DeadlinePassed = "deadline_passed",
  Submitted = "submitted",
  Completed = "completed",
  Declined = "declined",
  Cancelled = "cancelled",
}
```

`resolveCandidateAssessmentView(input: CandidateAssessmentViewInput)` (`src/lib/helpers/assessments/resolve-candidate-assessment-view.ts`) is an exhaustive `switch` on status:

| Status | View |
|---|---|
| `invited` | clock `InvitationExpired` → `InvitationClosed`; else `AwaitingAcceptance` |
| `accepted` | clock `DeadlinePassed` → `DeadlinePassed`; else `Provisioning` |
| `in_progress` | clock `DeadlinePassed`, `submitRequestedAt` set and `now < submitRequestedAt + ASSESSMENT_SUBMIT_CLAIM_TTL_MS` → `SubmissionPending`; clock `DeadlinePassed` → `DeadlinePassed`; else `InProgress` |
| `expired` | `acceptedAt === null` → `InvitationClosed`; else `DeadlinePassed` |
| `submitted`, `completed`, `declined`, `cancelled` | the same-named view |

Without `SubmissionPending` the page would show `DeadlinePassed` after `dueAt`, and the retry the claim allows would be unreachable.

`resolve-next-view-change-at.ts` — `resolveNextViewChangeAt(input: AssessmentClockInput) → Date | null` returns the next instant at which the view can change by time alone: `expiresAt` while `invited` with an open invitation; an enforced, future `dueAt` while `accepted` / `in_progress`; `submitRequestedAt + TTL` while the view is `SubmissionPending`; otherwise null.

`loadCandidateAssessment` adds `view`, `invitationExpiresAt: Date | null`, `submitRequestedAt: Date | null`, `nextViewChangeAt: Date | null` and `displayTimeZone` (the invitation's zone, or `UTC`) to `AssessmentCandidateDetail`. `loadWorkbench` adds `dueAt` and `nextViewChangeAt` to its view.

## Company actions

`resolveCompanyAssessmentActions(input: AssessmentClockInput) → CompanyAssessmentActions` (`src/lib/helpers/assessments/resolve-company-assessment-actions.ts`) resolves `clock = resolveAssessmentClock(input)` and returns `{ canCancel }`. `canCancel` is `resolveAssessmentTransition({ from: input.assessment.status, to: Cancelled }) !== null && clock === OnTime`. These are the same two checks `cancelAssessment` makes (clock guard, then the transition gate). It reproduces the README's Cancel column: yes for open `invited`, `accepted` / `in_progress` before `dueAt`, and `submitted`; no for rows past their deadline but not yet expired, and for terminal rows. Taking the full clock input, rather than a precomputed `clock`, lets `04`'s `canResendInvitation` and `07`'s `canResendAccessLink` tell an open invitation from a legacy row with none by reading `input.invitation` themselves; both are added to the same type, computed from this one resolved clock.

`loadBusinessAssessment` adds `invitation: AssessmentInvitationView | null` (`{ expiresAt, timeZone }`), `displayTimeZone`, `actions` and `nextViewChangeAt` (`resolveNextViewChangeAt` on the same clock input: `expiresAt` while invited, `dueAt` while `accepted` / `in_progress`), so an open company tab refreshes and stops offering Cancel at the deadline. `readAssessmentSummaries` makes one more query, invitations by `inArray(assessmentId, …)`, and adds `invitationExpiresAt` and `displayTimeZone` to `AssessmentSummary`.

---

## State handling

| Write | Guard | Transaction / lock | After commit | Idempotency / retry |
|---|---|---|---|---|
| Issue: insert `assessment` + `assessment_invitation`, stamp brief `firstIssuedAt`; one composed send last in the transaction (the invitation expiry job; `04`'s first send and `07`'s reminder join it) | Manager role; lead in workspace; pipeline `open`; brief `active`; profile has a user; `resolveInvitationDeadlines` (future, 1–30 days, `expiresAt ≤ dueAt`); partial unique index | One transaction; brief `FOR UPDATE` (existing), held during the send. A concurrent insert of the same `(candidateProfileId, briefId)` waits on the index entry, then fails. | Nothing | Not idempotent by design. A double submit's second insert raises the unique violation, which becomes `AssessmentAlreadyOpenError`, caught outside the aborted transaction, before its send. A failed send rolls back. |
| Accept: `invited → accepted`, `acceptedAt = requestedAt`, `dueAt`, `disclosureVersion`; send the deadline freeze and expiry jobs last when enforced | Visible to the user; status `invited`; clock at `requestedAt` ≠ `InvitationExpired`; GitHub linked; clock for the resolved `dueAt` at `requestedAt` ≠ `DeadlinePassed` | Assessment `FOR UPDATE`, held during the send | `invitation.closed` (best effort, logged on failure); provision event `assessment-provision-${id}` (existing) | A second accept fails `expectedFrom` with `AssessmentInvalidTransitionError`. A failed send rolls back; a send whose commit failed leaves stale jobs. |
| Decline: `invited → declined` | Visible; clock at `requestedAt` ≠ `InvitationExpired` | Assessment `FOR UPDATE` | `invitation.closed` (best effort) | A second decline fails `expectedFrom`. An invitation expiry run the cancel missed wakes to `Stale`. |
| Cancel: `* → cancelled` | Manager role; clock at execution `OnTime`; transition legal | Assessment `FOR UPDATE` (workspace-scoped) | `invitation.closed` from `invited`, or `deadline.closed` from `accepted` / `in_progress` (best effort); `assessment-freeze-${id}` when `isFreezeRequiredOnExit` | A second cancel fails `expectedFrom`. The freeze and close ids dedupe resends. A run the cancel missed wakes to `Stale`. |
| Submit claim: `submitRequestedAt` | `resolveSubmitClaim` at `requestedAt` | **New** short transaction; assessment `FOR UPDATE`; no network call | Verify the pull request (outside any lock): open or merged, and created before an enforced `dueAt` | `max` under the lock; never cleared. `AlreadySubmitted` returns success. |
| Submit finalize: `in_progress → submitted`, `submittedAt = submitRequestedAt ?? requestedAt`, PR number | Status `in_progress` (`submitted` → success) | **New** transaction; assessment `FOR UPDATE` | `deadline.closed` (best effort); freeze + reconcile + workbench prompt score (existing ids) | A second finalize finds `submitted` and returns success. A race with the deadline expiry job is ordered by the claim hold. |
| Open workbench: insert `assessment_sandbox` | Environment `workbench`; status `in_progress`; clock ≠ `DeadlinePassed` | Existing claim transaction; assessment `FOR UPDATE` | Provider work (existing) | Unchanged (live-sandbox partial index) |
| Retry provisioning: clear `provisioningError`, re-send provision | Visible; status `accepted`; clock ≠ `DeadlinePassed` | Assessment `FOR UPDATE` (existing) | Provision event with a fresh retry id (existing) | Unchanged. Once the deadline has passed, a retry throws and sends nothing. |
| Mark in progress: `accepted → in_progress` | `resolveAssessmentStartOutcome` = `Started` | **New** transaction; `lockAssessmentById` `FOR UPDATE` | Workflow sends `assessment-freeze-${id}-provisioning-${event.id}` when `freezeRequired` | A replay after commit returns `AlreadyStarted` (no throw, no freeze). A replayed `Closed` re-sends the same id, which is deduped. |
| Deadline job: expire, freeze, hold, hop | `resolveDeadlineJobDecision` on the locked row: status and anchor equal `deadlineAt`; database clock | One transaction per decision step; `lockAssessmentById` `FOR UPDATE`; `concurrency` 1 per assessment per function; `cancelOn` its close event | In-run `step.sendEvent`: `assessment-freeze-${id}` when `freezeRequired`; the next hop | A run before its transaction's commit retries on `AssessmentRowNotCommittedError` within the window. A retry after commit sees `AlreadyApplied` and re-reports `freezeRequired`, which is deduped. Hop ids are grid-aligned. 20 retries, then `onFailure` logs, and `--stuck` re-sends. |
| Re-send tool: `--backfill`, `--stuck`, `--assessment` | Its mode's selection (Re-sending jobs) | Read only | — | Handlers re-verify; grid-aligned ids dedupe a re-run within a grid step, and chains converge otherwise |
| Freeze function config | — | `concurrency` per assessment, limit 1 (queue, not skip) | — | Every step is idempotent, so a queued second run is harmless. |

### Invariants established

| # | Invariant | Enforced by | Unit tests |
|---|---|---|---|
| 2 | Stored `expiresAt` / `dueAt` are on the hour in the invitation's zone | Issue writes only `resolveInvitationDeadlines` output. Accept writes only `resolveAcceptedDueAt`, which keeps a pinned value (already rounded) or rounds in the zone (`UTC` for legacy). Nothing else writes either column. | `round-up-to-zoned-hour` (on-hour input unchanged; +1 ms rounds up; `Asia/Kolkata`, `Asia/Kathmandu`; `America/New_York` spring-forward and fall-back); `resolve-invitation-deadlines`; `resolve-accepted-due-at` (unpinned across DST lands on the hour in zone) |
| 3 | Pinned `dueAt` ⇒ `expiresAt ≤ dueAt` | `resolveInvitationDeadlines` compares **after** rounding. Accept never rewrites a pinned date. | `resolve-invitation-deadlines` (equal after rounding passes; earlier throws; unrounded order differs from rounded) |
| 4 | `accepted` / `in_progress` ⇒ `dueAt` not null | The only edge into `accepted` is Accept, which writes a non-null `resolveAcceptedDueAt` result in the same `UPDATE`. `in_progress` is reachable only from `accepted`. `CHECK assessment_open_due_at_check` backs it. | `resolve-accepted-due-at` (null pinned → derived); `resolve-assessment-transition` (the only edges into `accepted` / `in_progress`) |
| 5 | Accept, decline and submit are judged at `requestedAt`: refused when received at or after their deadline (for submit, after `dueAt` without a live claim). Every other action is refused at execution past the deadline. | `receivedAt` from `createAuthenticatedAction`; guards under lock in accept, decline, the submit claim, cancel, open workbench, retry provisioning and mark in progress. The Cancel button uses `resolveCompanyAssessmentActions`. | `is-deadline-passed` (`now == t` is passed); `resolve-assessment-clock` (boundary ±1 ms; no invitation → never `InvitationExpired`; `dueAt` before `ASSESSMENT_DEADLINE_ENFORCED_FROM` → never `DeadlinePassed`; `invited` ignores `dueAt`; terminal → `OnTime`); `resolve-submit-claim`; `resolve-company-assessment-actions` (every README Cancel row); `resolve-assessment-start-outcome` |
| 6 | Only the expiry jobs write `expired` | `runAssessmentDeadlineJob` is the only caller passing `to: AssessmentStatus.Expired`. Guards throw rather than write. | `resolve-deadline-job-decision`. There is no pure test for "only caller"; Verification step 12 checks it by search until DB mocks exist. |
| 11 | Exit from `accepted` other than to `in_progress` ⇒ freeze event; an enforced `accepted` / `in_progress` assessment is frozen at `dueAt` | Cancel and the deadline expiry job call `isFreezeRequiredOnExit`. The deadline freeze job is sent with the deadline at Accept. Provisioning's `freezeRequired` covers a close that raced it. Freeze queues rather than skips. | `is-freeze-required-on-exit` (every legal edge out of `accepted` except `in_progress` is true); `resolve-assessment-transition` (the out-edge set of `accepted`); `resolve-deadline-job-decision` (rows 1, 5, 7); `resolve-deadline-jobs-on-entry`; `resolve-assessment-start-outcome` (`Closed` / `DeadlinePassed` → true) |
| 12 | At most one open assessment per profile per brief | Partial unique index `assessment_open_brief_candidate_idx`, translated to `AssessmentAlreadyOpenError` | None pure; Verification steps 5–6 (service test once DB mocks exist) |
| 13 | Every committed invitation expiry and every enforced `dueAt` has its jobs scheduled in the transaction that committed it | Issue and Accept send `resolveDeadlineJobsOnEntry` last inside their transaction; a failed send rolls back. A job that later fails every retry or is lost to an exhausted quota is recovered manually with `ops:send-deadline-jobs --stuck`. | `resolve-deadline-jobs-on-entry` (no invitation → no invitation expiry; unenforced `dueAt` → no deadline jobs; `invited` with a pinned `dueAt` → no deadline jobs; `in_progress` → deadline jobs); `build-deadline-job-event` |
| 14 | A deadline job acts only when the locked row still matches the deadline it was scheduled for | `resolveDeadlineJobDecision` rows 1–2 under `lockAssessmentById`, comparing anchors to the millisecond | `resolve-deadline-job-decision` (submitted, cancelled, declined, `invited` after a rolled-back accept, a different `dueAt` → `Stale`; equal to the millisecond → matches, 1 ms apart → `Stale`) |
| 15 | A candidate request received before its deadline that reaches its final write is never refused for timing | `ASSESSMENT_DEADLINE_GRACE_MS` exceeds `maxDuration`; the submit claim commits first and is refreshed by later pre-deadline requests; the deadline expiry job holds until `claim + TTL + grace` | `assessment-timing-constants`; `resolve-submit-claim` and `resolve-deadline-job-decision` (scenarios S1–S10, Verification) |
| 17 | A handler never mistakes a row its own transaction hasn't committed yet for a missing one | "Assessment not found" within `ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS` of the event's `ts` throws the retriable `AssessmentRowNotCommittedError`; the window exceeds any sending request's maximum duration | `resolve-deadline-job-decision` (row gone at `ts + window − 1 ms` → `NotCommitted`, at `ts + window` → `Stale`); `assessment-timing-constants` |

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

`assessment` gains a column, an index and two checks (precedent for the index: `assessment_sandbox_live_idx`; no precedent for `check`):

```ts
// The latest submit request received before dueAt; the instant a submission is
// judged at.
submitRequestedAt: timestamp("submit_requested_at"),

// One open copy of a brief per candidate across every pipeline of the
// workspace; a closed one frees the slot, so retakes stay possible.
uniqueIndex("assessment_open_brief_candidate_idx")
  .on(table.candidateProfileId, table.briefId)
  .where(sql`status in ('invited', 'accepted', 'in_progress', 'submitted')`),
check(
  "assessment_open_due_at_check",
  sql`${table.status} not in ('accepted', 'in_progress') or ${table.dueAt} is not null`,
),
check(
  "assessment_submit_requested_before_due_check",
  sql`${table.submitRequestedAt} is null or ${table.dueAt} is null or ${table.submitRequestedAt} < ${table.dueAt}`,
),
```

`check` is exported by `drizzle-orm/pg-core` in the installed `drizzle-orm` (`^0.45.1`).

- `src/lib/enums/assessments.ts`: `AssessmentInvitationResolution { Lead = "lead" }`, with the "Mirrors the `assessment_invitation_resolution` pgEnum" comment. `AssessmentClockState`, `CandidateAssessmentView`, `AssessmentStartOutcome`, `SubmitClaimOutcome`, `AssessmentDeadlineJob` and `AssessmentDeadlineJobOutcome` are TS-only.
- `src/server/db/types.ts`: `AssessmentInvitation`.
- No index on `expires_at` or `due_at` for timing: no query looks for due work.

> After editing `schema.ts`, tell the user to merge `origin/main` and run `bun run db:generate` (one table, one enum, one column, one partial unique index, two check constraints). **Before** `bun run db:migrate`, run both checks in Open questions: existing duplicate open assessments would make the partial index fail, and an `accepted` / `in_progress` row with a null `due_at` would make the first check fail. After deploying, run `bun run ops:send-deadline-jobs --backfill` before `ASSESSMENT_DEADLINE_ENFORCED_FROM`.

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
| `Provisioning`, `InProgress`, `SubmissionPending`, `Submitted`, `Completed` | `assessment-progress.tsx`, which takes `view` and branches on it instead of `status`: awaiting repository ⇔ `Provisioning`; workbench button and submit form ⇔ `InProgress`; submit form without the workbench button, under "We received your submission at {submitRequestedAt}. Finish submitting by {nextViewChangeAt}." ⇔ `SubmissionPending` |
| `InvitationClosed`, `DeadlinePassed`, `Declined`, `Cancelled` | **new** `assessment-closed.tsx`: title and one sentence per view (e.g. "This invitation expired Tue, Sep 19, 5:00 PM PDT. Ask {workspace} for a new one."), plus the repository link when one exists (read access remains) |

### Refreshing at the deadline

Today the candidate page re-renders only after its own actions (`router.refresh()` in `submit-assessment-form.tsx` and `assessment-acceptance.tsx`). A tab left open across a deadline would keep offering Submit or Accept, and an open company tab would keep offering Cancel.

- **`src/hooks/use-refresh-at-instant.ts`**: `useRefreshAtInstant(instant: Date | null)` calls `router.refresh()` once `Date.now()` passes `instant`. It arms a `setTimeout` for the remaining time, capped at the browser's maximum delay (2³¹ − 1 ms, about 24.8 days) and re-armed when the cap fires, and re-checks on `visibilitychange`, because a sleeping laptop suspends timers.
- **`src/shared-components/refresh-at-instant.tsx`**: a client component `RefreshAtInstant({ instant })` that calls the hook and renders nothing, so server components can mount it.
- **Candidate page.** `candidate-assessment-panel.tsx` mounts `<RefreshAtInstant instant={detail.nextViewChangeAt} />`. After the refresh the server resolves the new view, and `nextViewChangeAt` moves to the next boundary.
- **Workbench.** `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/layout.tsx` also redirects to the assessment page when the clock for its `dueAt` is `DeadlinePassed`, not only when the status is not `in_progress`. It mounts `<RefreshAtInstant instant={view.nextViewChangeAt} />`, so at `dueAt` the refresh lands on `SubmissionPending` or `DeadlinePassed`. The freeze terminates the sandbox independently.
- **Company assessment page.** `assessment-detail-panel.tsx` mounts `<RefreshAtInstant instant={detail.nextViewChangeAt} />` (`expiresAt` while invited; `dueAt` while `accepted` / `in_progress`; `submitRequestedAt + ASSESSMENT_SUBMIT_CLAIM_TTL_MS` while a claim is live past `dueAt`, so `08`'s timeline closes when the claim ends), so an open tab stops showing Cancel at the deadline.

The browser's clock only decides when to ask. A wrong clock refreshes early or late; the server still resolves the view and refuses late actions.

Phosphor icons, semantic tokens and `cursor-pointer` throughout. No new shadcn installs.

---

## Files added / changed

| Path | Change |
|---|---|
| `package.json`, `bun.lock` | `date-fns`, `@date-fns/tz` (approved); script `ops:send-deadline-jobs` |
| `src/server/db/schema.ts` | `assessment_invitation_resolution` enum; `assessment_invitation`; `assessment.submitRequestedAt`; `assessment_open_brief_candidate_idx`; two checks |
| `src/server/db/types.ts` | `AssessmentInvitation` |
| `src/lib/enums/assessments.ts` | `AssessmentInvitationResolution`; TS-only `AssessmentClockState`, `CandidateAssessmentView` (+ `SubmissionPending`), `AssessmentStartOutcome`, `SubmitClaimOutcome`, `AssessmentDeadlineJob`, `AssessmentDeadlineJobOutcome`, `AssessmentDeadlineJobResendMode`, `AssessmentJobClose` (`Invitation`, `Deadline`) |
| `src/lib/types/assessments.ts` | `AssessmentLifecycleFacts` (with `submitRequestedAt`), `AssessmentInvitationFacts`, `AssessmentClockInput` (replaces `AssessmentOverdueInput`), `InvitationDeadlines`, `AssessmentStartResult`, `SubmitClaimInput`, `SubmitClaimDecision`, `CandidateAssessmentViewInput`, `AssessmentDeadlineJobSchedule`, `AssessmentDeadlineJobSend`, `AssessmentTransactionEvent` (the union the in-transaction sender takes; `04` adds its send event), `AssessmentDeadlineJobDecisionInput`, `AssessmentDeadlineJobDecision`, `AssessmentDeadlineJobResult`, `StuckAssessmentDeadline`, `CompanyAssessmentActions`, `AssessmentInvitationView`; `view` / `invitationExpiresAt` / `submitRequestedAt` / `nextViewChangeAt` / `displayTimeZone` on `AssessmentCandidateDetail`; `invitation` / `displayTimeZone` / `actions` / `nextViewChangeAt` on `AssessmentBusinessDetail`; `invitationExpiresAt` / `displayTimeZone` on `AssessmentSummary`; `dueAt` / `nextViewChangeAt` on the workbench view |
| `src/lib/errors/assessments.ts` | `AssessmentAlreadyOpenError`, `AssessmentInvitationExpiredError`, `AssessmentDeadlinePassedError`, `AssessmentRecipientNotFoundError`, `AssessmentInvitationExpiryInvalidError`, `AssessmentDueBeforeInvitationExpiryError`, `AssessmentPullRequestAfterDeadlineError`, `AssessmentRowNotCommittedError` (retriable) |
| `src/lib/constants/assessments.ts` | The assessment timing constants |
| `src/lib/constants/inngest.ts` | **new**: `INNGEST_MAX_EVENT_DELAY_MS`, `INNGEST_EVENT_DELAY_SAFETY_MARGIN_MS`, `INNGEST_MIN_EVENT_HOP_MS` |
| `src/lib/constants/inngest-events.ts` | `INNGEST_EVENT_ASSESSMENT_INVITATION_EXPIRE`, `INNGEST_EVENT_ASSESSMENT_DEADLINE_FREEZE`, `INNGEST_EVENT_ASSESSMENT_DEADLINE_EXPIRE`, `INNGEST_EVENT_ASSESSMENT_INVITATION_CLOSED`, `INNGEST_EVENT_ASSESSMENT_DEADLINE_CLOSED` |
| `src/lib/schemas.ts` | `timeZoneSchema`; `issueAssessmentSchema` gains `invitationExpiresAt`, `timeZone`; `assessmentDeadlineJobEventSchema` and `assessmentJobCancelEventSchema` + types |
| `src/lib/helpers/common/is-valid-time-zone.ts` | **new**: pure, tested |
| `src/lib/helpers/auth/normalize-email-address.ts` | **new** unless `03` merged first (same path and export as `03`) |
| `src/lib/helpers/assessments/round-up-to-zoned-hour.ts`, `is-deadline-passed.ts`, `is-deadline-enforced.ts`, `resolve-assessment-clock.ts`, `resolve-invitation-deadlines.ts`, `resolve-accepted-due-at.ts`, `is-freeze-required-on-exit.ts`, `resolve-assessment-start-outcome.ts`, `resolve-deadline-jobs-on-entry.ts`, `resolve-deadline-job-target-at.ts`, `resolve-next-wake-at.ts`, `build-deadline-job-event.ts`, `resolve-deadline-job-decision.ts`, `resolve-submit-claim.ts`, `resolve-candidate-assessment-view.ts`, `resolve-next-view-change-at.ts`, `resolve-company-assessment-actions.ts` | **new**: pure, tested |
| `src/lib/helpers/assessments/resolve-assessment-transition.ts` | `invited → expired`, `accepted → expired` |
| `src/lib/helpers/assessments/is-assessment-overdue.ts` | **deleted** |
| `src/server/action-helpers.ts` | Handler args gain `receivedAt`, captured before `getUser()` |
| `src/server/services/assessments/helpers.ts` | `lockAssessmentById`, `findAssessmentInvitation`, `readAssessmentClock`, `sendAssessmentEventsInTransaction`, `sendAssessmentJobCancellations`; `readAssessmentSummaries` reads invitations and uses the clock |
| `src/server/services/assessments/transition-assessment.ts` | `milestoneAt` |
| `src/server/services/assessments/issue-assessment.ts` | Deadlines, pipeline-open guard, recipient, invitation insert, invitation expiry job sent in the transaction, unique-violation translation |
| `src/server/services/assessments/accept-assessment.ts` | `requestedAt`; invitation-expiry guard, `resolveAcceptedDueAt`, deadline guard, deadline jobs sent in the transaction; `invitation.closed` after commit |
| `src/server/services/assessments/decline-assessment.ts` | `requestedAt`; invitation-expiry guard; `invitation.closed` after commit |
| `src/server/services/assessments/cancel-assessment.ts` | Clock guard; freeze via `isFreezeRequiredOnExit`; the close event for `from` after commit |
| `src/server/services/assessments/submit-assessment.ts` | `requestedAt`; claim, verify with timeout and `createdAt < dueAt`, finalize; `deadline.closed` after commit |
| `src/server/services/assessments/retry-assessment-provisioning.ts` | Deadline guard under the existing lock |
| `src/server/services/assessments/mark-assessment-in-progress.ts`, `run-assessment-deadline-job.ts`, `resend-assessment-deadline-jobs.ts`, `list-stuck-assessment-deadlines.ts` | **new** |
| `src/server/services/assessments/load-assessment.ts`, `list-candidate-assessments.ts` | Clock instead of `isAssessmentOverdue`; invitation, view, next view change (candidate and business details), actions, display zone |
| `src/server/services/workbench/open-workbench.ts` | Deadline guard in the claim transaction |
| `src/server/services/workbench/load-workbench.ts` | `dueAt`, `nextViewChangeAt` |
| `src/app/dashboard/actions.ts` | `acceptAssessmentInvitation`, `declineAssessmentInvitation`, `submitAssessmentWork` pass `requestedAt: receivedAt` |
| `workers/activities/assessments/mark-assessment-in-progress.ts` | Calls the service; returns `AssessmentStartResult` |
| `workers/activities/assessments/run-assessment-deadline-job.ts` | **new**: passes `eventTs`; `toInngestError` treats `AssessmentRowNotCommittedError` as retriable |
| `workers/workflows/assessments/provision-repository.ts` | `freeze-closed-assessment` send |
| `workers/workflows/assessments/freeze-repository.ts` | `singleton` → per-assessment `concurrency` limit 1; header comment |
| `workers/workflows/assessments/expire-invitation.ts`, `freeze-at-deadline.ts`, `expire-at-deadline.ts` | **new**: retries 20, per-assessment concurrency, `cancelOn` the close event, `onFailure` log |
| `workers/workflows/inngest-client.ts` | `InngestEvents` gains the three deadline-job events and the two close events |
| `workers/workflows/functions.ts` | Register `expireAssessmentInvitationFunction`, `freezeAssessmentAtDeadlineFunction`, `expireAssessmentAtDeadlineFunction` |
| `scripts/ops/send-assessment-deadline-jobs.ts` | **new**: `--backfill`, `--stuck`, `--assessment=<id>`, run by the user |
| `src/app/org/[orgSlug]/actions.ts` | `issueLeadAssessment` passes `invitationExpiresAt`, `timeZone` |
| `src/app/org/[orgSlug]/leads/[leadId]/components/issue-assessment-form.tsx` | Expiry field, zone, previews |
| `src/app/org/[orgSlug]/leads/[leadId]/components/assessment-card.tsx` | Expiry and due times in zone |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-panel.tsx` | Times in zone; Cancel on `actions.canCancel`; `RefreshAtInstant` |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/page.tsx` | `export const maxDuration = 60` |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/candidate-assessment-panel.tsx` | Switch on `view`; `RefreshAtInstant` |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-acceptance.tsx`, `assessment-progress.tsx` | Expiry line; branch on `view`; `SubmissionPending` |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-closed.tsx` | **new** |
| `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/layout.tsx` | Redirect on the deadline clock; `RefreshAtInstant` |
| `src/hooks/use-refresh-at-instant.ts`, `src/shared-components/refresh-at-instant.tsx` | **new** |
| `tests/unit/assessments/` | `resolve-assessment-transition` (edit); new: `round-up-to-zoned-hour`, `is-deadline-passed`, `is-deadline-enforced` (`dueAt` equal to the date → true, 1 ms earlier → false), `resolve-assessment-clock`, `resolve-invitation-deadlines`, `resolve-accepted-due-at`, `is-freeze-required-on-exit`, `resolve-assessment-start-outcome`, `resolve-deadline-jobs-on-entry`, `resolve-deadline-job-target-at`, `resolve-next-wake-at`, `build-deadline-job-event`, `resolve-deadline-job-decision`, `resolve-submit-claim`, `resolve-candidate-assessment-view`, `resolve-next-view-change-at`, `resolve-company-assessment-actions`, `assessment-timing-constants`, `assessment-invitation-schemas` |
| `tests/unit/common/is-valid-time-zone.test.ts`, `tests/unit/auth/normalize-email-address.test.ts` | **new** (the latter shared with `03`) |

---

## Key decisions

**One clock resolver, one comparison.** Every guard, the deadline-job decision, the candidate view, the workbench gate and the company actions go through `resolveAssessmentClock`. So the "passed" rule, the legacy rule and the enforcement date each exist once, and the UI cannot offer what a service refuses.

**Guards throw; the expiry jobs write.** A timed-out action writes nothing. `expired` has one kind of writer, and `acceptedAt` records whether the expiry was of the invitation or of the deadline.

**Timed work is a delayed event sent inside the transaction.** A failed send rolls the state back, and a send whose commit fails leaves an event that finds nothing to act on. Inngest stores the event, so there is no table, poller or sweep of our own.

**Every job verifies against the deadline it carries.** Status and anchor must both match under the lock, to the millisecond. That one check makes stale, duplicate, replayed and rolled-back jobs harmless, and it makes hops safe.

**Cancellation is a cost saving, never a guarantee.** Close events go out after commit and `cancelOn` stops pending runs, which saves executions on the free plan. A missed cancel costs one `Stale` wake.

**Hops sit on a grid anchored on the target.** Wake times depend only on the target and the grid step `now` falls in, so every sender picks the same times and duplicate chains dedupe instead of multiplying.

**Recovery is a re-send, not a replay.** The free plan keeps 24 hours of history, about the retry window, so `ops:send-deadline-jobs --stuck` finds rows whose jobs should have closed them and sends their jobs again; handlers re-verify.

**Candidate decisions are judged at receipt.** A candidate who clicked before the deadline is not penalised for GitHub latency or a queue. `receivedAt` is server time; the client's is never used.

**Submit claims before it calls GitHub.** The claim is a durable, locked record that the request arrived in time. It is never cleared, a pre-deadline request refreshes it, and the expiry holds until `claim + TTL + grace`, so a retry within the TTL finishes.

**Pushes stop at `dueAt`, not at expiry.** The grace and the claim hold extend only the window to submit what already exists, never the window to write more. The freeze is its own verifying job so a stale one can't freeze early.

**One event send per transaction, composed from pure builders.** A transaction either stores all its jobs and sends or none, and `02`, `04` and `07` contribute events without each opening its own send.

**Handlers retry a row they can't see yet.** An event sent inside a transaction can run before `COMMIT`; treating "not found" as retriable for a bounded window makes that race a short delay instead of a lost job.

**The pull request must predate `dueAt`.** The claim hold is time to submit existing work; a pull request opened after the deadline is new work and is refused.

**Grace exceeds the longest request.** `maxDuration` on the page segment makes the platform kill a request before the grace ends, so a request received in time either commits before the job reads the row or never commits. A unit test pins the relation.

**The database enforces what it can.** Row locks with conditional writes, one transaction per decision, and `CHECK` constraints for invariant 4 and the claim bound. Everything fits inside one transaction, which is all the Supabase transaction pooler supports.

**Rounding is server policy.** The browser sends raw instants and a zone. `resolveInvitationDeadlines` rounds, range-checks and orders on the server. The form's preview uses the same pure helper, so what the sender sees is what gets stored.

**Calendar days in the zone at Accept.** `addDays` on a `TZDate` keeps "due at 5:00 PM" at 5:00 PM across DST, where multiplying by 24 hours would not.

**The partial unique index is the duplicate guard.** A pre-read would race. The index makes the second concurrent send fail and be translated.

**Provisioning reports an outcome instead of throwing.** A closed assessment is an expected result of the race, not a failure. Returning `{ outcome, freezeRequired }` lets the workflow send the freeze as orchestration, keeps `onFailure` for real failures, and keeps the decision in a tested pure helper.

**A distinct freeze id for provisioning, and a queue rather than a skip.** A stable id bounds how often a freeze is enqueued, and per-assessment concurrency bounds how many run at once. The race needs a second freeze to run after the first, so neither the dedupe nor the singleton may swallow it.

**The page refreshes itself at its next boundary.** The server computes the instant, and the browser only decides when to ask again. An open tab never offers an action that the clock has closed.

---

## Rejected alternatives

- **A status column on `assessment_invitation`.** It would be a second lifecycle that can drift (README, Where state lives).
- **Writing `expired` from the action whose guard failed.** That gives several writers of one state, each needing freeze and, later, closure-email plumbing.
- **A 5-minute sweep cron.** Queries over status prefixes grow with history (`07`'s closure select scans every expired row), and the commit/enqueue gap needs an extra sweep in `04` and `07` for every owed email.
- **A quarter-hour cron aligned to the rounding.** It is still a sweep, with the same growth and the same gaps.
- **A scheduled-action table with a poller.** Correct: rows inserted in the transaction, dispatched ahead with `ts`, re-sent when lost. But it adds a table, a poller, dispatch state and a backfill of rows, while sending inside the transaction closes the same gap.
- **Sending the job after commit.** A crash between the commit and the send loses the job.
- **Sending the job before the transaction.** `dueAt` depends on locked values (the pinned date, the brief's editable `deadlineDays`), so the event could carry a deadline that differs from the committed one.
- **Long-running per-assessment workflows using `step.sleepUntil`.** A run held open per assessment, cancel and reschedule plumbing, and the 7-day cap anyway.
- **Polling for due work every minute.** 1,440 runs a day and still up to a minute late.
- **A delayed send of the existing freeze event.** It can't verify: a freeze left from a rolled-back accept would freeze a later re-accept's repository early.
- **Relying on cancellation instead of verification.** Cancellation can miss a hop created after the close event, a failed close send, and possibly a run whose `ts` hasn't arrived.
- **Sending close events inside the transaction.** A failed cancel would roll back a decline or a submit for a saving that is only cost.
- **Hop wake times computed from `now`** (`min(targetAt, now + H)`). Every sender picks a different wake, so re-sends and re-accepts with the same deadline never dedupe.
- **Replaying failed runs from the Inngest dashboard.** The free plan keeps 24 hours of history, about the retry window, so the run may be gone.
- **Judging decisions when the transaction runs.** A candidate who clicked before the deadline would be refused because GitHub or the queue was slow.
- **Trusting a client timestamp.** Untrusted input.
- **Accepting a pull request opened after `dueAt` during a claim.** The hold would become time to package new work into a pull request, even though pushes are frozen.
- **Several event sends in one transaction.** One could be stored and a later one fail, leaving an orphaned event and a retry that sends it again.
- **Clearing the claim when no pull request is found.** It strips the claim from a parallel submit with a valid pull request.
- **Keeping the first claim forever** (`COALESCE`). A candidate whose early attempt had no pull request could never submit once that claim's TTL passed.
- **Holding the expiry only until `claim + TTL`.** A retry received just before the boundary would lose to the expiry.
- **Freezing only at expiry.** The grace and the claim hold would become extra time to push.
- **Reusing `assessment-freeze-${id}` from provisioning.** Inngest drops it for 24 hours when an earlier no-op freeze already used that id. See the race table.
- **Keeping `singleton: skip` on freeze.** A workbench freeze sleeps 15 minutes, which silently drops the one freeze that finds the repository.
- **Rounding in the browser.** Untrusted input, and `04`'s email form would need to repeat it.
- **Checking `expiresAt ≤ dueAt` before rounding.** Two values in the same hour can be out of order raw and equal once rounded (README: "if set, rounded, and …").
- **Keeping `isAssessmentOverdue` as a wrapper over the clock.** It would only forward the call, and its strict `<` and in-progress-only scope contradict the time rules.

---

## Verification

This design was checked exhaustively during planning with an explicit-state model covering all interleavings of clicks, GitHub latency and outcomes, crashes, retries, requests killed at the maximum duration, and a late handler. The model found the retry guard, claim clearing, double submit, TTL boundary and grace-versus-maximum-duration issues that the design above addresses, and the claim refresh rule was model-checked with scenarios S8 and S9. The model code is not part of this PR; the scenarios below carry its cases into unit tests and manual checks.

### Manual deadline tests

Hand-editing `expires_at` or `due_at` orphans the pending jobs, which then return `Stale` because they carry the old deadline. So every step that moves a deadline, here and in `04` and `07`, writes a whole-second value and then runs `bun run ops:send-deadline-jobs --assessment=<id>` to schedule jobs (and reminders) for the new one.

### Steps

1. `bun run check` passes. `db:generate` emits one table, one enum, one column, one partial unique index and two check constraints.
2. Unit tests: every file listed under Files, including the DST, half-hour-zone and boundary (`now == t`) cases and every README Cancel row, and:
   - `resolve-deadline-job-decision`: every numbered row for each job; `targetAt` ±1 ms; `Stale` for submitted, cancelled, declined, `invited` after a rolled-back accept, and a different `dueAt`; an anchor equal to `deadlineAt` to the millisecond matches and one 1 ms apart is `Stale`; `Waiting` for a next wake under a minute away; the hold at `claim + TTL + grace − 1 ms` (held) and exactly at it (expired); `AlreadyApplied` for a replay after each expiry.
   - `resolve-next-wake-at`: a target within `H` → the target; the result is always in `(now, now + H]`, including when `targetAt − now` is an exact multiple of `H`; the result is on the grid `targetAt − k·H`; two different `now`s in the same grid step give the same `wakeAt`. `build-deadline-job-event`: the base id when `wakeAt` is the target, `-hop-<wakeAt>` otherwise, `ts = wakeAt`.
   - `resolve-submit-claim`: every row, and the refresh rule (an earlier stored claim with a later pre-deadline request → the later instant; a later stored claim with an earlier request → unchanged).
   - `assessment-timing-constants`: grace > max duration; GitHub timeout < max duration; min hop < margin < max delay.
3. Fairness scenarios, each a unit-test sequence over `resolveSubmitClaim` and `resolveDeadlineJobDecision`, and a manual check with `due_at` set a few minutes ahead as above (GitHub delays simulated by pausing in the dev server):
   - **S1** Click just before `dueAt` with a slow GitHub read → `submitted`, `submittedAt` = the click.
   - **S2** Click before `dueAt`, GitHub fails transiently, retry after `dueAt` within the TTL → `submitted` with the first click's instant.
   - **S3** Click before `dueAt` with no pull request → `AssessmentNoPullRequestError`; with no retry the deadline expiry job holds, then expires the assessment at `claim + TTL + grace`.
   - **S4** First click at or after `dueAt` → `AssessmentDeadlinePassedError`, no claim written.
   - **S5** Kill the server after the claim commits, retry within the TTL → `submitted`. Without a retry → expires at `claim + TTL + grace`.
   - **S6** Double click before `dueAt` → both requests succeed, one submission.
   - **S7** Two parallel submits, one with a non-existent pull request number → the valid one submits.
   - **S8** An early click with no pull request, then an in-time click with a pull request → `submitted`. This is the case that rules out keeping the first claim.
   - **S9** An early claim whose request crashes, then an in-time click, a transient GitHub failure, and a retry within the TTL → `submitted`.
   - **S10** A claim before `dueAt` with no pull request, then a pull request opened after `dueAt` and a retry within the TTL → `AssessmentPullRequestAfterDeadlineError`; the assessment expires at `claim + TTL + grace`.
4. Ask the user to start the stack. Open **Issue assessment** on a lead: the expiry field defaults to 7 days, the previews show hour-rounded times in the browser zone, and the row stores `time_zone`, a rounded `expires_at`, the normalised `recipient_email` and `resolution = lead`. The Inngest dev server shows `assessment/invitation.expire` scheduled for `expires_at + 2 minutes` (or its first hop).
5. Issue the same brief to the same candidate again, from the same lead and from another pipeline's lead: both return `AssessmentAlreadyOpenError`, and no second job is sent. Cancel the first, then issue again: it succeeds.
6. Double-click Issue: exactly one assessment exists.
7. Try an expiry below 1 day, above 30 days, and a due date before the expiry. Each returns its typed error and writes nothing. Issue to a lead whose profile has no user and get `AssessmentRecipientNotFoundError`. Issue on a closed pipeline and get `PipelineClosedError`.
8. Set `expires_at` a few whole seconds in the past on an invited assessment:
   - The candidate page shows `InvitationClosed`.
   - Accept and Decline return `AssessmentInvitationExpiredError`.
   - Cancel is hidden, and the service refuses it.
   - Run `bun run ops:send-deadline-jobs --assessment=<id>`: after the grace the row becomes `expired` with `closed_at` set and `accepted_at` null, and no freeze is sent. The job sent at issue, for the old `expires_at`, returns `Stale`.
9. **Judged at receipt and in-transaction sends.**
   - Set `expires_at` a minute ahead (whole seconds, then `--assessment=<id>`), pause Accept in the dev server past `expires_at`, then let it continue: it commits with `accepted_at` before `expires_at`, and the invitation expiry run is cancelled by `invitation.closed` (or, if the cancel is blocked, returns `Stale`).
   - Make the send fail inside Accept's transaction (for example, stop the Inngest dev server): Accept returns an error and nothing commits.
   - Make Accept throw after its send, before commit (a temporary throw in the dev build): nothing commits, and the deadline events that were sent fire later and return `Stale`. Accept again with a different `due_at`: the new jobs match and act, and the old ones stay `Stale`.
10. Accept an open invitation with no pinned date. `due_at` is `accepted_at + deadlineDays`, rounded up to the hour in the invitation zone, and `assessment/deadline.freeze` (at `due_at`) and `assessment/deadline.expire` (at `due_at + 2 minutes`) are scheduled.
11. On an `in_progress` workbench assessment, set `due_at` a minute ahead in whole seconds and run `--assessment=<id>` to send both deadline jobs for it:
    - With the candidate page and the workbench open, both refresh within a second of `due_at` without a reload: Submit disappears from the page, and the workbench lands on `DeadlinePassed`.
    - At `due_at` the freeze job runs while the status is still `in_progress`: the collaborator becomes `pull`, and the sandbox terminates.
    - Submit and Open workbench return `AssessmentDeadlinePassedError`. So does Retry provisioning on an `accepted` row past `due_at`.
    - Two minutes later the expiry job writes `expired`. Its freeze send is dropped as a duplicate id.
    - Replaying the expiry step shows `AlreadyApplied` and no second freeze run.
    - On another assessment, block the close event (comment out the send in the dev build) and submit before `due_at`: its deadline jobs fire and return `Stale`.
    - With the company assessment page open on an `in_progress` row, Cancel disappears within a second of `due_at` without a reload.
    - Open a new pull request after `due_at` on an assessment with a live claim and submit it: `AssessmentPullRequestAfterDeadlineError`. Submitting a pull request opened before `due_at` in the same window succeeds.
12. Search for `to: AssessmentStatus.Expired`: it matches only `run-assessment-deadline-job.ts`.
13. Set `due_at` before `ASSESSMENT_DEADLINE_ENFORCED_FROM` on an `in_progress` row. Accept sends no deadline jobs for such a row, the page shows `InProgress`, and Submit succeeds with no claim written.
14. **Server outage.** With a short test deadline, ask the user to stop the Hono server across a job's `ts` and restart it within minutes: the job runs after a retry.
15. **Hop.** Temporarily lower `INNGEST_MAX_EVENT_DELAY_MS` (and the margin) to minutes: the job wakes twice, the first wake returns `Hop` and sends `-hop-<wakeAt>` with `wakeAt` on the target's grid, and the second acts.
16. **Cancellation.** In the dev server, schedule an invitation expiry with `ts` a few minutes ahead, then Decline: the run shows Cancelled and never executes. If it runs anyway (and returns `Stale`), drop `cancelOn` from the three functions; nothing else changes.
17. **A `ts` in the past.** Send a deadline job whose `ts` is an hour ago: the run starts immediately.
18. **Uncommitted row.** Pause Issue in the dev server after its send and before `COMMIT`, and send a test event with `ts: now` for that assessment id: the run throws `AssessmentRowNotCommittedError` and retries, then succeeds once Issue commits. With the transaction rolled back instead, it returns `Stale` after the window.
19. **`onFailure` and recovery.** Make the activity throw on a test assessment with retries lowered locally: once retries are exhausted, one `[assessments-deadline-job]` line is logged. Remove the fault, run `bun run ops:send-deadline-jobs --stuck`: the assessment is listed, its job is re-sent, and it completes. `--assessment=<id>` re-sends one assessment's jobs.
20. **Backfill.** On a copy with `accepted` / `in_progress` rows due after `ASSESSMENT_DEADLINE_ENFORCED_FROM`, run `bun run ops:send-deadline-jobs --backfill`: each gets both events. Run it again in the same grid step: Inngest drops the duplicate ids. With a lowered `INNGEST_MAX_EVENT_DELAY_MS`, run it again a grid step later: the second chain's next hop has the first chain's id and is dropped.
21. **Provisioning race.** Accept, then cancel while the provisioning run is between `create-repository` and `mark-in-progress` (pause it in the dev server).
    - The cancel sends `assessment-freeze-<id>`, which runs as a no-op.
    - Provisioning's last step returns `Closed` and sends `assessment-freeze-<id>-provisioning-<eventId>`.
    - A second freeze run queues, then downgrades the candidate to `pull`.
    - The provisioning run completes without `provisioningError`.
22. Cancel an `accepted` assessment with no race and confirm a freeze run starts, and that its pending deadline runs show Cancelled.
23. Company pages show "Invitation expires …" and "Due …" in the invitation's zone. Legacy assessments show UTC.

---

## Open questions

- **Existing rows block the migration.** Today's `issueAssessment` allows duplicate open assessments, and the new check needs `due_at` on every live accepted row. *Proposed:* before `db:migrate`, the user runs `select candidate_profile_id, brief_id, count(*) from assessment where status in ('invited','accepted','in_progress','submitted') group by 1, 2 having count(*) > 1;` and cancels the extras from the UI, and runs `select id from assessment where status in ('accepted','in_progress') and due_at is null;`, which should return nothing because Accept has always written `dueAt`.
- **Grace.** *Proposed:* `ASSESSMENT_DEADLINE_GRACE_MS` 2 minutes: the 60-second maximum request plus one minute for clock skew between the web app and the database.
- **Claim TTL.** *Proposed:* `ASSESSMENT_SUBMIT_CLAIM_TTL_MS` 15 minutes, enough to retry a transient GitHub failure without extending the deadline noticeably.
- **`maxDuration`.** *Proposed:* 60 seconds on the candidate assessment page, with a 20-second pull-request timeout. Raising it means raising the grace, and the constants test fails until both move.
- **Issue and Accept fail if Inngest is unreachable.** The send is inside their transactions. *Proposed:* accept; Accept already depends on Inngest after commit today (the provision event), and the user can retry.
- **Pending jobs are visible only in the Inngest dashboard.** There is no table to query for "what is scheduled". *Proposed:* accept; the database still says what each job will find, and `listStuckAssessmentDeadlines` finds rows whose jobs are overdue.
- **Does `cancelOn` cancel a run whose future `ts` hasn't arrived?** Inngest's docs imply it (a future `ts` behaves like `sleepUntil`, and cancellation prevents scheduled runs) but don't say it outright. *Proposed:* keep `cancelOn` if Verification step 16 shows the run Cancelled; otherwise drop it. Correctness is unaffected either way.
- **A `ts` in the past.** Inngest's docs describe only future timestamps. *Proposed:* rely on it running immediately, as the re-send tool needs, once Verification step 17 confirms it.
- **No alert channel exists.** `onFailure` logs `[assessments-deadline-job]`, and nothing notifies anyone. *Proposed:* a real notification (email, Slack or similar) is the user's decision; until then the log line plus `ops:send-deadline-jobs --stuck` is the process, and `--stuck` also runs on deploy days.
- **Sub-millisecond deadlines.** A deadline written with microseconds (for example by SQL `now() + interval`) never matches its job's `deadlineAt`, and the job returns `Stale` forever. *Proposed:* require millisecond-precision writers (Deadline match precision); `02`'s writers comply.
- **Inngest free-plan quota.** Deadline jobs cost about 2–14 executions per assessment with the 7-day defaults and about 50 in the worst case (Plan limits and cost), beside `pauseIdleSandboxesFunction`'s ~35,000 a month out of 50,000. An exhausted quota pauses every function until reset. *Proposed:* track usage; upgrade when volume approaches the quota, which also removes hops. Candidate-facing enforcement never depends on it.
- **Event payloads must stay compatible for up to 30 days across deploys.** *Proposed:* type them in `InngestEvents` from `src/lib/schemas.ts` and change them only additively; a handler reads fields it knows.
- **An outage longer than the retry window.** About 24 hours of the server being unreachable fails the run and logs `[assessments-deadline-job]`; recovery is `ops:send-deadline-jobs --stuck` (runbook). Candidate-facing enforcement is unaffected, because guards and views use the clock; only push revocation, the `expired` write and later emails wait. *Proposed:* accept with the runbook.
- **The local Inngest dev server may not keep scheduled events across a restart.** *Proposed:* accept; verify hops and outages against the dev server without restarting it, and re-send test jobs from its UI.
- **Hops exist only because of the free plan.** *Proposed:* keep `resolveNextWakeAt` and set `INNGEST_MAX_EVENT_DELAY_MS` to the plan's cap; on a paid plan every job becomes one event.
- **The uncommitted-row window versus the issue action's duration.** The window (10 minutes) must exceed the maximum duration of every request that sends inside a transaction. The candidate page sets 60 seconds; the company issue action runs with the platform's default maximum duration, expected to be well under 10 minutes on Vercel but not verified here. *Proposed:* confirm the deployed default, or set an explicit `maxDuration` on the company pages that issue.
- **Latency before the server receives a request is not covered.** A click one second before the deadline over a slow network can arrive after it. *Proposed:* accept; server receipt is the only instant the platform can trust.
- **After-commit sends in `submitAssessment` stay non-atomic.** Freeze, reconcile and prompt score are enqueued after the finalize commits, as today. A crash between them loses the reconcile and the prompt score (the freeze already ran at `dueAt` for a late submit, but not for an early one). *Proposed:* out of scope for `02`; they could move inside the finalize transaction the same way later.
- **Status-filtered reads and the partial index lag the clock.** Lists and counts that bucket by `status` show `in_progress` until the deadline expiry job runs, and re-issuing the same brief is refused for that window (grace, a claim hold, or a delayed run). *Proposed:* readers that show closed-ness to users derive it from the clock, as `readAssessmentSummaries` does; accept the index lag.
- **Workbench-internal actions are not time-guarded in `02`** (worktrees, agent sessions, telemetry ingest). *Proposed:* leave them to the freeze at `dueAt`, which terminates the sandbox, and to the workbench page's own redirect at `dueAt`.
- **`normalizeEmailAddress` ownership.** `03` defines `src/lib/helpers/auth/normalize-email-address.ts`, and `02` needs it for `recipientEmail`. The two PRs run in parallel. *Proposed:* whichever merges first adds the file with `03`'s name and test; the other rebases onto it.
- **How the 1-day minimum is measured.** Against the rounded expiry and the server clock. A picker set exactly to `now + 1 day` on an exact hour can fail by seconds. *Proposed:* accept; the input's `min` attribute prevents it in practice.
- **Unscoped `isUniqueViolation`.** It does not check the constraint name. *Proposed:* accept for `02`, because only the partial index can fire in that transaction. Scope it by name if `04`'s guest transaction adds another unique write. (`04`'s only other unique write, the lead insert, runs in a savepoint and handles its violation there, so the outer catch still sees only the partial index.)
- **A legacy `invited` assessment with no invitation row** never expires, and with a pinned past `dueAt` after the enforcement date it cannot be accepted. *Proposed:* accept (README: legacy rows have no invitation expiry); the company can cancel it.
- **Provisioning still creates a repository for an assessment closed before `load-context` ran.** The closing freeze makes it read-only. *Proposed:* leave. Short-circuiting provisioning is not needed for correctness, and the repository belongs to the company.
