# 07 — Reminders and Closure Emails

## Goal

Send emails 3–7 of the README email table: the invitation reminder, "Invitation expired", the access link, the deadline reminder, and "Deadline passed". The expiry cron from `02` (`assessments-expire-overdue`) gains read-only steps after its expiries and `04`'s initial-send sweep. It selects the closure emails, then the reminders, that are still owed (sent-at column null and eligible), and enqueues one send each to `04`'s `assessments-send-invitation-email` with a time-bucketed event id. The send re-checks `resolveInvitationEmailEligibility` under the row lock, sends, and only then stamps the email's column. The cron writes nothing. The company gets **Resend access link**, and the public **Send a new link** sends an access link once the candidate has accepted.

Every owed email here is re-derived from database state (the sent-at columns), never from "the transition committed in this run" (README, Emails). Within its window an owed email is never silently lost: a failed send leaves its column null, and a later tick enqueues it again. The worst case is one duplicate, when the process dies between Resend accepting the email and the stamp (at least once, like `04`'s `firstSentAt`). Legacy assessments (no `assessment_invitation` row) get none of these emails.

## Depends on

`04-invite-by-email.md`:
- `INNGEST_EVENT_ASSESSMENT_INVITATION_SEND`, `assessmentInvitationSendEventSchema`, and `sendAssessmentInvitationEmailFunction` (`assessments-send-invitation-email`, per-assessment concurrency 1).
- `requestInvitationEmail`, its event-id policy (`buildInvitationEmailEventId`), and the 5-minute bucket `ASSESSMENT_INVITATION_SEND_SWEEP_BUCKET_MS`.
- `sendInvitationEmail`: `findInvitationSendTarget` → `captureMagicLink` → `adoptInvitationLink` → `sendEmail` → stamp (`firstSentAt` where null).
- `lockAssessmentById`, `buildInvitationLinkRoutes`, `hashMagicLinkToken`.
- `resolveInvitationEmailEligibility(kind, snapshot, now)`, with snapshot `{ status, invitationExpiresAt, firstSentAt }` and results `NoInvitation` / `NotInvited` / `InvitationClosed` / `AlreadySent` / `Eligible`.
- `canResendInvitation`, `consumeAssessmentLinkResendBudget` with `AssessmentLinkResendRateLimitError`, `requestAssessmentLinkRecovery`, the public `requestNewAssessmentLink`, `resend-invitation-button.tsx`, `formatInvitationTime`, and the initial-send sweep step.

`02-invitation-record-and-deadlines.md`:
- `expireOverdueAssessmentsFunction` (`assessments-expire-overdue`, `concurrency: { limit: 1 }`), with steps `list-overdue`, `expire-${id}` and `freeze-expired`.
- `expireAssessment` outcomes, which this PR does not read.
- `isDeadlinePassed`, `isDeadlineEnforced({ dueAt })` (the one reader of `ASSESSMENT_DEADLINE_ENFORCED_FROM`), and `ASSESSMENT_EXPIRY_BATCH_SIZE`.
- `resolveCompanyAssessmentActions({ assessment: { status, dueAt, acceptedAt }, invitation: { expiresAt } | null, now }) → CompanyAssessmentActions`.

`03-magic-link-sign-in.md`: `MAGIC_LINK_EXPIRES_IN_SECONDS` (15 minutes). `01-email-foundation.md`: `sendEmail`, `SendEmailInput`, `EmailTemplateKind`, `EmailTemplateInput`, `renderEmail`, the Resend transport.

**Resend tags (merge order).** `08-assessment-progress.md` tags every `sendEmail` call in the invitation series with `assessment_invitation_id` and `email_kind`. Whichever of `07` and `08` merges second adds the tags to the other's send paths: if `08` merges first, this PR passes them on all three link-mode branches below; if this PR merges first, `08` adds them.

Existing: `transitionAssessment`, `step.sendEvent` in workflows (`workers/workflows/github/ingest-account.ts`), `createAuthenticatedAction`, `cancel-assessment-button.tsx`.

---

## Email kinds and eligibility

`InvitationEmailKind` (`src/lib/enums/assessments.ts`, `04`) gains `InvitationReminder`, `InvitationExpired`, `AccessLink`, `DeadlineReminder` and `DeadlinePassed`. Each kind has one link mode, set in `INVITATION_EMAIL_LINK_MODE_BY_KIND` (`src/lib/constants/assessments.ts`):

| # | Kind | `InvitationEmailLinkMode` | Link | Sent-at column |
|---|---|---|---|---|
| 1, 2 | `Invitation`, `InvitationResent` (`04`) | `InvitationLink` | adopted into `currentLinkIdentifier`, expires at `invitation.expiresAt` | `firstSentAt` (`04`) |
| 3 | `InvitationReminder` | `InvitationLink` | `04`'s adopt path: replaces the current link, same expiry | `invitationReminderSentAt` |
| 4 | `InvitationExpired` | `None` | — | `closureEmailSentAt` |
| 5 | `AccessLink` | `SignInLink` | 15-minute magic link to `/dashboard/assessments/[id]` | — (on demand) |
| 6 | `DeadlineReminder` | `SignInLink` | as 5 | `deadlineReminderSentAt` |
| 7 | `DeadlinePassed` | `None` | — | `closureEmailSentAt` |

### Extending `04`'s helper

`resolveInvitationEmailEligibility(kind, snapshot, now) → InvitationEmailEligibility` keeps `04`'s signature and file (`src/lib/helpers/assessments/resolve-invitation-email-eligibility.ts`) with two extensions:

- **Snapshot** (`InvitationEmailSnapshot`, `src/lib/types/assessments.ts`). It gains `acceptedAt`, `dueAt`, `closedAt`, `invitationReminderSentAt`, `deadlineReminderSentAt` and `closureEmailSentAt`. `invitationExpiresAt === null` still means no invitation row.
- **Results.** `InvitationEmailEligibility` gains `NotDue`, `WindowTooShort`, `NotAccepted`, `DeadlinePassed`, `NotClosedByExpiry`, `DeadlineNotEnforced` and `ClosureWindowPassed`. Kinds 3, 4, 6 and 7 reuse `04`'s `AlreadySent` when their column is set.

The rules are evaluated top to bottom; the first match is the result. "Passed" is always `isDeadlinePassed`.

| Kind | Rule |
|---|---|
| all | `invitationExpiresAt === null` → `NoInvitation` |
| 3 `InvitationReminder` | status ≠ `invited` → `NotInvited` · `expiresAt` passed → `InvitationClosed` · `expiresAt − ASSESSMENT_REMINDER_LEAD_MS` (24h) not passed → `NotDue` · `firstSentAt === null` or `expiresAt − firstSentAt < ASSESSMENT_REMINDER_MIN_WINDOW_MS` (48h) → `WindowTooShort` · `invitationReminderSentAt !== null` → `AlreadySent` · else `Eligible` |
| 4 `InvitationExpired` | status ≠ `expired`, or `acceptedAt !== null` → `NotClosedByExpiry` · `closedAt + ASSESSMENT_CLOSURE_EMAIL_WINDOW_MS` (24h) passed → `ClosureWindowPassed` · `closureEmailSentAt !== null` → `AlreadySent` · else `Eligible` |
| 5 `AccessLink` | `submitted` → `Eligible` · status ∉ {`accepted`, `in_progress`} or `dueAt === null` → `NotAccepted` · `dueAt` passed → `DeadlinePassed` · else `Eligible` |
| 6 `DeadlineReminder` | status ∉ {`accepted`, `in_progress`}, or `acceptedAt`/`dueAt` null → `NotAccepted` · `dueAt` passed → `DeadlinePassed` · `dueAt − 24h` not passed → `NotDue` · `dueAt − acceptedAt < 48h` → `WindowTooShort` · `deadlineReminderSentAt !== null` → `AlreadySent` · else `Eligible` |
| 7 `DeadlinePassed` | status ≠ `expired`, or `acceptedAt === null` → `NotClosedByExpiry` · `isDeadlineEnforced({ dueAt })` is false → `DeadlineNotEnforced` · `closedAt + 24h` passed → `ClosureWindowPassed` · `closureEmailSentAt !== null` → `AlreadySent` · else `Eligible` |

So each owed email has a window: invitation reminder `expiresAt − 24h ≤ now < expiresAt`; deadline reminder `dueAt − 24h ≤ now < dueAt`; closure emails `closedAt ≤ now < closedAt + 24h`.

This table reads the README table in three ways, so that the cron's select and the send call one function:

- **"At `t − 24h`" is folded into the reminder rules** (`NotDue`). The select and the send check then agree, and `now == t − 24h` is a test boundary.
- **"Not yet sent" means the column is null.** A column is set only after the transport accepts that email, in the send step, so the select and the send read the same predicate.
- **The closure window (24h from `closedAt`) is part of rules 4 and 7.** It stops an email for an assessment that closed long ago: after downtime, or on the first deploy of this PR, when older `expired` rows with invitations exist. It also skips a send that sat in a queue past the window.

`firstSentAt` anchors the invitation window, not `lastSentAt`, so a company resend neither suppresses nor postpones the reminder.

**Legacy assessments** fail every kind with `NoInvitation`. Every owed-email select inner-joins `assessment_invitation`, and the company and recovery paths need the row. A legacy assessment expired by `02`'s cron gets no closure email, and no legacy assessment gets a reminder or an access link.

---

## The expiry cron, extended

`02`'s function is unchanged up to `freeze-expired`, and `04` appends its initial-send sweep. This PR appends read-only steps after both. The cron writes no email column:

```text
id: "assessments-expire-overdue"   concurrency: { limit: 1 }   cron: ASSESSMENT_EXPIRY_CRON (*/5)
  step.run("list-overdue")                     (02)
  step.run(`expire-${assessmentId}`)           (02)  one per id
  step.sendEvent("freeze-expired")             (02)
  step.run("sweep-unsent-invitations")         (04)
  step.run("read-owed-email-clock")            ← 07: new Date().toISOString(), memoized
  step.run("list-owed-closure-emails")         ← 07: executeListOwedInvitationEmailsActivity({ target: Closure, now })
  step.run("list-owed-invitation-reminders")   ← 07: … target: InvitationReminder
  step.run("list-owed-deadline-reminders")     ← 07: … target: DeadlineReminder
  step.sendEvent("enqueue-owed-emails")        ← 07: one batch; skipped when empty
      name: INNGEST_EVENT_ASSESSMENT_INVITATION_SEND
      data: { assessmentId, kind }
      id:   assessment-<kind>-<assessmentId>-<bucket>
            bucket = floor(now / ASSESSMENT_INVITATION_SEND_SWEEP_BUCKET_MS)   (5 minutes)
```

- **Order.** Expiries run first, so an assessment expired on this tick is `expired` before any select reads it. It is selected for its closure email on the same tick and fails both reminder rules. `04`'s initial-send sweep runs next. Closure selects precede reminder selects, so a full reminder batch can't delay a closure email. `04`'s sweep and these selects take disjoint rows: the sweep takes `firstSentAt IS NULL`, and reminder 3 needs a non-null `firstSentAt`.
- **Why enqueue, not send in-run.** A tick can already hold up to `2 × ASSESSMENT_EXPIRY_BATCH_SIZE` expiry steps. Three more batches of per-email steps would push a run toward Inngest's step limit. Enqueueing also puts these sends behind `04`'s per-assessment concurrency, the same queue as resends.
- **Event ids** come from `04`'s pure `buildInvitationEmailEventId(request)`, which this PR extends with an `Owed` trigger (`{ assessmentId, kind, now }`) so the cron and `requestInvitationEmail` share one id policy. The id is bucketed on the memoized clock, like `04`'s `Sweep`: a replayed step re-sends identical ids and Inngest drops them, while a send that failed is enqueued again under the next tick's bucket. A per-assessment id would be deduplicated by Inngest for 24 hours, the whole window, so a failed send could never be re-enqueued.

### Selecting owed emails

`listOwedInvitationEmails({ target, now, limit })` lives in `src/server/services/assessment-invitations/list-owed-invitation-emails.ts`. `target` is `OwedInvitationEmailTarget` (`Closure`, `InvitationReminder`, `DeadlineReminder`), and the result is `OwedInvitationEmail[]` (`{ assessmentId, kind }`). It reads only.

1. **Select** with the query builder, from `assessment` inner-joined to `assessment_invitation`:
   - Status: `expired` for `Closure`, `invited` for `InvitationReminder`, `accepted`/`in_progress` for `DeadlineReminder`.
   - The kind's column `IS NULL` (`closureEmailSentAt`, `invitationReminderSentAt`, `deadlineReminderSentAt`).
   - A coarse window: `closedAt > now − 24h`; or `expiresAt` in `(now, now + 24h]`; or `dueAt` in `(now, now + 24h]`.
   - Order by that column, `LIMIT ASSESSMENT_OWED_EMAIL_BATCH_SIZE`.
2. **Filter** in memory. Derive the kind: `Closure` → 4 when `acceptedAt` is null, else 7. Keep rows where `resolveInvitationEmailEligibility(kind, snapshot, now)` is `Eligible`. The 48-hour and enforcement rules live only in the helper.

Nothing is written. Rows left over from a full batch are selected on the next tick, well inside each 24-hour window. A row whose send is still queued is selected again too; its second event queues behind the first and gets `AlreadySent`.

`workers/activities/assessments/list-owed-invitation-emails.ts`: `executeListOwedInvitationEmailsActivity` parses `now`, calls the service, and returns `OwedInvitationEmail[]`. That is ids and enum values only, JSON-safe, with no rows, links or addresses.

---

## Sending

The event payload (`assessmentInvitationSendEventSchema`, `{ assessmentId, kind }`) keeps `04`'s shape; only `kind` widens. The function (`assessments-send-invitation-email`, concurrency 1 per assessment) and its single `prepare-and-send` step are unchanged. `sendInvitationEmail` branches on `INVITATION_EMAIL_LINK_MODE_BY_KIND[kind]`. Every branch re-checks eligibility under the row lock, including the kind's column `IS NULL` (`AlreadySent` otherwise), then sends, then stamps:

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

**Retries.** A link-bearing kind (3, 6) captures a fresh link on every attempt and passes no idempotency key: `01` rejects keys for payloads that differ per attempt. A no-link kind (4, 7) has an identical payload on every attempt, so it passes the Resend idempotency key `${kind}-${assessmentId}`. This PR adds an optional `idempotencyKey` to `01`'s `SendEmailInput`; the Resend transport passes it to `resend.emails.send`, and the console transport ignores it. Resend keeps a key for 24 hours, the length of the closure window.

**Delivery is at least once.** A send that throws, exhausts its retries, or never runs leaves its column null, so the next tick inside the window enqueues it again under a new bucket. Within its window an owed email is never silently lost. The one duplicate is a process that dies between Resend accepting the email and the stamp: the retry, or the next tick, finds the column null and sends again. For kinds 4 and 7 the idempotency key absorbs that duplicate when the SDK supports it (Open questions). This matches `04`'s `firstSentAt` (README, invariant 8).

### Why the sign-in link is not tracked

`currentLinkIdentifier` exists so the platform can revoke the one link scoped to an **open invitation**, and invariant 1 ties it to `status = invited`. An access link is an ordinary sign-in link to the account, the same credential `03`'s "Email me a sign-in link" issues: single use, 15 minutes, granting only a session. What the candidate may do is decided by `resolveCandidateAssessmentView` when the page loads, so a closed assessment shows its closed view whatever link brought them in. There is nothing assessment-specific to revoke. Tracking the link would break invariant 1 once the assessment is `accepted`, and would make every exit from `accepted`/`in_progress` delete a credential that is already harmless.

Two access links can be live at once (a retried step, or two resends inside the budget). Both sign into the same account and both die within 15 minutes, the same exposure as the login page.

### Templates

Five react-email templates in `src/server/email/templates/`. Each is one `EmailTemplateKind` and one `EmailTemplateInput` member (`01`), with its props type in `src/lib/types/email.ts` and a case and subject in `renderEmail`. Times come from `formatInvitationTime({ instant, timeZone: invitation.timeZone })`, in the zone with UTC beside it. Company text is rendered only as React children (`01`).

| Template | Subject | Body |
|---|---|---|
| `invitation-reminder-email.tsx` | Reminder: your invitation to {briefTitle} expires {time} | Workspace, brief, expected hours, "Accept by {time}". **Open the invitation** (new invitation link). "This link works once. Earlier links for this invitation no longer work." |
| `invitation-expired-email.tsx` | Your invitation to {briefTitle} has expired | "{workspaceName}'s invitation expired at {time}." Contact the company if you still want to take it. No link |
| `access-link-email.tsx` | Your sign-in link for {briefTitle} | **Continue to your assessment**. "Works once, for 15 minutes." "Due {time}" when not `submitted`. After it expires, sign in at `/login` |
| `deadline-reminder-email.tsx` | {briefTitle} is due {time} | The due time. Open a pull request, then submit on the platform. **Continue to your assessment** (15 minutes). After that, sign in at `/login` |
| `deadline-passed-email.tsx` | The deadline for {briefTitle} has passed | "The deadline was {time}." Work can no longer be pushed or submitted, and read access to any repository remains. No link |

Subjects never contain a link. Workspace name, brief title and times are loaded inside the adopt or confirm transaction, never carried in the event. Every kind's `sendEmail` call carries `08`'s Resend tags (`assessment_invitation_id`, `email_kind`), added by whichever of `07` and `08` merges second; `08` counts only kinds 1–3 as delivery. Tags are fixed per invitation and kind, so a retried closure email's payload still matches its idempotency key.

---

## Resend access link and "Send a new link"

### Company

`src/lib/helpers/assessments/can-resend-access-link.ts` is pure: `canResendAccessLink({ assessment: { status, dueAt }, invitation: { expiresAt } | null, now }) → boolean`, the same clock input `02`'s `resolveCompanyAssessmentActions` takes. It is true only when `invitation !== null`, the status is `accepted` or `in_progress`, and `dueAt` is set and not passed. Legacy rows (no invitation) get no access link. `submitted` is excluded, following the README company table. The button and the service both read it: the button through `resolveCompanyAssessmentActions`, which forwards its input and returns the result as `CompanyAssessmentActions.canResendAccessLink`.

`resendAssessmentAccessLink({ organizationId, actorUserId, assessmentId })` in `resend-assessment-access-link.ts`, which mirrors `04`'s `resendAssessmentInvitation`:

1. `assertOrganizationRole` (manager).
2. `findAssessmentForOrganization` plus its invitation. Missing → `AssessmentNotFoundError`. `!canResendAccessLink` → `AssessmentAccessLinkNotResendableError`.
3. `consumeAssessmentLinkResendBudget({ assessmentId })`, the budget shared with emails 2 and 5. When it is spent → `AssessmentLinkResendRateLimitError`.
4. `requestInvitationEmail({ trigger: AccessLinkResend, assessmentId })`, a trigger this PR adds to `04`'s `InvitationEmailTrigger` (kind `AccessLink`). The event id is per request (`assessment-access-link-${assessmentId}-${requestId}`), like `InvitationResent`.

Action: `resendWorkspaceAssessmentAccessLink` in `src/app/org/[orgSlug]/actions.ts` (`createAuthenticatedAction`, `resendAssessmentAccessLinkSchema`).

### Candidate recovery

`requestAssessmentLinkRecovery({ assessmentId })` (`04`) gains its access-link branch:

1. `consumeAssessmentLinkResendBudget`. When it is spent, stop.
2. Read the assessment and invitation by id.
3. `canResendInvitation` → `InvitationResent` (`04`). Otherwise, if `resolveInvitationEmailEligibility(AccessLink, snapshot, now) === Eligible` (`accepted`/`in_progress` before `dueAt`, or `submitted`) → `requestInvitationEmail({ trigger: AccessLinkResend, assessmentId })`. Otherwise do nothing.

`requestNewAssessmentLink` keeps its single response and its recipient (`invitation.recipientEmail`). The two branches are disjoint by status.

---

## State handling

| Write / send | Guard | Transaction | After commit | Idempotency and retry | Invariants | Unit tests |
|---|---|---|---|---|---|---|
| **Select owed emails** (cron, closure and reminders) | Status, window and column `IS NULL` in SELECT; rules 3/4/6/7 via the helper | None: read only | Joins the `enqueue-owed-emails` batch | The clock is memoized, so a retried step reads with the same `now`. It writes nothing, so a replay can't lose or double anything | — | Rules 3, 4, 6 and 7 |
| **Enqueue owed emails** | Only ids returned by this run's select steps | — | — | A failed `sendEvent` retries alone. Bucketed ids dedupe a replayed batch within its tick. If the run fails before enqueueing, the columns are still null and the next tick enqueues under a new bucket | — | `build-invitation-email-event-id` |
| **Send, `InvitationLink`** (3) | Helper under `lockAssessmentById`, including `invitationReminderSentAt IS NULL` | `04`'s `adoptInvitationLink` | `sendEmail`, then stamp `invitationReminderSentAt` where null, same step | `04`'s: a retry issues a fresh link and deletes the previous one; ineligible (incl. `AlreadySent`) → delete the captured row, no retry. Crash after Resend accepts, before the stamp → one duplicate whose older link is dead | **7**, **8**, keeps 1 | Rule 3 |
| **Send, `SignInLink`** (5, 6) | Helper under `lockAssessmentById`; for 6, `deadlineReminderSentAt IS NULL` | `confirmSignInLink`: ineligible → delete the captured `verification` row | `sendEmail`, then for 6 stamp `deadlineReminderSentAt` where null, same step | A retry issues another 15-minute link and leaves the earlier one to expire. Ineligible → nothing sent, no retry. Crash before the stamp → one duplicate reminder (6) | **7**, **8**, keeps 1 (never writes `currentLinkIdentifier`) | Rules 5 and 6 |
| **Send, `None`** (4, 7) | Helper under `lockAssessmentById`, including `closureEmailSentAt IS NULL` | `confirmClosureEmail` (read only) | `sendEmail` with idempotency key `${kind}-${assessmentId}`, then stamp `closureEmailSentAt` where null, same step | Same payload every attempt. Crash before the stamp → Resend dedupes by key if the SDK supports it, otherwise one duplicate | **7**, **8** | Rules 4 and 7 |
| **Company resend access link** | Manager; org scope; `canResendAccessLink`; shared budget | No DB write | `requestInvitationEmail` | An id per request, bounded by the budget; the send re-checks | 5, 7 | `can-resend-access-link` |
| **Public recovery, access branch** | Budget; rule 5 | No DB write | `requestInvitationEmail` | As above; the response is identical in every case | 7 | Rule 5 |

**Invariant 8.** Each of `invitationReminderSentAt`, `deadlineReminderSentAt` and `closureEmailSentAt` is set at most once, and only after Resend accepted that email: the only writer is `stampInvitationEmailSent`, which runs after `sendEmail` resolves and updates `WHERE <column> IS NULL`.

### Races

| Race | Resolution |
|---|---|
| Two cron ticks overlap | `concurrency: { limit: 1 }` queues the second run behind the first. Neither writes a column. If both enqueue the same owed email (different buckets), the two sends run one at a time under `04`'s per-assessment concurrency. The second re-checks under the lock, finds the column set (`AlreadySent`), deletes any captured link and sends nothing. A replayed batch within one tick is deduplicated by its bucketed ids |
| Next tick re-enqueues while a send is in retry backoff | The new run may execute while the first sleeps. Whichever sends first stamps the column; the other's next attempt re-checks under the lock and gets `AlreadySent` |
| Invitation reminder enqueued, then Accept | Accept commits `accepted` and revokes the link. The send's `adoptInvitationLink` locks the row, gets `NotInvited`, deletes its captured link and sends nothing. `invitationReminderSentAt` stays null, which is harmless because `accepted` never qualifies for 3 |
| Accept in the reminder's minute | Accept and adopt lock the same row. If Accept commits first, the cron's select skips the row or the send gets `NotInvited`. If adopt commits first, Accept's revocation deletes the adopted link. The email goes out with a dead link, and the recovery page's **Send a new link** now sends an access link. Eligibility held when it was checked (`04`'s resend-vs-Accept race) |
| Deadline reminder enqueued, then Submit | The send gets `NotAccepted`, and nothing is sent |
| Submit vs the cron at the deadline | `02`: Submit re-checks `now < dueAt` inside its transition, and the cron's `expireAssessment` locks the row and re-checks. Exactly one commits. If Submit wins, the row is never `expired`, so no closure email is owed. If the cron wins, Submit throws `AssessmentDeadlinePassedError`, and the row is selected for email 7 on this tick |
| Resend accepted, then the process dies before the stamp | The column is still null, so the step's retry (or the next tick) sends again: one duplicate. For 3 the duplicate's predecessor link is dead; for 6 both sign-in links die within 15 minutes; for 4 and 7 the idempotency key dedupes it at Resend if the SDK supports the key |
| Cron expires an invitation while a reminder send is queued | The send gets `NotInvited` (the row is `expired`), deletes its captured link and sends nothing. Email 4 is selected on the same tick |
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

No enum and no index. The owed-email selects go through `assessment_due_status_idx (status, dueAt)` and `assessment_org_status_idx`, and join the invitation on its unique `assessmentId`.

> After editing `schema.ts`, merge `origin/main`, then run `bun run db:generate` and, when ready, `bun run db:migrate`.

---

## UI

Company, `src/app/org/[orgSlug]/assessments/[assessmentId]/components/`:

- **`resend-access-link-button.tsx`** (new, client). It follows `04`'s `resend-invitation-button.tsx`: an outline `Button` with Phosphor `PaperPlaneTilt` and `cursor-pointer`. It calls `resendWorkspaceAssessmentAccessLink`. On success it toasts "A sign-in link is on its way to the candidate" with `sonner`; otherwise it shows `result.error.message` (not resendable, or rate-limited). Then `router.refresh()`. There is no confirmation dialog, because resending is harmless and budgeted. The link is never shown.
- **`assessment-detail-panel.tsx`**: mount it for managers when `canResendAccessLink` (computed on the server with `now`), beside `CancelAssessmentButton`, where `04` mounts **Resend invitation**. The two are exclusive by status, and the button is hidden for legacy assessments.

Candidate: nothing new on screen. `04`'s **Send a new link** button is unchanged; only `requestAssessmentLinkRecovery` widens. A signed-in candidate has no need to resend.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `assessment_invitation.invitationReminderSentAt`, `deadlineReminderSentAt`, `closureEmailSentAt` |
| `src/lib/enums/assessments.ts` | `InvitationEmailKind` + 5; `InvitationEmailEligibility` + 7; `InvitationEmailTrigger` + `AccessLinkResend`, `Owed`; **new** TS-only `InvitationEmailLinkMode`, `OwedInvitationEmailTarget` |
| `src/lib/enums/email.ts` (`01`) | `EmailTemplateKind` + 5 |
| `src/lib/types/assessments.ts` | `InvitationEmailSnapshot` + 6 fields; `OwedInvitationEmail` |
| `src/lib/types/email.ts` (`01`) | Five props types and `EmailTemplateInput` members; optional `idempotencyKey` on `SendEmailInput` and `OutboundEmail` |
| `src/lib/constants/assessments.ts` | `ASSESSMENT_REMINDER_LEAD_MS`, `ASSESSMENT_REMINDER_MIN_WINDOW_MS`, `ASSESSMENT_CLOSURE_EMAIL_WINDOW_MS`, `ASSESSMENT_OWED_EMAIL_BATCH_SIZE`, `INVITATION_EMAIL_LINK_MODE_BY_KIND` |
| `src/lib/errors/assessments.ts` | `AssessmentAccessLinkNotResendableError` |
| `src/lib/schemas.ts` | `assessmentInvitationSendEventSchema`: `kind` widens; `resendAssessmentAccessLinkSchema` |
| `src/lib/helpers/assessments/resolve-invitation-email-eligibility.ts` (`04`) | Rules 3–7 |
| `src/lib/helpers/assessments/can-resend-access-link.ts` | **new**: pure, tested |
| `src/lib/helpers/assessments/resolve-company-assessment-actions.ts` (`02`) | `canResendAccessLink` |
| `src/lib/helpers/assessments/build-invitation-email-event-id.ts` (`04`) | `AccessLinkResend` and `Owed` triggers |
| `src/server/services/assessment-invitations/list-owed-invitation-emails.ts`, `resend-assessment-access-link.ts`, `confirm-sign-in-link.ts`, `confirm-closure-email.ts` | **new** |
| `src/server/services/assessment-invitations/send-invitation-email.ts` (`04`) | Branch on link mode; template by kind; idempotency key for 4 and 7 |
| `src/server/services/assessment-invitations/helpers.ts` (`04`) | `stampInvitationEmailSent` (replaces `04`'s inline `firstSentAt` stamp) |
| `src/server/services/email/send-email.ts`, `src/server/email/resend-email-transport.ts` (`01`) | Forward `idempotencyKey` to `resend.emails.send` |
| `src/server/services/assessment-invitations/request-invitation-email.ts` (`04`) | `AccessLinkResend` trigger |
| `src/server/services/assessment-invitations/request-assessment-link-recovery.ts` (`04`) | Access-link branch |
| `src/server/services/email/render-email.tsx` (`01`) | Five cases and subjects |
| `src/server/email/templates/invitation-reminder-email.tsx`, `invitation-expired-email.tsx`, `access-link-email.tsx`, `deadline-reminder-email.tsx`, `deadline-passed-email.tsx` | **new** |
| `workers/activities/assessments/list-owed-invitation-emails.ts` | **new**: `executeListOwedInvitationEmailsActivity` |
| `workers/workflows/assessments/expire-overdue-assessments.ts` (`02`) | Clock, three select steps, `enqueue-owed-emails` |
| `src/app/org/[orgSlug]/actions.ts` | `resendWorkspaceAssessmentAccessLink` |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/components/resend-access-link-button.tsx`, `assessment-detail-panel.tsx` | **new** / mount |
| `tests/unit/assessments/resolve-invitation-email-eligibility.test.ts` (`04`) | Rules 3–7 |
| `tests/unit/assessments/can-resend-access-link.test.ts` | **new** |
| `tests/unit/assessments/build-invitation-email-event-id.test.ts` (`04`) | New triggers |
| `tests/unit/email/render-email.test.tsx` (`01`) | Five kinds: subject without a URL, zone and UTC labels, escaped brief title |

No new Inngest function or event: `workers/workflows/functions.ts` and `src/lib/constants/inngest-events.ts` are unchanged. No new env.

---

## Key decisions

**Every owed email comes from database state.** An email is owed while its column is null and the helper says `Eligible`, so a lost enqueue, a crashed tick or a send that exhausted its retries is recovered by the next tick, not by the run that expired the row. That matches the README's decision on recovering lost sends.

**Send, then stamp.** The column is set only after Resend accepts the email, in the same step, with `WHERE <column> IS NULL`. Within its window an owed email is never silently lost; the worst case is one duplicate when the process dies between acceptance and the stamp. That is the same at-least-once trade `04` makes with `firstSentAt`, and one extra reminder is cheaper than a missing "Deadline passed".

**One eligibility function for select and send.** The cron filters with it and the send re-checks with it under the lock, so the 48-hour window, the 24-hour lead, the enforcement predicate, the closure window and the `IS NULL` rule each exist once. SQL carries only coarse filters.

**Time-bucketed event ids.** A 5-minute bucket on the memoized clock (`04`'s `Sweep` policy) dedupes a replayed tick and lets the next tick re-enqueue a failed send. Duplicate events are harmless: they queue behind each other per assessment and the later one gets `AlreadySent`.

**An idempotency key only where the payload repeats.** Kinds 4 and 7 carry no link, so every attempt is byte-identical and a Resend key can absorb the crash-before-stamp duplicate. Link-bearing kinds regenerate their link on retry, which `01` rules out for keys.

**A 24-hour closure window.** "Invitation expired" a week late is noise. The window bounds downtime backlogs and the first deploy, where rows that expired before this PR would otherwise all be emailed.

**Enqueue owed sends to `04`'s function.** The run's step count stays bounded, and these emails share the per-assessment send queue with resends.

**Access links are untracked short sign-in links.** They sign into the account and the page enforces state. Invariant 1 stays true because only invitation links touch `currentLinkIdentifier`.

---

## Rejected alternatives

- **Closure emails from `expireAssessment` outcomes.** A commit and an enqueue can't be atomic, and a crash between them loses the email for good (README, Emails; `02`'s seams).
- **Scheduling each reminder with `step.sleepUntil(t − 24h)`.** One sleeping run per assessment, cancelled on every transition, while the cron already ticks every 5 minutes.
- **The whole rule as a SQL predicate.** Interval arithmetic in raw `sql` would duplicate the helper and drift from it.
- **Sending owed emails as steps inside the cron run.** It spends the run's step budget, which `02` already uses per expiry, and bypasses `04`'s per-assessment send queue.
- **Claiming in the cron before the send (at most once).** A conditional claim column set before enqueueing makes a failed run, a lost enqueue or an exhausted send lose the email for good, silently. Send-then-stamp costs at most one rare duplicate instead.
- **A per-assessment event id per kind.** Inngest deduplicates an id for 24 hours, the length of every window here, so a send that failed could not be enqueued again until the email was no longer owed.
- **Tracking the access link in `currentLinkIdentifier`.** It breaks invariant 1 for a credential that grants nothing assessment-specific.
- **A long-lived link in the deadline reminder.** The decision log rejects day-long sign-in credentials in an inbox. A dead link lands on recovery, one click from a fresh one.

---

## Verification

1. `bun run check` passes. `db:generate` emits three nullable columns on `assessment_invitation` and nothing else.
2. Unit tests for `resolve-invitation-email-eligibility`, table-driven, one row per case:
   - every new kind with no invitation → `NoInvitation`, and every wrong status → its status result;
   - rule 3: `now == expiresAt` → `InvitationClosed`, `expiresAt − 1ms` → `Eligible`; `now == expiresAt − 24h` → `Eligible`, one millisecond earlier → `NotDue`; a window of exactly 48h → `Eligible`, `48h − 1ms` → `WindowTooShort`; `firstSentAt` null → `WindowTooShort`; `invitationReminderSentAt` null → `Eligible`, set → `AlreadySent`;
   - rule 4: `acceptedAt` set → `NotClosedByExpiry`; `now == closedAt + 24h` → `ClosureWindowPassed`, one millisecond earlier → `Eligible`; `closureEmailSentAt` set → `AlreadySent`;
   - rule 5: `accepted` and `in_progress` at `now == dueAt` → `DeadlinePassed`, `dueAt − 1ms` → `Eligible`; `submitted` with `dueAt` passed → `Eligible`; `dueAt` null → `NotAccepted`;
   - rule 6: as rule 3 against `dueAt`/`acceptedAt`/`deadlineReminderSentAt`;
   - rule 7: `acceptedAt` null → `NotClosedByExpiry`; `dueAt == ASSESSMENT_DEADLINE_ENFORCED_FROM` → `Eligible`, one millisecond earlier → `DeadlineNotEnforced`; the window and `AlreadySent` cases as in rule 4;
   - `04`'s kinds 1 and 2 are unchanged.

   `can-resend-access-link`: true only for `accepted`/`in_progress` with an invitation before `dueAt`; false at `now == dueAt`, for `submitted`, and with `invitation: null` even for `in_progress` before `dueAt` (legacy). `build-invitation-email-event-id`: `Owed` at `12:04:59` and `12:00:00` → the same id, at `12:05:00` → the next bucket; ids differ by kind for one assessment; a per-request id for 2 and 5.
3. Ask the user to start the stack with `01`'s console transport.
4. Invite with a 3-day expiry, then set `expiresAt` to now + 23h (keeping `firstSentAt` at least 48h earlier). On the next tick one reminder is printed with a new link, then `invitationReminderSentAt` is set, `currentLinkIdentifier` has changed, and the older link lands on recovery. Invoke `assessments-expire-overdue` again and confirm no second reminder.
5. Invite with a 1-day expiry and confirm no reminder is ever enqueued.
6. Let an invitation expire. On that tick one "Invitation expired" email with no link is printed and `closureEmailSentAt` is set. Invoke the function again and confirm no second email.
7. Set an `expired` row's `closedAt` to 25 hours ago with `closureEmailSentAt` null, and confirm nothing is enqueued and no email is sent.
8. Accept an assessment whose `dueAt − acceptedAt ≥ 48h`, then bring `dueAt` within 24h. Confirm one deadline reminder whose link signs in and lands on `/dashboard/assessments/[id]`, with `currentLinkIdentifier` still null and `deadlineReminderSentAt` set.
9. Send that deadline reminder's event again from the Inngest dev UI: the run reports `AlreadySent`, nothing is printed, and no captured `verification` row remains. On another assessment, let a deadline reminder be enqueued, submit before it runs, and confirm `NotAccepted` with nothing sent and the column still null.
10. **Failed send is retried by a later tick.** Ask the user to restart the stack with an invalid `RESEND_API_KEY`, then let an invitation expire. The send fails and `closureEmailSentAt` stays null. Ask the user to restore the key; within a tick, a new bucketed event is enqueued, one email is sent, and the column is set.
11. Let an `in_progress` assessment pass `dueAt` and confirm the freeze plus one "Deadline passed" email on the same tick. Submit another at the last minute and confirm `submitted`, no enqueue and no email.
12. As a manager on an `in_progress` assessment, click **Resend access link** and confirm the email and the toast. Exhaust the budget and confirm the error, and that **Send a new link** for the same assessment is also limited while answering the same message.
13. From a used link after Accept, use **Send a new link** on `/login?callbackURL=…&assessment=<id>&error=…` and confirm an access link goes to the invitation's recipient. Repeat after submitting and confirm it still sends. On an `expired` assessment, confirm nothing is sent and the response is the same.
14. On a legacy assessment past its enforced `dueAt`: the cron expires and freezes it, prints no email, and sets no sent-at column (it has no invitation row). **Resend access link** is absent.

---

## Open questions

- **Resend idempotency key support.** Kinds 4 and 7 pass `idempotencyKey: ${kind}-${assessmentId}`. Confirm the installed `resend` SDK accepts it on `emails.send` when the package is installed. Proposed default: if unsupported, omit the key and accept the rare crash-before-stamp duplicate.
- **A permanently rejected address.** `EmailSendRejectedError` is non-retriable, and the column stays null, so each tick enqueues the email again until its 24-hour window closes. Proposed default: accept; the window bounds it, and the progress timeline (`08`) still shows the closure.
- **Reminder right after a company resend.** A resend at `expiresAt − 25h` is followed an hour later by a reminder with another new link. Proposed default: send it anyway (the window is anchored on `firstSentAt`, per the README).
- **The shared budget can be spent through the public action** by anyone holding the assessment id, delaying a company resend. Ids are UUIDs that appear only in the candidate's own links. Proposed default: accept (`04`'s open question on a per-IP limit covers the same surface).
- **Closure window value.** `ASSESSMENT_CLOSURE_EMAIL_WINDOW_MS = 24h`. Proposed default: 24h, which is ample at a 5-minute cadence and short enough that a late email still reads as news.
- **Owed-email batch size.** `ASSESSMENT_OWED_EMAIL_BATCH_SIZE = 200` per target per tick. Rows whose send is still queued are selected again, so the batch must exceed the sends outstanding at once; at a 5-minute cadence that is far above expected volume. Proposed default: 200, matching `ASSESSMENT_EXPIRY_BATCH_SIZE`.
