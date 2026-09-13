# 07 — Reminders and Closure Emails

## Goal

Send emails 3–7 of the README email table: the invitation reminder, "Invitation expired", the access link, the deadline reminder, and "Deadline passed". Nothing sweeps and nothing selects owed emails. Each timed email is scheduled with the state change that owes it (README, Emails):

- **Reminders are deadline jobs.** `02`'s job machinery gains two kinds, `InvitationReminder` and `DeadlineReminder`. Issue and Accept send them inside their transaction, composed into the same single `inngest.send` as `02`'s jobs, when the 48-hour window holds. At the target (`deadline − 24h`) the job locks the row, verifies status and anchor on the database clock, and sends `04`'s `assessment/invitation.send` event with a deterministic id.
- **Closure emails come from the expiry runs.** `02`'s decision result gains `closureEmailKind`. The invitation expiry and deadline expiry workflows send it by `step.sendEvent` after the transition (or on `AlreadyApplied`), which is durable within the run.

The send re-checks `resolveInvitationEmailEligibility` under the row lock, sends, and only then stamps the email's column. The company gets **Resend access link**, and the public **Send a new link** sends an access link once the candidate has accepted.

Delivery is at least once. A failed send is retried by Inngest inside its run (`04`'s send function has 20 retries and an `onFailure` log). The worst case is one duplicate, when the process dies between Resend accepting the email and the stamp, the same as `04`'s `firstSentAt`. A closure email whose job runs more than 24 hours after its deadline is skipped: the window is anchored on the deadline, not on `closedAt`. Legacy assessments (no `assessment_invitation` row) get none of these emails.

## Depends on

`04-invite-by-email.md`:
- `INNGEST_EVENT_ASSESSMENT_INVITATION_SEND`, `assessmentInvitationSendEventSchema`, and `sendAssessmentInvitationEmailFunction` (`assessments-send-invitation-email`: per-assessment concurrency 1, 20 retries, `onFailure` logging `[assessments-invitation-email]`).
- `requestInvitationEmail` and its event-id policy (`buildInvitationEmailEventId`).
- `sendInvitationEmail`: `findInvitationSendTarget` → `captureMagicLink` → `adoptInvitationLink` → `sendEmail` → stamp (`firstSentAt` where null).
- `insertInvitedAssessment`, which returns `{ assessmentId, schedules }` for the brief-page path to compose into its one send.
- `buildInvitationLinkRoutes`, `hashMagicLinkToken`.
- `resolveInvitationEmailEligibility(kind, snapshot, now)`, with snapshot `{ status, invitationExpiresAt, firstSentAt }` and results `NoInvitation` / `NotInvited` / `InvitationClosed` / `AlreadySent` / `Eligible`.
- `canResendInvitation`, `consumeAssessmentLinkResendBudget` with `AssessmentLinkResendRateLimitError`, `requestAssessmentLinkRecovery`, the public `requestNewAssessmentLink`, `resend-invitation-button.tsx`, `formatInvitationTime`.

`02-invitation-record-and-deadlines.md`:
- Deadline jobs: `AssessmentDeadlineJob`, `resolveDeadlineJobsOnEntry`, `resolveDeadlineJobTargetAt`, `resolveNextWakeAt`, `buildDeadlineJobEvent`, `resolveDeadlineJobDecision` and `AssessmentDeadlineJobOutcome`, `runAssessmentDeadlineJob` and `executeRunAssessmentDeadlineJobActivity`, and the single in-transaction sender that takes composed events (Sending inside the transaction).
- The job functions `expireAssessmentInvitationFunction` and `expireAssessmentAtDeadlineFunction`, and their shared handler body (`Waiting` / `Held` loop, hop send, freeze send).
- The close events `INNGEST_EVENT_ASSESSMENT_INVITATION_CLOSED` / `INNGEST_EVENT_ASSESSMENT_DEADLINE_CLOSED` and their senders; `ASSESSMENT_DEADLINE_JOB_RETRIES`; `ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS` and the "row not found before commit" rule.
- The re-send tool `ops:send-deadline-jobs` (`--backfill`, `--stuck`, `--assessment=<id>`) and `resendAssessmentDeadlineJobs`.
- `resolveAssessmentClock` and `readAssessmentClock`, `isDeadlinePassed`, `isDeadlineEnforced({ dueAt })` (the one reader of `ASSESSMENT_DEADLINE_ENFORCED_FROM`), `lockAssessmentById`.
- `acceptAssessment` with `acceptedAt = requestedAt` (`milestoneAt`); `issueAssessment`.
- `resolveCompanyAssessmentActions(input: AssessmentClockInput) → CompanyAssessmentActions`, and `RefreshAtInstant` on the company assessment page.
- "Plan limits and cost", whose per-assessment rows this PR extends.

`03-magic-link-sign-in.md`: `MAGIC_LINK_EXPIRES_IN_SECONDS` (15 minutes). `01-email-foundation.md`: `sendEmail`, `SendEmailInput`, `EmailTemplateKind`, `EmailTemplateInput`, `renderEmail`, the Resend transport.

**Resend tags (merge order).** `08-assessment-progress.md` tags every `sendEmail` call in the invitation series with `assessment_invitation_id` and `email_kind`. Whichever of `07` and `08` merges second adds the tags to the other's send paths: if `08` merges first, this PR passes them on all three link-mode branches below; if this PR merges first, `08` adds them.

Existing: `transitionAssessment`, `step.sendEvent` in workflows (`workers/workflows/github/ingest-account.ts`), `createAuthenticatedAction`, `cancel-assessment-button.tsx`.

---

## Email kinds and eligibility

`InvitationEmailKind` (`src/lib/enums/assessments.ts`, `04`) gains `InvitationReminder`, `InvitationExpired`, `AccessLink`, `DeadlineReminder` and `DeadlinePassed`. Each kind has one link mode, set in `INVITATION_EMAIL_LINK_MODE_BY_KIND` (`src/lib/constants/assessments.ts`):

| # | Kind | Dispatched by | `InvitationEmailLinkMode` | Link | Sent-at column |
|---|---|---|---|---|---|
| 1, 2 | `Invitation`, `InvitationResent` (`04`) | Issue's transaction; company or candidate resend | `InvitationLink` | adopted into `currentLinkIdentifier`, expires at `invitation.expiresAt` | `firstSentAt` (`04`) |
| 3 | `InvitationReminder` | The invitation reminder job | `InvitationLink` | `04`'s adopt path: replaces the current link, same expiry | `invitationReminderSentAt` |
| 4 | `InvitationExpired` | The invitation expiry run | `None` | — | `closureEmailSentAt` |
| 5 | `AccessLink` | Company resend, or candidate "Send a new link" | `SignInLink` | 15-minute magic link to `/dashboard/assessments/[id]` | — (on demand) |
| 6 | `DeadlineReminder` | The deadline reminder job | `SignInLink` | as 5 | `deadlineReminderSentAt` |
| 7 | `DeadlinePassed` | The deadline expiry run | `None` | — | `closureEmailSentAt` |

### Extending `04`'s helper

`resolveInvitationEmailEligibility(kind, snapshot, now) → InvitationEmailEligibility` keeps `04`'s signature and file (`src/lib/helpers/assessments/resolve-invitation-email-eligibility.ts`) with two extensions:

- **Snapshot** (`InvitationEmailSnapshot`, `src/lib/types/assessments.ts`). It gains `acceptedAt`, `dueAt`, `submitRequestedAt`, `invitationReminderSentAt`, `deadlineReminderSentAt` and `closureEmailSentAt`. `invitationExpiresAt === null` still means no invitation row. The snapshot carries every field of `02`'s `AssessmentClockInput`, so the rules call `resolveAssessmentClock` rather than comparing deadlines inline.
- **Results.** `InvitationEmailEligibility` gains `WindowTooShort`, `NotAccepted`, `DeadlinePassed`, `NotClosedByExpiry`, `DeadlineNotEnforced` and `ClosureWindowPassed`. Kinds 3, 4, 6 and 7 reuse `04`'s `AlreadySent` when their column is set.

`now` is `new Date()` when the adopt or confirm transaction runs. Job timing is decided earlier, on the database clock, by `02`'s decision helper.

The rules are evaluated top to bottom; the first match is the result. "Clock" is `resolveAssessmentClock` on the snapshot and `now`; "passed" is `isDeadlinePassed`.

| Kind | Rule |
|---|---|
| all | `invitationExpiresAt === null` → `NoInvitation` |
| 3 `InvitationReminder` | status ≠ `invited` → `NotInvited` · clock `InvitationExpired` → `InvitationClosed` · `firstSentAt === null` or `!hasReminderWindow({ deadline: expiresAt, from: firstSentAt })` → `WindowTooShort` · `invitationReminderSentAt !== null` → `AlreadySent` · else `Eligible` |
| 4 `InvitationExpired` | status ≠ `expired`, or `acceptedAt !== null` → `NotClosedByExpiry` · `expiresAt + ASSESSMENT_CLOSURE_EMAIL_WINDOW_MS` (24h) passed → `ClosureWindowPassed` · `closureEmailSentAt !== null` → `AlreadySent` · else `Eligible` |
| 5 `AccessLink` | `submitted` → `Eligible` · status ∉ {`accepted`, `in_progress`} → `NotAccepted` · clock `DeadlinePassed` → `DeadlinePassed` · else `Eligible` |
| 6 `DeadlineReminder` | status ∉ {`accepted`, `in_progress`}, or `acceptedAt`/`dueAt` null → `NotAccepted` · `isDeadlineEnforced({ dueAt })` is false → `DeadlineNotEnforced` · clock `DeadlinePassed` → `DeadlinePassed` · `!hasReminderWindow({ deadline: dueAt, from: acceptedAt })` → `WindowTooShort` · `deadlineReminderSentAt !== null` → `AlreadySent` · else `Eligible` |
| 7 `DeadlinePassed` | status ≠ `expired`, or `acceptedAt === null` → `NotClosedByExpiry` · `isDeadlineEnforced({ dueAt })` is false → `DeadlineNotEnforced` · `dueAt + ASSESSMENT_CLOSURE_EMAIL_WINDOW_MS` passed → `ClosureWindowPassed` · `closureEmailSentAt !== null` → `AlreadySent` · else `Eligible` |

This table reads the README table in four ways:

- **No `NotDue` at send time.** Reminders 3 and 6 are dispatched only by their job, which reaches its target on the database clock (`Waiting` absorbs a wake that arrives a little early). A send-time "not yet due" check would compare against another clock and silently drop a reminder that woke seconds early, because an ineligible email is never retried.
- **"Not yet sent" means the column is null.** A column is set only after the transport accepts that email, in the send step, so the job, the re-send tool and the send all read the same predicate.
- **The closure window is anchored on the deadline** (`expiresAt` for 4, `dueAt` for 7), not on `closedAt`. The expiry job writes `closedAt` when it runs, so a job delayed by an outage, a paused quota or a late `--stuck` would carry a fresh `closedAt` and send "Invitation expired" days after the fact. Anchored on the deadline, the window bounds how late a closure email can be: an expiry at `deadline + grace`, or after a submit-claim hold (at most `TTL + grace`), sits well inside it.
- **Email 5 follows the clock.** An access link is eligible while `accepted` / `in_progress` and the clock is `OnTime`, or once `submitted`. During `02`'s `SubmissionPending` (a live claim past `dueAt`) the clock is `DeadlinePassed`, so no access link is sent. Every accepted candidate has GitHub connected, so **Continue with GitHub** signs them back in to finish the claim.

`firstSentAt` anchors the invitation window, not `lastSentAt`, so a company resend neither suppresses nor postpones the reminder.

### The 48-hour window

`src/lib/helpers/assessments/has-reminder-window.ts` — `hasReminderWindow({ deadline, from }) → boolean` is `deadline − from ≥ ASSESSMENT_REMINDER_MIN_WINDOW_MS` (48h). It is the one comparison for both reminders, at schedule time and at send time:

| Reminder | At schedule (`resolveDeadlineJobsOnEntry`) | At send (rule 3 / 6) |
|---|---|---|
| Invitation | `from = firstSentAt ?? now`. At Issue `firstSentAt` is null, so this is `expiresAt − now`. | `from = firstSentAt` |
| Deadline | `from = acceptedAt` (`= requestedAt`) | `from = acceptedAt` |

For the deadline reminder both checks see the same values, so they agree exactly. For the invitation reminder the send check is the stricter one, because `firstSentAt ≥ now` at Issue. A first send that is delayed can shrink the window below 48 hours, and a first send that never succeeds leaves `firstSentAt` null. In both cases the job wakes and the send returns `WindowTooShort`. That matches the decision log: no reminder straight after the candidate first hears of the invitation.

**Legacy assessments** fail every kind with `NoInvitation`. `resolveDeadlineJobsOnEntry` schedules no reminder without an invitation row, the decision fills no `closureEmailKind` without one, and the company and recovery paths need the row. A legacy assessment expired by `02`'s deadline expiry job (after `--backfill`) gets no closure email, and no legacy assessment gets a reminder or an access link.

---

## Reminder jobs

`02`'s deadline jobs gain two kinds. They use the same payload, ids, hops, decision helper, handler body, retries and recovery as `02`'s three jobs; only the rows below are new.

| Job (`AssessmentDeadlineJob`) | Event constant (`src/lib/constants/inngest-events.ts`) | Sent in the transaction of | `deadlineAt` | Target (`resolveDeadlineJobTargetAt`) | Matches when the locked row has |
|---|---|---|---|---|---|
| `InvitationReminder` | `INNGEST_EVENT_ASSESSMENT_INVITATION_REMIND = "assessment/invitation.remind"` | Issue (both paths), when an invitation row is written and the window holds | `invitation.expiresAt` | `deadlineAt − ASSESSMENT_REMINDER_LEAD_MS` (24h) | status `invited` and `invitation.expiresAt = deadlineAt` |
| `DeadlineReminder` | `INNGEST_EVENT_ASSESSMENT_DEADLINE_REMIND = "assessment/deadline.remind"` | Accept, when an invitation row exists, `isDeadlineEnforced({ dueAt })`, and the window holds | `dueAt` | `deadlineAt − ASSESSMENT_REMINDER_LEAD_MS` | status `accepted` / `in_progress` and `dueAt = deadlineAt` |

Both payloads are `02`'s `assessmentDeadlineJobEventSchema` (`{ assessmentId, deadlineAt }`), typed in `InngestEvents`. Carrying the anchor makes a reminder verify the deadline it was scheduled for, like every other job. Expiry can't change today (a resend keeps it; extension is deferred), but when it can, an old reminder will simply find a different anchor and return `Stale`.

### Scheduling on entry

`resolveDeadlineJobsOnEntry` (`02`) is the only place that decides which jobs an entry schedules, so Issue, Accept and the re-send tool can't disagree. Its input (`DeadlineJobsOnEntryInput`) gains `hasInvitation`, `acceptedAt`, `firstSentAt`, `invitationReminderSentAt`, `deadlineReminderSentAt` and `now`:

- `invited` with an invitation → `InvitationExpiry` (`02`), plus `InvitationReminder` when `hasReminderWindow({ deadline: expiresAt, from: firstSentAt ?? now })`, `invitationReminderSentAt` is null and `expiresAt` has not passed.
- `accepted` / `in_progress` with an enforced `dueAt` → `DeadlineFreeze` and `DeadlineExpiry` (`02`), plus `DeadlineReminder` when `hasInvitation`, `hasReminderWindow({ deadline: dueAt, from: acceptedAt })`, `deadlineReminderSentAt` is null and `dueAt` has not passed.

At Issue and Accept the columns are null and the deadline is in the future, so only the window decides. The extra conditions keep the re-send tool from starting chains for reminders that were already sent or can no longer be sent.

Issue composes its invitation expiry job, the invitation reminder job and `04`'s `Issued` send event into one event list. Accept composes the deadline freeze, deadline expiry and deadline reminder jobs. Each passes that list to `02`'s single in-transaction sender, after its writes and before its callback returns (`02`, Sending inside the transaction). `04`'s `insertInvitedAssessment` returns `{ assessmentId, schedules }` and sends nothing itself. A failed send rolls the Issue or Accept back. A send whose commit fails leaves a reminder that finds no matching row and returns `Stale`.

**Before commit.** The window guarantees a fresh reminder's target is at least 24 hours after it was scheduled (`ASSESSMENT_REMINDER_MIN_WINDOW_MS − ASSESSMENT_REMINDER_LEAD_MS`), so a fresh reminder can't run before its transaction commits. `02`'s rule still applies unchanged: a job that finds no assessment row treats that as retriable while `now < event.ts + ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS`, then returns `Stale`. `assessment-timing-constants.test.ts` asserts `ASSESSMENT_REMINDER_MIN_WINDOW_MS − ASSESSMENT_REMINDER_LEAD_MS > ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS`.

### Decision

`resolveDeadlineJobDecision` (`02`) gains one outcome, `ReminderDue`, and its result gains `reminderEmailKind: InvitationEmailKind | null` beside `closureEmailKind` (below). The shared rows apply to reminder jobs unchanged:

| `02` row | Reminder jobs |
|---|---|
| 1 `AlreadyApplied` | Not reachable: reminders write nothing. |
| 2 `Stale` | The row doesn't match its status and anchor: accepted, declined, cancelled or expired for the invitation reminder; submitted, cancelled, expired or a different `dueAt` for the deadline reminder. |
| 3 `Waiting` / 3a `Hop` | As `02`: `now < targetAt` hops on the grid anchored on the target, or sleeps in the run when the next wake is under `INNGEST_MIN_EVENT_HOP_MS` away. |
| **new** `ReminderDue` | `InvitationReminder` or `DeadlineReminder`, target reached. No write; `freezeRequired` false; `reminderEmailKind` = `InvitationReminder` or `DeadlineReminder`. |

The decision doesn't read the sent-at columns, the 48-hour window or the invitation expiry; the send's eligibility check owns those, so each rule exists once. A reminder whose run is delayed past its deadline is still `ReminderDue` and the send returns `InvitationClosed` or `DeadlinePassed`.

### Functions

| File | Export | Function id | Trigger | `cancelOn` |
|---|---|---|---|---|
| `workers/workflows/assessments/remind-invitation.ts` | `remindAssessmentInvitationFunction` | `assessments-remind-invitation` | `INNGEST_EVENT_ASSESSMENT_INVITATION_REMIND` | `INNGEST_EVENT_ASSESSMENT_INVITATION_CLOSED` |
| `workers/workflows/assessments/remind-deadline.ts` | `remindAssessmentDeadlineFunction` | `assessments-remind-deadline` | `INNGEST_EVENT_ASSESSMENT_DEADLINE_REMIND` | `INNGEST_EVENT_ASSESSMENT_DEADLINE_CLOSED` |

Each is configured like `02`'s job functions (`retries: ASSESSMENT_DEADLINE_JOB_RETRIES`, `concurrency` 1 per assessment, `cancelOn` with `if: "async.data.assessmentId == event.data.assessmentId"`, `onFailure` logging `[assessments-deadline-job]`) and runs `02`'s handler body with one more branch:

```text
result = step.run("run-deadline-job") → executeRunAssessmentDeadlineJobActivity({ job, assessmentId, deadlineAt })
while result.outcome is Waiting:
    step.sleepUntil(`wait-${untilMs}`, result.until)
    result = step.run(`run-deadline-job-${untilMs}`) → the same activity
Hop:               step.sendEvent("send-next-hop", result.nextHop)
reminderEmailKind: step.sendEvent("send-reminder-email", {
                     id:   assessment-<kind>-<assessmentId>-<deadlineAtMs>,
                     name: INNGEST_EVENT_ASSESSMENT_INVITATION_SEND,
                     data: { assessmentId, kind },
                   })
return result
```

- **The id** comes from `04`'s `buildInvitationEmailEventId`, which gains a `Reminder` trigger (`{ assessmentId, kind, deadlineAt }`). A replayed step re-sends the same id and Inngest drops it. The anchor in the id gives a future extended deadline its own reminder.
- **`cancelOn` is on the reminder functions, never on `assessments-send-invitation-email`.** That function also carries resends and access links. Cancelling it on `deadline.closed` would drop an access link requested just before Submit, and email 5 is eligible once `submitted`. A reminder whose send event was already dispatched isn't cancelled; its send finds `NotInvited` or `NotAccepted`.
- **Cancellation is a saving, not a guarantee** (`02`, Cancelling pending runs). A hop created after the close event, or a lost close event, wakes to `Stale`.

### Hops

With the 7-day default expiry and a 7-day due date, a reminder never hops. `expiresAt` is at most `now + 7 days + 1 hour`, so its target is at most `now + 6 days + 1 hour`, under `02`'s hop step `H` (6 days 23 hours). A 30-day expiry or due date hops up to four times, each wake re-verifying under the lock (`02`, Hops).

```text
issue (or accept)                   target = deadline − 24h          deadline      + grace
  │ reminder job sent in the tx            │                             │            │
  ├── [hop wakes on the grid, if > H] ─────● ReminderDue ─► send event   │            │
  │                                        │  (eligibility, adopt/confirm,│            │
  │                                        │   sendEmail, stamp)          │            │
  │  Accept / Decline / Cancel / Submit ── close event ─► cancelOn        │            ● expiry job
  │  (a missed cancel wakes to Stale)                                                    └► closure email
```

---

## Closure emails from the expiry runs

`resolveDeadlineJobDecision`'s result gains `closureEmailKind: InvitationEmailKind | null`, which this PR fills:

| Outcome | Job | `closureEmailKind` |
|---|---|---|
| `InvitationExpired` | `InvitationExpiry` | `InvitationExpired` (4) |
| `DeadlineExpired` | `DeadlineExpiry` | `DeadlinePassed` (7), when `isDeadlineEnforced({ dueAt })` and an invitation row exists; otherwise null |
| `AlreadyApplied` | `InvitationExpiry` / `DeadlineExpiry` | The matching kind, under the same conditions |
| any other | any | null |

The invitation expiry and deadline expiry workflows (`02`'s `expire-invitation.ts`, `expire-at-deadline.ts`) add one step after their freeze send:

```text
closureEmailKind: step.sendEvent("send-closure-email", {
                    id:   assessment-<kind>-<assessmentId>,
                    name: INNGEST_EVENT_ASSESSMENT_INVITATION_SEND,
                    data: { assessmentId, kind },
                  })
```

- **Durable within the run.** The transition committed in an earlier step. A crash after it replays the run: the step returns `AlreadyApplied`, which re-reports the same `closureEmailKind`, and the send happens. No commit/enqueue gap remains (README, Emails).
- **The id** comes from `buildInvitationEmailEventId`'s `Closure` trigger (`{ assessmentId, kind }`). An assessment expires once, so one id per assessment and kind is enough. Inngest drops a replay within 24 hours; a later replay, or a second job chain reaching `AlreadyApplied`, gets `AlreadySent` from the column.
- **After a claim hold.** A deadline expiry that `Held` for a live submit claim sends email 7 only if it ends in `DeadlineExpired`. If the finalize commits first, the re-decision is `Stale` and no closure email is owed.
- **Why `step.sendEvent` to `04`'s function, not a step in the expiry run.** The email then shares the per-assessment send queue with resends and access links, so their lock-checked sends run one at a time. An email failure retries the send run, not the expiry run.
- **Late jobs.** A job delayed by an outage, an exhausted quota or a late `--stuck` still sends the event; the send returns `ClosureWindowPassed` once `deadline + 24h` has passed, and nothing is emailed.

---

## Sending

The event payload (`assessmentInvitationSendEventSchema`, `{ assessmentId, kind }`) keeps `04`'s shape; only `kind` widens. The function (`assessments-send-invitation-email`: concurrency 1 per assessment, 20 retries, `onFailure` log, all owned by `04`) and its single `prepare-and-send` step are unchanged. `sendInvitationEmail` branches on `INVITATION_EMAIL_LINK_MODE_BY_KIND[kind]`. Every branch re-checks eligibility under the row lock, including the kind's column `IS NULL` (`AlreadySent` otherwise), then sends, then stamps:

| Link mode | The step |
|---|---|
| `InvitationLink` (1, 2, 3) | `04`'s path: `findInvitationSendTarget` pre-check → `captureMagicLink` → `adoptInvitationLink` (lock; eligibility; eligible → replace the link, `verification.expiresAt = invitation.expiresAt`, bump `sendCount`/`lastSentAt`; ineligible → delete the captured row) → `sendEmail` → stamp |
| `SignInLink` (5, 6) | pre-check → `captureMagicLink({ email: primaryEmail, ...buildInvitationLinkRoutes(assessmentId) })`, with `03`'s 15-minute lifetime left as is → **new** `confirmSignInLink` in `db.transaction` (`lockAssessmentById`; eligibility; ineligible → delete `verification` where `identifier = hashMagicLinkToken(token)`) → `sendEmail` → stamp (6 only). No write to `currentLinkIdentifier`, `sendCount` or `lastSentAt` |
| `None` (4, 7) | pre-check → **new** `confirmClosureEmail` in `db.transaction` (`lockAssessmentById`; eligibility; load content) → `sendEmail` with `idempotencyKey: ${kind}-${assessmentId}` → stamp |

**The stamp.** `04`'s step 5 becomes `stampInvitationEmailSent({ assessmentId, kind, sentAt })` (in `assessment-invitations/helpers.ts`), one conditional update in the same step, run only after `sendEmail` resolves (the transport accepted the email):

```text
UPDATE assessment_invitation SET <column> = :sentAt
 WHERE assessment_id = :assessmentId AND <column> IS NULL
```

The column is `firstSentAt` for 1 and 2 (`04`), `invitationReminderSentAt` for 3, `closureEmailSentAt` for 4 and 7, and `deadlineReminderSentAt` for 6. Kind 5 is on demand and stamps nothing.

Both link modes issue the link for the account's primary email and deliver it to `invitation.recipientEmail`, as `04` does. The step still returns `InvitationEmailRunResult` (`{ eligibility, transportKind }`) and never the URL or the token. An ineligible result sends nothing and is not retried.

**Retries.** A link-bearing kind (3, 6) captures a fresh link on every attempt and passes no idempotency key: `01` rejects keys for payloads that differ per attempt. A no-link kind (4, 7) has an identical payload on every attempt, so it passes the Resend idempotency key `${kind}-${assessmentId}`. This PR adds an optional `idempotencyKey` to `01`'s `SendEmailInput`; the Resend transport passes it to `resend.emails.send`, and the console transport ignores it. Resend keeps a key for 24 hours, about the span of the send function's 20 retries, so it covers a duplicate from any retry of the same run.

**Delivery is at least once.** A send that throws is retried inside its run. The one duplicate is a process that dies between Resend accepting the email and the stamp: the retry finds the column null and sends again. For kinds 4 and 7 the idempotency key absorbs that duplicate when the SDK supports it (Open questions). A send that exhausts its retries, or fails with a non-retriable error, leaves its column null and is logged by `04`'s `onFailure`. A reminder lost that way can be re-sent with the re-send tool (Recovery); a closure email cannot. This matches `04`'s `firstSentAt` (README, invariant 8).

### Why the sign-in link is not tracked

`currentLinkIdentifier` exists so the platform can revoke the one link scoped to an **open invitation**, and invariant 1 ties it to `status = invited`. An access link is an ordinary sign-in link to the account, the same credential `03`'s "Email me a sign-in link" issues: single use, 15 minutes, granting only a session. What the candidate may do is decided by `resolveCandidateAssessmentView` when the page loads, so a closed assessment shows its closed view whatever link brought them in. There is nothing assessment-specific to revoke. Tracking the link would break invariant 1 once the assessment is `accepted`, and would make every exit from `accepted`/`in_progress` delete a credential that is already harmless.

Two access links can be live at once (a retried step, or two resends inside the budget). Both sign into the same account and both die within 15 minutes, the same exposure as the login page.

### Templates

Five react-email templates in `src/server/email/templates/`. Each is one `EmailTemplateKind` and one `EmailTemplateInput` member (`01`), with its props type in `src/lib/types/email.ts` and a case and subject in `renderEmail`. Times come from `formatInvitationTime({ instant, timeZone: invitation.timeZone })`, in the zone with UTC beside it. `{time}` is always the deadline instant, `invitation.expiresAt` or `assessment.dueAt`, never `closedAt`, which the expiry job writes after the grace period or later. Company text is rendered only as React children (`01`).

| Template | Subject | Body |
|---|---|---|
| `invitation-reminder-email.tsx` | Reminder: your invitation to {briefTitle} expires {time} | Workspace, brief, expected hours, "Accept by {time}". **Open the invitation** (new invitation link). "This link works once. Earlier links for this invitation no longer work." |
| `invitation-expired-email.tsx` | Your invitation to {briefTitle} has expired | "{workspaceName}'s invitation expired at {time}." Contact the company if you still want to take it. No link |
| `access-link-email.tsx` | Your sign-in link for {briefTitle} | **Continue to your assessment**. "Works once, for 15 minutes." "Due {time}" when not `submitted`. After it expires, sign in at `/login` |
| `deadline-reminder-email.tsx` | {briefTitle} is due {time} | The due time. Open a pull request before {time}, then submit on the platform; a pull request opened after the deadline doesn't count. **Continue to your assessment** (15 minutes). After that, sign in at `/login` or with GitHub |
| `deadline-passed-email.tsx` | The deadline for {briefTitle} has passed | "The deadline was {time}." Work can no longer be pushed or submitted, and read access to any repository remains. No link |

Subjects never contain a link. Workspace name, brief title and times are loaded inside the adopt or confirm transaction, never carried in the event. Every kind's `sendEmail` call carries `08`'s Resend tags (`assessment_invitation_id`, `email_kind`), added by whichever of `07` and `08` merges second; `08` counts only kinds 1–3 as delivery. Tags are fixed per invitation and kind, so a retried closure email's payload still matches its idempotency key.

---

## Resend access link and "Send a new link"

### Company

`src/lib/helpers/assessments/can-resend-access-link.ts` is pure: `canResendAccessLink({ assessment, invitation, clock }: AccessLinkResendInput) → boolean`, where `AccessLinkResendInput` is `02`'s `AssessmentClockInput` facts plus the clock already resolved from them. It is true only when `invitation !== null`, the status is `accepted` or `in_progress`, and `clock === AssessmentClockState.OnTime`. Nothing compares `dueAt` inline. Legacy rows (no invitation) get no access link. `submitted` is excluded, following the README company table, and so is `SubmissionPending`, where the clock is `DeadlinePassed`. `resolveCompanyAssessmentActions` resolves the clock once and returns the result as `CompanyAssessmentActions.canResendAccessLink`; the service calls the helper with `readAssessmentClock` on its unlocked read.

`resendAssessmentAccessLink({ organizationId, actorUserId, assessmentId })` in `resend-assessment-access-link.ts`, which mirrors `04`'s `resendAssessmentInvitation`:

1. `assertOrganizationRole` (manager).
2. `findAssessmentForOrganization` plus its invitation, and `readAssessmentClock`. Missing → `AssessmentNotFoundError`. `!canResendAccessLink` → `AssessmentAccessLinkNotResendableError`.
3. `consumeAssessmentLinkResendBudget({ assessmentId })`, the budget shared with emails 2 and 5. When it is spent → `AssessmentLinkResendRateLimitError`.
4. `requestInvitationEmail({ trigger: AccessLinkResend, assessmentId })`, a trigger this PR adds to `04`'s `InvitationEmailTrigger` (kind `AccessLink`). The event id is per request (`assessment-access-link-${assessmentId}-${requestId}`), like `InvitationResent`.

Action: `resendWorkspaceAssessmentAccessLink` in `src/app/org/[orgSlug]/actions.ts` (`createAuthenticatedAction`, `resendAssessmentAccessLinkSchema`).

### Candidate recovery

`requestAssessmentLinkRecovery({ assessmentId })` (`04`) gains its access-link branch:

1. `consumeAssessmentLinkResendBudget`. When it is spent, stop.
2. Read the assessment and invitation by id.
3. `canResendInvitation` → `InvitationResent` (`04`). Otherwise, if `resolveInvitationEmailEligibility(AccessLink, snapshot, new Date()) === Eligible` (`accepted`/`in_progress` with the clock `OnTime`, or `submitted`) → `requestInvitationEmail({ trigger: AccessLinkResend, assessmentId })`. Otherwise do nothing.

`requestNewAssessmentLink` keeps its single response and its recipient (`invitation.recipientEmail`). The two branches are disjoint by status. A candidate in `SubmissionPending` gets the same response and no email; the recovery page's **Continue with GitHub** signs them in.

---

## Recovery

Reminder jobs are deadline jobs, so `02`'s re-send tool covers them (`02`, Re-sending jobs). `resendAssessmentDeadlineJobs` already sends `resolveDeadlineJobsOnEntry` for each selected row; it now passes the row's `acceptedAt`, `firstSentAt`, invitation presence and sent-at columns, so reminder schedules come with it:

| Flag | Reminders it sends |
|---|---|
| `--backfill` | This PR widens the selection to `invited` rows with an invitation whose `expiresAt` hasn't passed, beside `02`'s `accepted` / `in_progress` rows. Run once after deploying `07`: assessments issued or accepted between `02`'s and `07`'s deploys get their reminder jobs. Their existing expiry chains are re-sent too, and dedupe or converge (`02`). |
| `--stuck` | Usually none: stuck rows are past their deadline, so the entry resolver skips reminders. |
| `--assessment=<id>` | The row's reminder if its column is null, its deadline hasn't passed and its window holds. A target already passed runs at once. |

Re-sending is safe for the same reasons as `02`'s jobs, plus the sent-at columns: a reminder already sent is skipped by the resolver, and one sent while a re-sent chain is pending gets `AlreadySent` at send. A reminder whose job or send exhausted its retries during a long outage is recovered by re-running `--backfill` while its deadline is still ahead.

Closure emails are not re-sent by the tool: an `expired` row schedules no jobs. `--stuck` recovers them only by recovering the expiry itself, and only within 24 hours of the deadline. A closure email whose send run exhausted its retries is lost and logged (Open questions).

---

## Plan limits and cost

These rows extend `02`'s "Plan limits and cost", counted the same way (a run plus each step, including `step.sendEvent` and sleeps), with a 7-day expiry and a 7-day due date, so no reminder hops. A reminder that sends costs about 5 executions (job run, decision step, send step; send run and its step). A cancelled reminder costs about 0, or 2 if cancellation doesn't stop a future-`ts` run (`02`, Open questions). A closure email costs about 3 (the send step in the expiry run, then the send run).

| Path | Added events | Added executions (with / without `cancelOn`) |
|---|---|---|
| Declined | 1 | ~0 / ~2 |
| Never accepted, expires | 3 | ~8 |
| Accepted, submitted before `dueAt − 24h` | 2 | ~0 / ~4 |
| Accepted, submitted in the last 24 hours | 3 | ~5 / ~7 |
| Accepted, never submitted | 4 | ~8 / ~10 |
| Window under 48 hours | 0 | 0 |

The worst case, a 30-day expiry and a 30-day due date, adds up to four hops per reminder (about 3 executions each), about 30 more executions per assessment. Access links cost about 2 each and are bounded by the shared resend budget. The invitation reminder always fires about a day before the invitation expiry, so Accept usually cancels it only when the candidate accepts in the first days.

---

## State handling

| Write / send | Guard | Transaction | After commit | Idempotency and retry | Invariants | Unit tests |
|---|---|---|---|---|---|---|
| **Schedule the invitation reminder** (Issue, both paths) | `resolveDeadlineJobsOnEntry`: invitation row, `hasReminderWindow({ deadline: expiresAt, from: now })` | Issue's; composed into `02`'s one in-transaction send, last | — | A failed send rolls the Issue back; a send whose commit fails leaves a job that returns `Stale`. Grid-aligned ids dedupe re-sends | 13, 14 (`02`) | `resolve-deadline-jobs-on-entry`, `has-reminder-window` |
| **Schedule the deadline reminder** (Accept) | As above: invitation row, enforced `dueAt`, `hasReminderWindow({ deadline: dueAt, from: acceptedAt })` | Accept's; same single send | `invitation.closed` (`02`) | As above | 13, 14 | `resolve-deadline-jobs-on-entry` |
| **Reminder job wake** | `resolveDeadlineJobDecision` on the locked row, database clock: status and anchor equal `deadlineAt` | One transaction per decision step; `lockAssessmentById`; no write | In-run `step.sendEvent`: the next hop, or the send event `assessment-<kind>-<assessmentId>-<deadlineAtMs>` | `Stale` / `Waiting` / `Hop` as `02`. A replayed step re-sends the same id. Row not found is retriable within `ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS`. 20 retries, `onFailure` logs, re-send tool recovers | 14 | `resolve-deadline-job-decision` (`ReminderDue`, `Stale` rows), `resolve-deadline-job-target-at` |
| **Cancel reminder runs** | Accept, Decline, Cancel from `invited` → `invitation.closed`; Submit, Cancel from `accepted`/`in_progress` → `deadline.closed` | — | `02`'s senders, best effort | A missed cancel wakes to `Stale` | — | — |
| **Send closure email** (expiry run) | `closureEmailKind` from the decision: `InvitationExpired`, `DeadlineExpired` with an enforced `dueAt` and an invitation, or `AlreadyApplied` | The expiry step's transaction (`02`) | In-run `step.sendEvent` `assessment-<kind>-<assessmentId>` | Durable within the run: a replay reaches `AlreadyApplied` and re-sends the same id, dropped within 24h, `AlreadySent` after | 6, 7 | `resolve-deadline-job-decision` (`closureEmailKind` per outcome) |
| **Send, `InvitationLink`** (3) | Helper under `lockAssessmentById`, including `invitationReminderSentAt IS NULL` | `04`'s `adoptInvitationLink` | `sendEmail`, then stamp `invitationReminderSentAt` where null, same step | `04`'s: a retry issues a fresh link and deletes the previous one; ineligible (incl. `AlreadySent`) → delete the captured row, no retry. Crash after Resend accepts, before the stamp → one duplicate whose older link is dead | **7**, **8**, keeps 1 | Rule 3 |
| **Send, `SignInLink`** (5, 6) | Helper under `lockAssessmentById`; for 6, `deadlineReminderSentAt IS NULL` | `confirmSignInLink`: ineligible → delete the captured `verification` row | `sendEmail`, then for 6 stamp `deadlineReminderSentAt` where null, same step | A retry issues another 15-minute link and leaves the earlier one to expire. Ineligible → nothing sent, no retry. Crash before the stamp → one duplicate reminder (6) | **7**, **8**, keeps 1 (never writes `currentLinkIdentifier`) | Rules 5 and 6 |
| **Send, `None`** (4, 7) | Helper under `lockAssessmentById`, including `closureEmailSentAt IS NULL` and the deadline-anchored window | `confirmClosureEmail` (read only) | `sendEmail` with idempotency key `${kind}-${assessmentId}`, then stamp `closureEmailSentAt` where null, same step | Same payload every attempt. Crash before the stamp → Resend dedupes by key if the SDK supports it, otherwise one duplicate | **7**, **8** | Rules 4 and 7 |
| **Company resend access link** | Manager; org scope; `canResendAccessLink` on the clock; shared budget | No DB write | `requestInvitationEmail` | An id per request, bounded by the budget; the send re-checks | 5, 7 | `can-resend-access-link` |
| **Public recovery, access branch** | Budget; rule 5 | No DB write | `requestInvitationEmail` | As above; the response is identical in every case | 7 | Rule 5 |

**Invariant 8.** Each of `invitationReminderSentAt`, `deadlineReminderSentAt` and `closureEmailSentAt` is set at most once, and only after Resend accepted that email: the only writer is `stampInvitationEmailSent`, which runs after `sendEmail` resolves and updates `WHERE <column> IS NULL`.

**Invariants 13 and 14 (`02`) cover the reminder jobs.** A reminder is scheduled in the transaction that commits the deadline it reminds about, whenever the window holds, and it acts only when the locked row still matches that deadline.

### Races

| Race | Resolution |
|---|---|
| Invitation reminder scheduled, then Accept, Decline or Cancel | The close event cancels the pending reminder run. If the cancel is missed (lost, or a hop created after it), the job wakes to `Stale`. `invitationReminderSentAt` stays null, which is harmless |
| Reminder job has sent its email event, then Accept | The send's `adoptInvitationLink` locks the row, gets `NotInvited`, deletes its captured link and sends nothing |
| Accept in the reminder send's minute | Accept and adopt lock the same row. If Accept commits first, the send gets `NotInvited`. If adopt commits first, Accept's revocation deletes the adopted link. The email goes out with a dead link, and the recovery page's **Send a new link** now sends an access link. Eligibility held when it was checked (`04`'s resend-vs-Accept race) |
| Deadline reminder scheduled, then Submit or Cancel | `deadline.closed` cancels the run; a missed cancel wakes to `Stale`. An email event already dispatched gets `NotAccepted`, and nothing is sent |
| A reminder job wakes seconds before its target by the database clock | `02`'s `Waiting`: the run sleeps and decides again. Nothing is dropped, because send-time eligibility has no `NotDue` |
| Issue or Accept sends the reminder, then the commit fails | The job finds no matching row: `Stale` on wake (the target is at least 24 hours out, well past `ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS`) |
| The first invitation send is delayed or never succeeds | The reminder wakes on time; the send returns `WindowTooShort` when `expiresAt − firstSentAt < 48h` or `firstSentAt` is null. No reminder, by design |
| Submit vs the deadline expiry | `02`: the submit claim holds the expiry until `claim + TTL + grace`. If the finalize commits first, the held run re-decides `Stale` and no closure email is owed. If the expiry commits (no claim, or the TTL passed), `DeadlineExpired` sends email 7 from that run |
| The expiry run replays after its transition committed | `AlreadyApplied` re-reports `closureEmailKind`. Within 24 hours the repeated id is dropped; later, the send finds `closureEmailSentAt` set and returns `AlreadySent` |
| The expiry job runs more than 24 hours after its deadline (outage beyond the retry window, paused quota, late `--stuck`) | The transition and freeze happen; the closure event is sent; the send returns `ClosureWindowPassed`. No late "Invitation expired" or "Deadline passed" |
| Resend accepted, then the process dies before the stamp | The column is still null, so the step's retry sends again: one duplicate. For 3 the duplicate's predecessor link is dead; for 6 both sign-in links die within 15 minutes; for 4 and 7 the idempotency key dedupes it at Resend if the SDK supports the key |
| The send function exhausts its retries | `04`'s `onFailure` logs `[assessments-invitation-email]`, and the column stays null. A reminder still ahead of its deadline is recovered by the re-send tool; a closure email is not |
| The re-send tool runs while a reminder chain is pending | The resolver skips a reminder whose column is set. Otherwise both chains converge on the grid and dedupe, or both reach `ReminderDue`; the second send gets `AlreadySent` |
| Company resend and candidate recovery at once | Both consume the one budget, and each send re-checks on its own |

---

## Schema changes

```ts
// assessment_invitation (02, 04) gains three sent-at columns. Each is set at most once,
// by the send function's conditional stamp after Resend accepts that email; acceptance,
// not delivery (08's deliveredAt).
invitationReminderSentAt: timestamp("invitation_reminder_sent_at"),
deadlineReminderSentAt: timestamp("deadline_reminder_sent_at"),
closureEmailSentAt: timestamp("closure_email_sent_at"),
```

The columns are the durable dedupe for these emails. Inngest drops a repeated event id for only 24 hours, and Resend keeps an idempotency key for 24 hours. A column still stops a duplicate when:

- an expiry run replays after that window and reaches `AlreadyApplied` again;
- the re-send tool starts a second reminder chain (`--backfill`, `--assessment`), or two chains fail to converge within 24 hours;
- two sends of the same kind for one assessment arrive for any other reason.

They also give the entry resolver its "not already sent" check and back invariant 8.

No enum and no index: nothing queries by these columns. Reads go through the invitation's unique `assessmentId`.

> After editing `schema.ts`, merge `origin/main`, then run `bun run db:generate` and, when ready, `bun run db:migrate`.

---

## UI

Company, `src/app/org/[orgSlug]/assessments/[assessmentId]/components/`:

- **`resend-access-link-button.tsx`** (new, client). It follows `04`'s `resend-invitation-button.tsx`: an outline `Button` with Phosphor `PaperPlaneTilt` and `cursor-pointer`. It calls `resendWorkspaceAssessmentAccessLink`. On success it toasts "A sign-in link is on its way to the candidate" with `sonner`; otherwise it shows `result.error.message` (not resendable, or rate-limited). Then `router.refresh()`. There is no confirmation dialog, because resending is harmless and budgeted. The link is never shown.
- **`assessment-detail-panel.tsx`**: mount it for managers when `detail.actions.canResendAccessLink`, beside `CancelAssessmentButton`, where `04` mounts **Resend invitation**. The two are exclusive by status, and the button is hidden for legacy assessments. `02`'s `RefreshAtInstant` re-renders an open page at `dueAt`, so the button disappears at the deadline without a reload.

Candidate: nothing new on screen. `04`'s **Send a new link** button is unchanged; only `requestAssessmentLinkRecovery` widens. A signed-in candidate has no need to resend.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `assessment_invitation.invitationReminderSentAt`, `deadlineReminderSentAt`, `closureEmailSentAt` |
| `src/lib/enums/assessments.ts` | `InvitationEmailKind` + 5; `InvitationEmailEligibility` + 6; `InvitationEmailTrigger` + `AccessLinkResend`, `Reminder`, `Closure`; `AssessmentDeadlineJob` (`02`) + `InvitationReminder`, `DeadlineReminder`; `AssessmentDeadlineJobOutcome` (`02`) + `ReminderDue`; **new** TS-only `InvitationEmailLinkMode` |
| `src/lib/enums/email.ts` (`01`) | `EmailTemplateKind` + 5 |
| `src/lib/types/assessments.ts` | `InvitationEmailSnapshot` + 6 fields; `DeadlineJobsOnEntryInput` (`02`) + `hasInvitation`, `acceptedAt`, `firstSentAt`, `invitationReminderSentAt`, `deadlineReminderSentAt`, `now`; `AssessmentDeadlineJobDecision` / `AssessmentDeadlineJobResult` (`02`) + `closureEmailKind`, `reminderEmailKind`; `CompanyAssessmentActions` + `canResendAccessLink`; `AccessLinkResendInput`; `ReminderWindowInput` |
| `src/lib/types/email.ts` (`01`) | Five props types and `EmailTemplateInput` members; optional `idempotencyKey` on `SendEmailInput` and `OutboundEmail` |
| `src/lib/constants/assessments.ts` | `ASSESSMENT_REMINDER_LEAD_MS`, `ASSESSMENT_REMINDER_MIN_WINDOW_MS`, `ASSESSMENT_CLOSURE_EMAIL_WINDOW_MS`, `INVITATION_EMAIL_LINK_MODE_BY_KIND` |
| `src/lib/constants/inngest-events.ts` | `INNGEST_EVENT_ASSESSMENT_INVITATION_REMIND`, `INNGEST_EVENT_ASSESSMENT_DEADLINE_REMIND` |
| `src/lib/errors/assessments.ts` | `AssessmentAccessLinkNotResendableError` |
| `src/lib/schemas.ts` | `assessmentInvitationSendEventSchema`: `kind` widens; `resendAssessmentAccessLinkSchema` |
| `src/lib/helpers/assessments/resolve-invitation-email-eligibility.ts` (`04`) | Rules 3–7 |
| `src/lib/helpers/assessments/has-reminder-window.ts`, `can-resend-access-link.ts` | **new**: pure, tested |
| `src/lib/helpers/assessments/resolve-deadline-jobs-on-entry.ts`, `resolve-deadline-job-target-at.ts`, `resolve-deadline-job-decision.ts` (`02`) | Reminder schedules; reminder targets; `ReminderDue`, `reminderEmailKind`, `closureEmailKind` |
| `src/lib/helpers/assessments/resolve-company-assessment-actions.ts` (`02`) | `canResendAccessLink` |
| `src/lib/helpers/assessments/build-invitation-email-event-id.ts` (`04`) | `AccessLinkResend`, `Reminder` and `Closure` triggers |
| `src/server/services/assessments/issue-assessment.ts`, `accept-assessment.ts` (`02`); `src/server/services/assessment-invitations/insert-invited-assessment.ts` (`04`) | Pass the entry resolver's new inputs; the composed send carries the reminder job |
| `src/server/services/assessments/resend-assessment-deadline-jobs.ts` (`02`) | Pass reminder inputs; `Backfill` also selects open `invited` rows with an invitation |
| `src/server/services/assessment-invitations/resend-assessment-access-link.ts`, `confirm-sign-in-link.ts`, `confirm-closure-email.ts` | **new** |
| `src/server/services/assessment-invitations/send-invitation-email.ts` (`04`) | Branch on link mode; template by kind; idempotency key for 4 and 7 |
| `src/server/services/assessment-invitations/helpers.ts` (`04`) | `stampInvitationEmailSent` (replaces `04`'s inline `firstSentAt` stamp); snapshot reads the new fields |
| `src/server/services/email/send-email.ts`, `src/server/email/resend-email-transport.ts` (`01`) | Forward `idempotencyKey` to `resend.emails.send` |
| `src/server/services/assessment-invitations/request-invitation-email.ts` (`04`) | `AccessLinkResend` trigger |
| `src/server/services/assessment-invitations/request-assessment-link-recovery.ts` (`04`) | Access-link branch |
| `src/server/services/email/render-email.tsx` (`01`) | Five cases and subjects |
| `src/server/email/templates/invitation-reminder-email.tsx`, `invitation-expired-email.tsx`, `access-link-email.tsx`, `deadline-reminder-email.tsx`, `deadline-passed-email.tsx` | **new** |
| `workers/workflows/assessments/remind-invitation.ts`, `remind-deadline.ts` | **new**: reminder job functions, `cancelOn` their close event |
| `workers/workflows/assessments/expire-invitation.ts`, `expire-at-deadline.ts` (`02`) | `send-closure-email` step |
| `workers/workflows/inngest-client.ts` | `InngestEvents` gains the two reminder events |
| `workers/workflows/functions.ts` | Register `remindAssessmentInvitationFunction`, `remindAssessmentDeadlineFunction` |
| `src/app/org/[orgSlug]/actions.ts` | `resendWorkspaceAssessmentAccessLink` |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/components/resend-access-link-button.tsx`, `assessment-detail-panel.tsx` | **new** / mount |
| `tests/unit/assessments/resolve-invitation-email-eligibility.test.ts` (`04`) | Rules 3–7 |
| `tests/unit/assessments/has-reminder-window.test.ts`, `can-resend-access-link.test.ts` | **new** |
| `tests/unit/assessments/resolve-deadline-jobs-on-entry.test.ts`, `resolve-deadline-job-target-at.test.ts`, `resolve-deadline-job-decision.test.ts`, `resolve-company-assessment-actions.test.ts`, `assessment-timing-constants.test.ts` (`02`) | Reminder cases; `closureEmailKind`; `canResendAccessLink`; the reminder constants relation |
| `tests/unit/assessments/build-invitation-email-event-id.test.ts` (`04`) | New triggers |
| `tests/unit/email/render-email.test.tsx` (`01`) | Five kinds: subject without a URL, zone and UTC labels, escaped brief title |

No new env.

---

## Key decisions

**Every owed email is scheduled with the state change that owes it.** Reminders are deadline jobs sent inside the Issue and Accept transactions; closure emails are sent from the run that committed the expiry. A failed schedule rolls the state back, and nothing sweeps (README, Emails).

**Reminders are deadline jobs, not delayed sends.** Carrying `deadlineAt` lets a reminder verify its anchor, hop past the free plan's 7-day cap on the shared grid, decide on the database clock, and be cancelled by a close event without touching the shared send function.

**Timing belongs to the job; state belongs to the send.** The job decides when (database clock, `Waiting`, `Hop`). The send decides whether (status, window, column) under the lock at `new Date()`. So there is no `NotDue` at send time.

**One window helper at schedule and at send.** `hasReminderWindow` is the 48-hour rule for both reminders. The invitation reminder is scheduled on `expiresAt − now` and sent on `expiresAt − firstSentAt`, the stricter test.

**Send, then stamp.** The column is set only after Resend accepts the email, in the same step, with `WHERE <column> IS NULL`. The worst case is one duplicate when the process dies between acceptance and the stamp. That is the same at-least-once trade `04` makes with `firstSentAt`, and one extra reminder is cheaper than a missing "Deadline passed".

**Deterministic event ids, durable columns.** Reminder and closure sends have ids fixed by assessment, kind and anchor, so replays dedupe at Inngest. The sent-at columns carry the dedupe past Inngest's 24-hour window and across re-sent chains.

**An idempotency key only where the payload repeats.** Kinds 4 and 7 carry no link, so every attempt is byte-identical and a Resend key can absorb the crash-before-stamp duplicate. Link-bearing kinds regenerate their link on retry, which `01` rules out for keys.

**A 24-hour closure window anchored on the deadline.** "Invitation expired" a week late is noise. `closedAt` moves with a late job, so only the deadline bounds lateness.

**Closure emails go through `04`'s send function.** They share the per-assessment send queue with resends, and an email failure retries the send run, not the expiry.

**Access links follow the clock and are untracked short sign-in links.** They sign into the account and the page enforces state. Invariant 1 stays true because only invitation links touch `currentLinkIdentifier`. A candidate in `SubmissionPending` signs in with GitHub.

---

## Rejected alternatives

- **A cron that selects owed emails.** `02` rejects sweeps: the selects grow with history, and the commit/enqueue gap needs a sweep for every owed email.
- **Closure emails sent after commit by the service that wrote `expired`.** A crash between commit and enqueue loses the email. The expiry run's `step.sendEvent` is durable within the run.
- **A delayed send of `assessment/invitation.send` at `t − 24h`.** It carries no anchor to verify, can't hop past the 7-day cap, and could only be cancelled by cancelling resends too.
- **`cancelOn` on the shared send function.** `deadline.closed` from Submit would cancel an access link requested just before it, and `invitation.closed` would cancel in-flight resends.
- **`NotDue` at send time.** A reminder that woke seconds early by another clock would be dropped for good, because ineligible sends are not retried.
- **Scheduling each reminder with a long `step.sleepUntil` run.** One run held open per assessment, cancel plumbing, and the 7-day cap anyway (`02`).
- **Sending the closure email as a step inside the expiry run.** It bypasses `04`'s per-assessment send queue and ties an email's retries to the expiry run.
- **Anchoring the closure window on `closedAt`.** A job delayed by an outage or a paused quota writes a fresh `closedAt` and would send the email days late.
- **No closure window.** A `--stuck` recovery after a long outage would email every candidate about deadlines long past.
- **Claiming a column before the send (at most once).** A failed send would lose the email for good, silently. Send-then-stamp costs at most one rare duplicate.
- **Access links during `SubmissionPending`.** A 15-minute link inside a 15-minute claim helps little, and every accepted candidate can sign in with GitHub.
- **Tracking the access link in `currentLinkIdentifier`.** It breaks invariant 1 for a credential that grants nothing assessment-specific.
- **A long-lived link in the deadline reminder.** The decision log rejects day-long sign-in credentials in an inbox. A dead link lands on recovery, one click from a fresh one.

---

## Verification

Hand-editing `expires_at` or `due_at` orphans the pending jobs, which then return `Stale`. Each manual step below writes whole-second values and then runs `bun run ops:send-deadline-jobs --assessment=<id>` to schedule jobs for the edited row (`02`, Verification, Manual deadline tests). Due dates must stay on or after `ASSESSMENT_DEADLINE_ENFORCED_FROM`.

1. `bun run check` passes. `db:generate` emits three nullable columns on `assessment_invitation` and nothing else.
2. Unit tests, table-driven, one row per case:
   - `resolve-invitation-email-eligibility`: every new kind with no invitation → `NoInvitation`, and every wrong status → its status result. Rule 3: `now == expiresAt` → `InvitationClosed`, `expiresAt − 1ms` → `Eligible` (no `NotDue` at any `now`); a window of exactly 48h → `Eligible`, `48h − 1ms` → `WindowTooShort`; `firstSentAt` null → `WindowTooShort`; column set → `AlreadySent`. Rule 4: `acceptedAt` set → `NotClosedByExpiry`; `now == expiresAt + 24h` → `ClosureWindowPassed`, 1 ms earlier → `Eligible`, whatever `closedAt` is; column set → `AlreadySent`. Rule 5: `accepted` and `in_progress` at `now == dueAt` → `DeadlinePassed`, `dueAt − 1ms` → `Eligible`; `in_progress` past `dueAt` with a live claim → `DeadlinePassed`; `submitted` past `dueAt` → `Eligible`. Rule 6: as rule 3 against `dueAt`/`acceptedAt`/`deadlineReminderSentAt`, plus `dueAt` before `ASSESSMENT_DEADLINE_ENFORCED_FROM` → `DeadlineNotEnforced`. Rule 7: `acceptedAt` null → `NotClosedByExpiry`; `dueAt == ASSESSMENT_DEADLINE_ENFORCED_FROM` → `Eligible`, 1 ms earlier → `DeadlineNotEnforced`; `now == dueAt + 24h` → `ClosureWindowPassed`. `04`'s kinds 1 and 2 are unchanged.
   - `has-reminder-window`: exactly 48h → true, 1 ms less → false.
   - `resolve-deadline-jobs-on-entry`: Issue with a 48h window → `InvitationExpiry` + `InvitationReminder`, 1 ms less → only `InvitationExpiry`; Accept with a 48h window, an enforced `dueAt` and an invitation → three jobs; no invitation, an unenforced `dueAt`, a set column or a passed deadline → no reminder; `firstSentAt` set → the window is measured from it.
   - `resolve-deadline-job-target-at`: reminders → `deadlineAt − 24h`.
   - `resolve-deadline-job-decision`: reminder at `targetAt − 1ms` → `Hop` or `Waiting`, at `targetAt` → `ReminderDue` with its kind; a different anchor, or accepted / submitted / expired → `Stale`; `closureEmailKind` for `InvitationExpired`, for `DeadlineExpired` with and without an invitation row, for `AlreadyApplied` on each expiry, and null for `Frozen` and `Held`.
   - `can-resend-access-link`: true only for `accepted`/`in_progress` with an invitation and clock `OnTime`; false at clock `DeadlinePassed`, for `submitted`, and with `invitation: null` (legacy).
   - `build-invitation-email-event-id`: `Reminder` → `assessment-<kind>-<id>-<deadlineAtMs>`, `Closure` → `assessment-<kind>-<id>`; ids differ by kind; a per-request id for 2 and 5.
   - `assessment-timing-constants`: `ASSESSMENT_REMINDER_MIN_WINDOW_MS − ASSESSMENT_REMINDER_LEAD_MS > ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS`.
3. Ask the user to start the stack with `01`'s console transport.
4. **Scheduling.** Invite with a 7-day expiry. The Inngest dev server shows `assessment/invitation.remind` with `ts = expires_at − 24h` beside `02`'s invitation expiry, sent by the same Issue. Invite with a 1-day expiry: no reminder event.
5. **Invitation reminder.** On an invited assessment, set `first_sent_at` to 3 days ago and `expires_at` to now + 23 hours (whole seconds), then run `--assessment=<id>`. The reminder run returns `ReminderDue`, one reminder is printed with a new link, `invitation_reminder_sent_at` is set, `current_link_identifier` has changed, and the older link lands on recovery. Run `--assessment=<id>` again: no reminder event is sent (column set).
6. **Cancellation.** Invite with a 7-day expiry, then Decline. The pending reminder run shows Cancelled, or returns `Stale` if cancellation doesn't stop future runs (`02`, Verification).
7. **Invitation expired.** Set `expires_at` to 5 minutes ago and run `--assessment=<id>`. The expiry run writes `expired`, its `send-closure-email` step sends `assessment-invitation_expired-<id>`, one email with no link and the `expires_at` time is printed, and `closure_email_sent_at` is set. Replay the expiry step from the dev UI: `AlreadyApplied`, the repeated id is dropped, and nothing is printed.
8. **Closure window.** On another invited assessment, set `expires_at` to 25 hours ago and run `--assessment=<id>`. The row becomes `expired` and the closure event is sent, but the send returns `ClosureWindowPassed`, nothing is printed, and the column stays null.
9. **Deadline reminder.** Accept an assessment whose `due_at − accepted_at ≥ 48h` and confirm `assessment/deadline.remind` is scheduled at `due_at − 24h`. Set `accepted_at` to 3 days ago and `due_at` to now + 23 hours, then run `--assessment=<id>`. Confirm one deadline reminder whose link signs in and lands on `/dashboard/assessments/[id]`, with `current_link_identifier` still null and `deadline_reminder_sent_at` set.
10. Send that deadline reminder's `assessment/invitation.send` event again from the dev UI with a new id: the run reports `AlreadySent`, nothing is printed, and no captured `verification` row remains. On another assessment, run `--assessment=<id>` for a reminder due now, submit before its send runs (pause the send function), and confirm `NotAccepted` with nothing sent and the column still null.
11. **Failed send.** Ask the user to stop the Hono server, let a closure email event arrive, and restart it within minutes: the send run retries and one email is printed. With retries lowered locally and a thrown error, once retries are exhausted one `[assessments-invitation-email]` line is logged and the column stays null.
12. **Deadline passed.** Set an `in_progress` assessment's `due_at` a few minutes ahead and run `--assessment=<id>`. At `due_at + 2 minutes` the expiry run freezes and prints one "Deadline passed" email with the `due_at` time. On another, submit with a pull request opened before `due_at` just before it: `submitted`, the expiry run is cancelled or `Stale`, and no email is sent.
13. As a manager on an `in_progress` assessment, click **Resend access link** and confirm the email and the toast. Exhaust the budget and confirm the error, and that **Send a new link** for the same assessment is also limited while answering the same message. With the page open across `due_at`, the button disappears without a reload.
14. From a used link after Accept, use **Send a new link** on `/login?callbackURL=…&assessment=<id>&error=…` and confirm an access link goes to the invitation's recipient. Repeat after submitting and confirm it still sends. During a live claim past `due_at`, and on an `expired` assessment, confirm nothing is sent and the response is the same.
15. On a legacy assessment past its enforced `due_at`, after `--backfill`: the deadline expiry job expires and freezes it, prints no email, schedules no reminder, and sets no sent-at column (it has no invitation row). **Resend access link** is absent.
16. **Backfill.** On a copy with an `invited` and an `accepted` assessment issued after `02` without reminder jobs, run `bun run ops:send-deadline-jobs --backfill`: each gets its reminder job when its window holds, and a second run in the same grid step is deduplicated.

---

## Open questions

- **Resend idempotency key support.** Kinds 4 and 7 pass `idempotencyKey: ${kind}-${assessmentId}`. Confirm the installed `resend` SDK accepts it on `emails.send` when the package is installed. Proposed default: if unsupported, omit the key and accept the rare crash-before-stamp duplicate.
- **A permanently rejected address.** `EmailSendRejectedError` is non-retriable: the send run fails once, `04`'s `onFailure` logs it, and the column stays null. Nothing sends it again unless the re-send tool re-schedules a reminder. Proposed default: accept; the progress timeline (`08`) still shows the closure.
- **A closure email lost after its retries.** The re-send tool schedules nothing for `expired` rows, so a closure email whose send run exhausted 20 retries is not recovered. Proposed default: accept; it is logged, and the candidate's page shows the closed view.
- **Reminder right after a company resend.** A resend at `expiresAt − 25h` is followed an hour later by a reminder with another new link. Proposed default: send it anyway (the window is anchored on `firstSentAt`, per the README).
- **A delayed first send suppresses the reminder.** A first send that lands less than 48 hours before `expiresAt` returns `WindowTooShort` at the reminder. Proposed default: accept (decision log: no reminder straight after the candidate first hears of the invitation).
- **The shared budget can be spent through the public action** by anyone holding the assessment id, delaying a company resend. Ids are UUIDs that appear only in the candidate's own links. Proposed default: accept (`04`'s open question on a per-IP limit covers the same surface).
- **Closure window value.** `ASSESSMENT_CLOSURE_EMAIL_WINDOW_MS = 24h` from the deadline. Proposed default: 24h. It covers the grace, a claim hold and the deadline jobs' 20-retry window, and a later email no longer reads as news.
- **Re-running `--backfill` to recover reminders** starts a new chain for every open row. Proposed default: run it only after an outage longer than the retry window; chains dedupe on the grid, and the columns stop duplicate emails.
