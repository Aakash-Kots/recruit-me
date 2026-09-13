# 07 — Reminders and Closure Emails

## Goal

Send emails 3–7 of the README email table: the invitation reminder, "Invitation expired", the access link, the deadline reminder, and "Deadline passed". The expiry cron from `02` (`assessments-expire-overdue`) gains claim steps after its expiries. First it claims closure emails, then reminders, each with a conditional update on a claim column. Then it enqueues one send per claim to `04`'s `assessments-send-invitation-email`, which re-checks `resolveInvitationEmailEligibility` at send time. The company gets **Resend access link**, and the public **Send a new link** sends an access link once the candidate has accepted.

Every owed email here is re-derived from database state (claim columns), never from "the transition committed in this run" (README, Emails). Legacy assessments (no `assessment_invitation` row) get none of these emails.

## Depends on

`04-invite-by-email.md`:
- `INNGEST_EVENT_ASSESSMENT_INVITATION_SEND`, `assessmentInvitationSendEventSchema`, and `sendAssessmentInvitationEmailFunction` (`assessments-send-invitation-email`, per-assessment concurrency 1).
- `requestInvitationEmail` and its event-id policy.
- `sendInvitationEmail`: `findInvitationSendTarget` → `captureMagicLink` → `adoptInvitationLink` → `sendEmail`.
- `lockAssessmentById`, `buildInvitationLinkRoutes`, `hashMagicLinkToken`.
- `resolveInvitationEmailEligibility(kind, snapshot, now)`, with snapshot `{ status, invitationExpiresAt, firstSentAt }` and results `NoInvitation` / `NotInvited` / `InvitationClosed` / `AlreadySent` / `Eligible`.
- `canResendInvitation`, `consumeAssessmentLinkResendBudget` with `AssessmentLinkResendRateLimitError`, `requestAssessmentLinkRecovery`, the public `requestNewAssessmentLink`, `resend-invitation-button.tsx`, `formatInvitationTime`, and the initial-send sweep step.

`02-invitation-record-and-deadlines.md`:
- `expireOverdueAssessmentsFunction` (`assessments-expire-overdue`, `concurrency: { limit: 1 }`), with steps `list-overdue`, `expire-${id}` and `freeze-expired`.
- `expireAssessment` outcomes, which this PR does not read.
- `isDeadlinePassed`, `isDeadlineEnforced({ dueAt })` (the one reader of `ASSESSMENT_DEADLINE_ENFORCED_FROM`), and `ASSESSMENT_EXPIRY_BATCH_SIZE`.

`03-magic-link-sign-in.md`: `MAGIC_LINK_EXPIRES_IN_SECONDS` (15 minutes). `01-email-foundation.md`: `sendEmail`, `EmailTemplateKind`, `EmailTemplateInput`, `renderEmail`. `08-assessment-progress.md` adds Resend tags at the send call sites, including email 3's.

Existing: `transitionAssessment`, `step.sendEvent` in workflows (`workers/workflows/github/ingest-account.ts`), `createAuthenticatedAction`, `cancel-assessment-button.tsx`.

---

## Email kinds and eligibility

`InvitationEmailKind` (`src/lib/enums/assessments.ts`, `04`) gains `InvitationReminder`, `InvitationExpired`, `AccessLink`, `DeadlineReminder` and `DeadlinePassed`. Each kind has one link mode, set in `INVITATION_EMAIL_LINK_MODE_BY_KIND` (`src/lib/constants/assessments.ts`):

| # | Kind | `InvitationEmailLinkMode` | Link | Claim column |
|---|---|---|---|---|
| 1, 2 | `Invitation`, `InvitationResent` (`04`) | `InvitationLink` | adopted into `currentLinkIdentifier`, expires at `invitation.expiresAt` | — |
| 3 | `InvitationReminder` | `InvitationLink` | `04`'s adopt path: replaces the current link, same expiry | `invitationReminderSentAt` |
| 4 | `InvitationExpired` | `None` | — | `closureEmailClaimedAt` |
| 5 | `AccessLink` | `SignInLink` | 15-minute magic link to `/dashboard/assessments/[id]` | — |
| 6 | `DeadlineReminder` | `SignInLink` | as 5 | `deadlineReminderSentAt` |
| 7 | `DeadlinePassed` | `None` | — | `closureEmailClaimedAt` |

### Extending `04`'s helper

`resolveInvitationEmailEligibility(request, snapshot, now) → InvitationEmailEligibility` keeps `04`'s shape and file (`src/lib/helpers/assessments/resolve-invitation-email-eligibility.ts`) with three extensions:

- **First argument.** `InvitationEmailKind` widens to `InvitationEmailRequest`, a union discriminated on `kind`. The claimed kinds (3, 4, 6, 7) carry `claimedAt: Date`; kinds 1, 2 and 5 carry nothing else. `04`'s call sites pass `{ kind }`.
- **Snapshot** (`InvitationEmailSnapshot`, `src/lib/types/assessments.ts`). It gains `acceptedAt`, `dueAt`, `closedAt`, `invitationReminderSentAt`, `deadlineReminderSentAt` and `closureEmailClaimedAt`. `invitationExpiresAt === null` still means no invitation row.
- **Results.** `InvitationEmailEligibility` gains `NotDue`, `WindowTooShort`, `ClaimNotHeld`, `NotAccepted`, `DeadlinePassed`, `NotClosedByExpiry`, `DeadlineNotEnforced` and `ClosureWindowPassed`.

The rules are evaluated top to bottom; the first match is the result. "Passed" is always `isDeadlinePassed`. "Claim held" means the kind's claim column is `null` or equals `request.claimedAt`; any other value → `ClaimNotHeld`.

| Kind | Rule |
|---|---|
| all | `invitationExpiresAt === null` → `NoInvitation` |
| 3 `InvitationReminder` | status ≠ `invited` → `NotInvited` · `expiresAt` passed → `InvitationClosed` · `expiresAt − ASSESSMENT_REMINDER_LEAD_MS` (24h) not passed → `NotDue` · `firstSentAt === null` or `expiresAt − firstSentAt < ASSESSMENT_REMINDER_MIN_WINDOW_MS` (48h) → `WindowTooShort` · claim not held → `ClaimNotHeld` · else `Eligible` |
| 4 `InvitationExpired` | status ≠ `expired`, or `acceptedAt !== null` → `NotClosedByExpiry` · `closedAt + ASSESSMENT_CLOSURE_EMAIL_WINDOW_MS` (24h) passed → `ClosureWindowPassed` · claim not held → `ClaimNotHeld` · else `Eligible` |
| 5 `AccessLink` | `submitted` → `Eligible` · status ∉ {`accepted`, `in_progress`} or `dueAt === null` → `NotAccepted` · `dueAt` passed → `DeadlinePassed` · else `Eligible` |
| 6 `DeadlineReminder` | status ∉ {`accepted`, `in_progress`}, or `acceptedAt`/`dueAt` null → `NotAccepted` · `dueAt` passed → `DeadlinePassed` · `dueAt − 24h` not passed → `NotDue` · `dueAt − acceptedAt < 48h` → `WindowTooShort` · claim not held → `ClaimNotHeld` · else `Eligible` |
| 7 `DeadlinePassed` | status ≠ `expired`, or `acceptedAt === null` → `NotClosedByExpiry` · `isDeadlineEnforced({ dueAt })` is false → `DeadlineNotEnforced` · `closedAt + 24h` passed → `ClosureWindowPassed` · claim not held → `ClaimNotHeld` · else `Eligible` |

This table reads the README table in three ways, so that the claim and the send call one function:

- **"At `t − 24h`" is folded into the reminder rules** (`NotDue`). The claim filter and the send check then agree, and `now == t − 24h` is a test boundary.
- **"Not yet claimed" means "not claimed by anyone else".** Claims precede sends, so at send time the column is already set. The rule accepts `null` (about to claim) or this claim's own `claimedAt` (the send it enqueued, or a replay of the claim step).
- **The closure window (24h from `closedAt`) is part of rules 4 and 7.** It stops a claim for an assessment that closed long ago: after downtime, or on the first deploy of this PR, when older `expired` rows with invitations exist. It also skips a claimed send that sat in a queue past the window.

`firstSentAt` anchors the invitation window, not `lastSentAt`, so a company resend neither suppresses nor postpones the reminder.

**Legacy assessments** fail every kind with `NoInvitation`. Every claim inner-joins `assessment_invitation`, and the company and recovery paths need the row. A legacy assessment expired by `02`'s cron gets no closure email, and no legacy assessment gets a reminder or an access link.

---

## The expiry cron, extended

`02`'s function is unchanged up to `freeze-expired`, and `04` appends its initial-send sweep. This PR appends after both:

```text
id: "assessments-expire-overdue"   concurrency: { limit: 1 }   cron: ASSESSMENT_EXPIRY_CRON (*/5)
  step.run("list-overdue")                     (02)
  step.run(`expire-${assessmentId}`)           (02)  one per id
  step.sendEvent("freeze-expired")             (02)
  <initial-send sweep>                         (04)
  step.run("read-email-claim-clock")           ← 07: new Date().toISOString(), memoized
  step.run("claim-closure-emails")             ← 07: executeClaimInvitationEmailsActivity({ target: Closure, claimedAt })
  step.run("claim-invitation-reminders")       ← 07: … target: InvitationReminder
  step.run("claim-deadline-reminders")         ← 07: … target: DeadlineReminder
  step.sendEvent("enqueue-claimed-emails")     ← 07: one batch; skipped when empty
      name: INNGEST_EVENT_ASSESSMENT_INVITATION_SEND
      data: { assessmentId, kind, claimedAt }
      id:   assessment-invitation-reminder-${id} | assessment-invitation-expired-${id}
            | assessment-deadline-reminder-${id} | assessment-deadline-passed-${id}
```

- **Order.** Expiries run first, so an assessment expired on this tick is `expired` before any claim reads it. It is claimed for its closure email on the same tick and fails both reminder rules. Closure claims precede reminder claims, so a full reminder batch can't delay a closure email. `04`'s sweep and these claims select disjoint rows: the sweep takes `firstSentAt IS NULL`, and reminder 3 needs a non-null `firstSentAt`.
- **Why enqueue, not send in-run.** A tick can already hold up to `2 × ASSESSMENT_EXPIRY_BATCH_SIZE` expiry steps. Three more batches of per-email steps would push a run toward Inngest's step limit. Enqueueing also puts claimed sends behind `04`'s per-assessment concurrency, the same queue as resends.
- **Event ids** come from `04`'s pure `buildInvitationEmailEventId(request)`, which this PR extends with a `Claim` trigger (`{ assessmentId, kind, claimedAt }`) so the cron and `requestInvitationEmail` share one id policy. Each claimed kind is sent once per assessment, so a per-assessment id is exact.

### Claiming

`claimInvitationEmails({ target, claimedAt, limit })` lives in `src/server/services/assessment-invitations/claim-invitation-emails.ts`. `target` is `InvitationEmailClaimTarget` (`Closure`, `InvitationReminder`, `DeadlineReminder`), and the result is `InvitationEmailClaim[]` (`{ assessmentId, kind }`).

1. **Select** with the query builder, from `assessment` inner-joined to `assessment_invitation`:
   - Status: `expired` for `Closure`, `invited` for `InvitationReminder`, `accepted`/`in_progress` for `DeadlineReminder`.
   - Claim column `IS NULL` or `= claimedAt`.
   - A coarse window: `closedAt > claimedAt − 24h`; or `expiresAt` in `(claimedAt, claimedAt + 24h]`; or `dueAt` in `(claimedAt, claimedAt + 24h]`.
   - Order by that column, `LIMIT ASSESSMENT_EMAIL_CLAIM_BATCH_SIZE`.
2. **Filter** in memory. Derive the kind: `Closure` → 4 when `acceptedAt` is null, else 7. Keep rows where `resolveInvitationEmailEligibility({ kind, claimedAt }, snapshot, claimedAt)` is `Eligible`. The 48-hour and enforcement rules live only in the helper.
3. **Claim** with one conditional statement:

```text
UPDATE assessment_invitation
   SET <claim column> = :claimedAt
 WHERE assessment_id IN (:filteredIds)
   AND (<claim column> IS NULL OR <claim column> = :claimedAt)
   AND assessment_id IN (SELECT id FROM assessment WHERE id IN (:filteredIds) AND status IN (:targetStatuses))
RETURNING assessment_id
```

In Drizzle this is `update().set().where(and(inArray, or(isNull, eq), inArray(subquery))).returning()`. Deadlines are not re-asserted: `expiresAt`, `dueAt` and a set `closedAt` never change (extension is deferred), and the send re-checks time with a fresh clock. Rows left over from a full batch are claimed on the next tick, well inside either 24-hour window.

`workers/activities/assessments/claim-invitation-emails.ts`: `executeClaimInvitationEmailsActivity` parses `claimedAt`, calls the service, and returns `InvitationEmailClaim[]`. That is ids and enum values only, JSON-safe, with no rows, links or addresses.

---

## Sending

The event payload (`assessmentInvitationSendEventSchema`) becomes a union discriminated on `kind`, with `claimedAt` (ISO string) required for kinds 3, 4, 6 and 7. The function and its single `prepare-and-send` step are unchanged. `sendInvitationEmail` branches on `INVITATION_EMAIL_LINK_MODE_BY_KIND[kind]`:

| Link mode | The step |
|---|---|
| `InvitationLink` (1, 2, 3) | `04`'s path unchanged: `findInvitationSendTarget` pre-check → `captureMagicLink` → `adoptInvitationLink` (lock; eligibility; eligible → replace the link, `verification.expiresAt = invitation.expiresAt`, bump `sendCount`/`lastSentAt`; ineligible → delete the captured row) → `sendEmail` |
| `SignInLink` (5, 6) | pre-check → `captureMagicLink({ email: primaryEmail, ...buildInvitationLinkRoutes(assessmentId) })`, with `03`'s 15-minute lifetime left as is → **new** `confirmSignInLink` in `db.transaction` (`lockAssessmentById`; eligibility; ineligible → delete `verification` where `identifier = hashMagicLinkToken(token)`) → `sendEmail`. No write to `currentLinkIdentifier`, `sendCount` or `lastSentAt` |
| `None` (4, 7) | pre-check → **new** `confirmClosureEmail` in `db.transaction` (`lockAssessmentById`; eligibility; load content) → `sendEmail` |

Both link modes issue the link for the account's primary email and deliver it to `invitation.recipientEmail`, as `04` does. The step still returns `InvitationEmailRunResult` (`{ eligibility, transportKind }`) and never the URL or the token. An ineligible result sends nothing and is not retried.

A claimed email that exhausts its retries stays unsent: the claim column is set, and a later tick's claim (a new `claimedAt`) doesn't match it. For these kinds, at most once is preferred over delivery (README, invariant 8).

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

Subjects never contain a link. Workspace name, brief title and times are loaded inside the confirm transaction, never carried in the event. Resend tags are added by `08`, which tags every kind's `sendEmail` call in `send-invitation-email.ts` and counts only kinds 1–3 as delivery.

---

## Resend access link and "Send a new link"

### Company

`src/lib/helpers/assessments/can-resend-access-link.ts` is pure: `canResendAccessLink({ status, invitationExpiresAt, dueAt, now }) → boolean`. It is true only when the invitation row exists (`invitationExpiresAt !== null`), the status is `accepted` or `in_progress`, and `dueAt` is set and not passed. `submitted` is excluded, following the README company table. The button and the service both read it: the button through `02`'s `resolveCompanyAssessmentActions`, which returns it as `CompanyAssessmentActions.canResendAccessLink`.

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
3. `canResendInvitation` → `InvitationResent` (`04`). Otherwise, if `resolveInvitationEmailEligibility({ kind: AccessLink }, snapshot, now) === Eligible` (`accepted`/`in_progress` before `dueAt`, or `submitted`) → `requestInvitationEmail({ trigger: AccessLinkResend, assessmentId })`. Otherwise do nothing.

`requestNewAssessmentLink` keeps its single response and its recipient (`invitation.recipientEmail`). The two branches are disjoint by status.

---

## State handling

| Write / send | Guard | Transaction / claim | After commit | Idempotency and retry | Invariants | Unit tests |
|---|---|---|---|---|---|---|
| **Closure claim** (`closureEmailClaimedAt`) | Status and window in SELECT; rules 4/7 via the helper; status and claim again in the UPDATE | One conditional `UPDATE … RETURNING` | Joins the `enqueue-claimed-emails` batch | `claimedAt` is memoized, so a retried claim step re-selects its own claims (`= claimedAt`) and returns the same ids. That makes it crash-safe between commit and checkpoint. A later tick has a new `claimedAt` and can't match a set column, so the column is written once. The `ClosureWindowPassed` rule bounds how stale a claim can be | **8** (extended to the closure column) | Rules 4 and 7 |
| **Reminder claims** (`invitationReminderSentAt`, `deadlineReminderSentAt`) | As above, with rules 3/6 | Same | Same batch | Same | **8** | Rules 3 and 6 |
| **Enqueue claimed emails** | Only ids returned by this run's claim steps | — | — | A failed `sendEvent` retries alone; the claims are memoized. Deterministic ids dedupe a replayed batch. If the run fails before enqueueing, the claims stay set and those emails are lost (at most once) | 8 | `build-invitation-email-event-id` |
| **Send, `InvitationLink`** (3) | Helper under `lockAssessmentById` | `04`'s `adoptInvitationLink` | `sendEmail` | `04`'s: a retry issues a fresh link and deletes the previous one; ineligible → delete the captured row, no retry | **7**, keeps 1 | Rule 3 |
| **Send, `SignInLink`** (5, 6) | Helper under `lockAssessmentById` | `confirmSignInLink`: ineligible → delete the captured `verification` row | `sendEmail` | A retry issues another 15-minute link and leaves the earlier one to expire. Ineligible → nothing sent, no retry | **7**, keeps 1 (never writes `currentLinkIdentifier`) | Rules 5 and 6 |
| **Send, `None`** (4, 7) | Helper under `lockAssessmentById` | `confirmClosureEmail` (read only) | `sendEmail` | An ambiguous provider failure can deliver twice (at-least-once delivery, `04`) | **7** | Rules 4 and 7 |
| **Company resend access link** | Manager; org scope; `canResendAccessLink`; shared budget | No DB write | `requestInvitationEmail` | An id per request, bounded by the budget; the send re-checks | 5, 7 | `can-resend-access-link` |
| **Public recovery, access branch** | Budget; rule 5 | No DB write | `requestInvitationEmail` | As above; the response is identical in every case | 7 | Rule 5 |

### Races

| Race | Resolution |
|---|---|
| Invitation reminder claimed, then Accept | Accept commits `accepted` and revokes the link. The send's `adoptInvitationLink` locks the row, gets `NotInvited`, deletes its captured link and sends nothing. The claim stays set, which is harmless because `accepted` never qualifies for 3 |
| Accept in the reminder's minute | Accept and adopt lock the same row. If Accept commits first, the claim's status re-check fails (no claim) or the send gets `NotInvited`. If adopt commits first, Accept's revocation deletes the adopted link. The email goes out with a dead link, and the recovery page's **Send a new link** now sends an access link. Eligibility held when it was checked (`04`'s resend-vs-Accept race) |
| Deadline reminder claimed, then Submit | The send gets `NotAccepted`, and nothing is sent |
| Submit vs the cron at the deadline | `02`: Submit re-checks `now < dueAt` inside its transition, and the cron's `expireAssessment` locks the row and re-checks. Exactly one commits. If Submit wins, the row is never `expired`, so there is no closure claim. If the cron wins, Submit throws `AssessmentDeadlinePassedError`, and the row is claimed for email 7 on this tick |
| Two cron ticks overlap | `concurrency: { limit: 1 }` queues the second run behind the first. It reads a later `claimedAt`, and every column the first run set fails `IS NULL OR = claimedAt₂`, so there is nothing to claim twice. Even running concurrently, under READ COMMITTED the second `UPDATE` blocks on the first's row lock and re-evaluates the claim predicate on the committed row. A send whose `claimedAt` doesn't match the column gets `ClaimNotHeld`. Deterministic event ids dedupe a replayed batch |
| Cron expires an invitation while a reminder send is queued | The send gets `NotInvited` (the row is `expired`), deletes its captured link and sends nothing. Email 4 is claimed on the same tick |
| Company resend and candidate recovery at once | Both consume the one budget, and each send re-checks on its own |

---

## Schema changes

```ts
// assessment_invitation (02, 04) gains three claim columns. Each is written once by
// the expiry cron's conditional claim; the claim time, not delivery (08's deliveredAt).
invitationReminderSentAt: timestamp("invitation_reminder_sent_at"),
deadlineReminderSentAt: timestamp("deadline_reminder_sent_at"),
closureEmailClaimedAt: timestamp("closure_email_claimed_at"),
```

No enum and no index. The claims select through `assessment_due_status_idx (status, dueAt)` and `assessment_org_status_idx`, and join the invitation on its unique `assessmentId`.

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
| `src/server/db/schema.ts` | `assessment_invitation.invitationReminderSentAt`, `deadlineReminderSentAt`, `closureEmailClaimedAt` |
| `src/lib/enums/assessments.ts` | `InvitationEmailKind` + 5; `InvitationEmailEligibility` + 8; `InvitationEmailTrigger` + `AccessLinkResend`, `Claim`; **new** TS-only `InvitationEmailLinkMode`, `InvitationEmailClaimTarget` |
| `src/lib/enums/email.ts` (`01`) | `EmailTemplateKind` + 5 |
| `src/lib/types/assessments.ts` | `InvitationEmailRequest`; `InvitationEmailSnapshot` + 6 fields; `InvitationEmailClaim` |
| `src/lib/types/email.ts` (`01`) | Five props types and `EmailTemplateInput` members |
| `src/lib/constants/assessments.ts` | `ASSESSMENT_REMINDER_LEAD_MS`, `ASSESSMENT_REMINDER_MIN_WINDOW_MS`, `ASSESSMENT_CLOSURE_EMAIL_WINDOW_MS`, `ASSESSMENT_EMAIL_CLAIM_BATCH_SIZE`, `INVITATION_EMAIL_LINK_MODE_BY_KIND` |
| `src/lib/errors/assessments.ts` | `AssessmentAccessLinkNotResendableError` |
| `src/lib/schemas.ts` | `assessmentInvitationSendEventSchema` → discriminated union (`claimedAt` on claimed kinds); `resendAssessmentAccessLinkSchema` |
| `src/lib/helpers/assessments/resolve-invitation-email-eligibility.ts` (`04`) | Request argument; rules 3–7 |
| `src/lib/helpers/assessments/can-resend-access-link.ts` | **new**: pure, tested |
| `src/lib/helpers/assessments/resolve-company-assessment-actions.ts` (`02`) | `canResendAccessLink` |
| `src/lib/helpers/assessments/build-invitation-email-event-id.ts` (`04`) | `AccessLinkResend` and `Claim` triggers |
| `src/server/services/assessment-invitations/claim-invitation-emails.ts`, `resend-assessment-access-link.ts`, `confirm-sign-in-link.ts`, `confirm-closure-email.ts` | **new** |
| `src/server/services/assessment-invitations/send-invitation-email.ts` (`04`) | Branch on link mode; template by kind |
| `src/server/services/assessment-invitations/request-invitation-email.ts` (`04`) | `AccessLinkResend` trigger |
| `src/server/services/assessment-invitations/request-assessment-link-recovery.ts` (`04`) | Access-link branch |
| `src/server/services/email/render-email.tsx` (`01`) | Five cases and subjects |
| `src/server/email/templates/invitation-reminder-email.tsx`, `invitation-expired-email.tsx`, `access-link-email.tsx`, `deadline-reminder-email.tsx`, `deadline-passed-email.tsx` | **new** |
| `workers/activities/assessments/claim-invitation-emails.ts` | **new**: `executeClaimInvitationEmailsActivity` |
| `workers/workflows/assessments/expire-overdue-assessments.ts` (`02`) | Clock, three claim steps, `enqueue-claimed-emails` |
| `src/app/org/[orgSlug]/actions.ts` | `resendWorkspaceAssessmentAccessLink` |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/components/resend-access-link-button.tsx`, `assessment-detail-panel.tsx` | **new** / mount |
| `tests/unit/assessments/resolve-invitation-email-eligibility.test.ts` (`04`) | Rules 3–7 |
| `tests/unit/assessments/can-resend-access-link.test.ts` | **new** |
| `tests/unit/assessments/build-invitation-email-event-id.test.ts` (`04`) | New triggers |
| `tests/unit/email/render-email.test.tsx` (`01`) | Five kinds: subject without a URL, zone and UTC labels, escaped brief title |

No new Inngest function or event: `workers/workflows/functions.ts` and `src/lib/constants/inngest-events.ts` are unchanged. No new env.

---

## Key decisions

**Every claimed email comes from database state.** Closure emails and reminders are claimed by columns, so a lost enqueue or a crashed tick is recovered by the next claim, not by the run that expired the row. That matches the README's decision on recovering lost sends.

**One eligibility function for claim and send.** The claim filters with it and the send re-checks with it, so the 48-hour window, the 24-hour lead, the enforcement predicate and the closure window each exist once. SQL carries only coarse filters and the claim predicate.

**The claim is keyed by a memoized clock.** Writing `claimedAt` and matching `IS NULL OR = claimedAt` makes a claim step replayable within its run and exclusive across runs, without another column.

**A 24-hour closure window.** "Invitation expired" a week late is noise. The window bounds downtime backlogs and the first deploy, where rows that expired before this PR would otherwise all be emailed.

**Enqueue claimed sends to `04`'s function.** The run's step count stays bounded, and claimed emails share the per-assessment send queue with resends.

**Access links are untracked short sign-in links.** They sign into the account and the page enforces state. Invariant 1 stays true because only invitation links touch `currentLinkIdentifier`.

---

## Rejected alternatives

- **Closure emails from `expireAssessment` outcomes.** A commit and an enqueue can't be atomic, and a crash between them loses the email for good (README, Emails; `02`'s seams).
- **Scheduling each reminder with `step.sleepUntil(t − 24h)`.** One sleeping run per assessment, cancelled on every transition, while the cron already ticks every 5 minutes.
- **The whole rule as a SQL predicate.** Interval arithmetic in raw `sql` would duplicate the helper and drift from it.
- **Sending claimed emails as steps inside the cron run.** It spends the run's step budget, which `02` already uses per expiry, and bypasses `04`'s per-assessment send queue.
- **Claiming inside the send step.** It is at most once too, but it moves the claim out of the cron, against the README, and leaves the queued event as the only record of an owed email.
- **Tracking the access link in `currentLinkIdentifier`.** It breaks invariant 1 for a credential that grants nothing assessment-specific.
- **A long-lived link in the deadline reminder.** The decision log rejects day-long sign-in credentials in an inbox. A dead link lands on recovery, one click from a fresh one.

---

## Verification

1. `bun run check` passes. `db:generate` emits three nullable columns on `assessment_invitation` and nothing else.
2. Unit tests for `resolve-invitation-email-eligibility`, table-driven, one row per case:
   - every new kind with no invitation → `NoInvitation`, and every wrong status → its status result;
   - rule 3: `now == expiresAt` → `InvitationClosed`, `expiresAt − 1ms` → `Eligible`; `now == expiresAt − 24h` → `Eligible`, one millisecond earlier → `NotDue`; a window of exactly 48h → `Eligible`, `48h − 1ms` → `WindowTooShort`; `firstSentAt` null → `WindowTooShort`; claim column null → `Eligible`, `= claimedAt` → `Eligible`, another value → `ClaimNotHeld`;
   - rule 4: `acceptedAt` set → `NotClosedByExpiry`; `now == closedAt + 24h` → `ClosureWindowPassed`, one millisecond earlier → `Eligible`; the claim cases as in rule 3;
   - rule 5: `accepted` and `in_progress` at `now == dueAt` → `DeadlinePassed`, `dueAt − 1ms` → `Eligible`; `submitted` with `dueAt` passed → `Eligible`; `dueAt` null → `NotAccepted`;
   - rule 6: as rule 3 against `dueAt`/`acceptedAt`;
   - rule 7: `acceptedAt` null → `NotClosedByExpiry`; `dueAt == ASSESSMENT_DEADLINE_ENFORCED_FROM` → `Eligible`, one millisecond earlier → `DeadlineNotEnforced`; the window and claim cases as in rule 4;
   - `04`'s kinds 1 and 2 are unchanged.

   `can-resend-access-link`: true only for `accepted`/`in_progress` with an invitation before `dueAt`; false at `now == dueAt`, for `submitted`, and without an invitation. `build-invitation-email-event-id`: one id per assessment for the claimed kinds, a per-request id for 2 and 5.
3. Ask the user to start the stack with `01`'s console transport.
4. Invite with a 3-day expiry, then set `expiresAt` to now + 23h (keeping `firstSentAt` at least 48h earlier). On the next tick, `invitationReminderSentAt` is set, one reminder is printed with a new link, `currentLinkIdentifier` has changed, and the older link lands on recovery. Invoke `assessments-expire-overdue` again and confirm no second reminder.
5. Invite with a 1-day expiry and confirm no reminder is ever claimed.
6. Let an invitation expire. On that tick, `closureEmailClaimedAt` is set and one "Invitation expired" email with no link is printed. Invoke the function again and confirm no second email.
7. Set an `expired` row's `closedAt` to 25 hours ago with `closureEmailClaimedAt` null, and confirm no claim and no email.
8. Accept an assessment whose `dueAt − acceptedAt ≥ 48h`, then bring `dueAt` within 24h. Confirm one deadline reminder whose link signs in and lands on `/dashboard/assessments/[id]`, with `currentLinkIdentifier` still null.
9. After a deadline reminder's claim, submit, then send its event again from the Inngest dev UI with the same `claimedAt`. The run reports `NotAccepted`, nothing is printed, and no captured `verification` row remains. Send one for an `in_progress` assessment with a different `claimedAt` and confirm `ClaimNotHeld`.
10. Let an `in_progress` assessment pass `dueAt` and confirm the freeze plus one "Deadline passed" email on the same tick. Submit another at the last minute and confirm `submitted`, no claim and no email.
11. As a manager on an `in_progress` assessment, click **Resend access link** and confirm the email and the toast. Exhaust the budget and confirm the error, and that **Send a new link** for the same assessment is also limited while answering the same message.
12. From a used link after Accept, use **Send a new link** on `/login?callbackURL=…&assessment=<id>&error=…` and confirm an access link goes to the invitation's recipient. Repeat after submitting and confirm it still sends. On an `expired` assessment, confirm nothing is sent and the response is the same.
13. On a legacy assessment past its enforced `dueAt`: the cron expires and freezes it, prints no email, and sets no claim column (it has no invitation row). **Resend access link** is absent.

---

## Open questions

- **A claimed email whose send never runs.** If a tick fails permanently between the claim steps and `enqueue-claimed-emails`, or the send exhausts its retries, the claim stays set and the email is never sent. Proposed default: accept at most once, as the README decides for claims. The progress timeline (`08`) still shows the closure.
- **Reminder right after a company resend.** A resend at `expiresAt − 25h` is followed an hour later by a reminder with another new link. Proposed default: send it anyway (the window is anchored on `firstSentAt`, per the README).
- **The shared budget can be spent through the public action** by anyone holding the assessment id, delaying a company resend. Ids are UUIDs that appear only in the candidate's own links. Proposed default: accept (`04`'s open question on a per-IP limit covers the same surface).
- **Closure window value.** `ASSESSMENT_CLOSURE_EMAIL_WINDOW_MS = 24h`. Proposed default: 24h, which is ample at a 5-minute cadence and short enough that a late email still reads as news.
- **Claim batch size.** `ASSESSMENT_EMAIL_CLAIM_BATCH_SIZE = 200` per target per tick. That is 57,600 per 24-hour window, far above expected volume. Proposed default: 200, matching `ASSESSMENT_EXPIRY_BATCH_SIZE`.
