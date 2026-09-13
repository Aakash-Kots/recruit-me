# 04 — Invite by Email

## Goal

A company member invites anyone to a brief by typing an email. The server finds or creates the user (a **guest** when new), writes profile, lead, assessment and invitation in one transaction, and an Inngest function emails a magic link that signs the candidate in and lands them on `/dashboard/assessments/[id]`. The same email now goes out for briefs issued from a lead's page.

This PR also adds:

- the link-capture context;
- link revocation on every exit from `invited`;
- the `email_user` visibility rule and the `verify_email` view;
- the first send as a `ts: now` event sent inside the issue transaction (both paths), in the same `inngest.send` as `02`'s invitation expiry job;
- unsent first invitations in `02`'s re-send tool (`--stuck`);
- the company's **Resend invitation**;
- the candidate's **Send a new link** on the login error page;
- `firstOpenedAt`.

It sends emails 1–2 of the README table and owns `resolveInvitationEmailEligibility`. The company never sees a link.

## Depends on

`02-invitation-record-and-deadlines.md`:

- the `assessment_invitation` row (`assessmentId`, `organizationId`, `recipientEmail`, `resolution`, `timeZone`, `expiresAt`, timestamps);
- the expiry and due-date form fields, with their rounding and validation (`resolveInvitationDeadlines`), and the `useLocalTimeZone()` rule on the form;
- `isDeadlinePassed`, `resolveAssessmentClock` and the server-side `readAssessmentClock`;
- `issueAssessment` as `02` leaves it: deadlines resolved before the transaction; in it the pipeline-open guard (`PipelineClosedError`), the brief lock, the recipient read (`AssessmentRecipientNotFoundError`), the inserts, `readAssessmentSummaries`, and the job send last;
- `resolveDeadlineJobsOnEntry` (the invitation expiry job) and `02`'s single in-transaction sender, which takes the composed events of one transaction (Deadline jobs, Sending inside the transaction);
- `ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS`: a handler of an event sent inside a transaction treats a missing assessment as retriable within this window (Deadline jobs);
- the re-send tool `ops:send-deadline-jobs` and its `--stuck` mode (Re-sending jobs);
- `lockAssessmentById`, never filtered by visibility;
- `transitionAssessment` with `milestoneAt`;
- `resolveCandidateAssessmentView`, `CandidateAssessmentView` (including `SubmissionPending`), the `CandidateAssessmentViewInput` extension point, and `resolveNextViewChangeAt`;
- `resolveCompanyAssessmentActions` and `AssessmentInvitationView`;
- `AssessmentAlreadyOpenError` from the partial unique index `assessment_open_brief_candidate_idx`.

`03-magic-link-sign-in.md`:

- the magic-link plugin (`disableSignUp`, ~15 minute `expiresIn`, public `POST /sign-in/magic-link` closed by `disabledPaths`, which only the HTTP router checks, so `auth.api` calls still work);
- `sendMagicLink` in `src/server/services/auth/send-magic-link.ts`, shaped so `04` can prepend a capture branch;
- `hashMagicLinkToken` (`src/lib/helpers/auth/hash-magic-link-token.ts`);
- `normalizeEmailAddress` (`src/lib/helpers/auth/normalize-email-address.ts`);
- `buildAuthRouteHref` and the `callbackURL` plumbing, including `redirectSignedInUser` on `/login`;
- the `/login?error` message;
- `requestSignInLink({ email, callbackPath })` (`src/server/services/auth/request-sign-in-link.ts`) and its per-email limit.

`01-email-foundation.md`: `sendEmail`, `EmailTemplateKind`, `EmailTemplateInput`, the four email error classes.

Existing code: `createLead`, `ensureCandidateProfile`, `transitionAssessment`, `lockAssessmentForCandidate` / `findAssessmentForCandidate`, `isUniqueViolation`, `assertOrganizationRole`, the `RateLimiterRedis` + `insuranceLimiter` pattern in `src/app/dashboard/actions.ts`, the provisioning workflow/activity pair and `to-inngest-error.ts`.

---

## Shape of the flow

```text
brief page form ─► inviteCandidateByEmail (action → service)
  0 manager role; preflight: brief active, pipeline open, deadlines = 02's resolveInvitationDeadlines
  1 recipientEmail = normalizeEmailAddress(email)
  2 findOrCreateInviteeUser        user by email ─ else internalAdapter.createUser(emailVerified:false)
                                   unique conflict → re-read          (Better Auth hook provisions profile)
  3 db.transaction ───────────────────────────────────────────────────────────────────────────────┐
      ensureCandidateProfile({ userId, database: tx })        no-op, or repair if the hook failed  │
      displayName = name   (only if this request created the user and displayName is null)        │
      findOrCreateInviteLead   existing lead in the pipeline, else createLead(source: invite)      │
      insertInvitedAssessment  pipeline open, brief lock, inserts with the preflight deadlines     │
                               resolution email_guest | email_user → { assessmentId, schedules }   │
      one inngest.send, last   02's sender with the composed events:                               │
                                 invitation expiry job (02)                                        │
                                 invitation reminder job (07, when its 48-hour window holds)       │
                                 assessment/invitation.send  Issued, ts: now,                      │
                                   id assessment-invitation-<assessmentId>                         │
                               send fails → throw, roll back                                       │
  ◄───────────────────────────────────────────────────────────────────────────────────────── commit┘
     partial unique violation → AssessmentAlreadyOpenError (caught outside, before the send ran)

assessments-send-invitation-email  (retries 20, concurrency 1 per assessment, onFailure logs)
  step "prepare-and-send"  ─► sendInvitationEmail service, all in process memory:
     a findInvitationSendTarget        no assessment within the uncommitted-row window → retriable
                                       primary user email, cheap pre-check (skip early if ineligible)
     b captureMagicLink                verification row (15 min) + { url, token } in memory
     c adoptInvitationLink  tx: lock assessment FOR UPDATE; resolveInvitationEmailEligibility
          eligible   → delete verification(identifier = previous currentLinkIdentifier)
                       verification(identifier = hash(token)).expiresAt = invitation.expiresAt
                       invitation: currentLinkIdentifier, sendCount+1, lastSentAt
          ineligible → delete verification(identifier = hash(token)); return null
     d sendEmail(Invitation | InvitationResent, to: recipientEmail)
     e invitation.firstSentAt = now  where firstSentAt IS NULL
  step output: { eligibility, transportKind }        never the url, token or identifier
```

---

## Creating the guest

`src/server/services/assessment-invitations/invite-candidate-by-email.ts`: `inviteCandidateByEmail(input: InviteCandidateByEmailInput) → InviteCandidateResult` (`{ assessmentId }`).

1. **Authorize and preflight.** `assertOrganizationRole` with `ORGANIZATION_MANAGER_ROLES`. Without a lock, check that the brief is active (`findBriefForOrganization`) and the pipeline is open (`findPipelineForOrganization`). Then `now = new Date()` and `deadlines = resolveInvitationDeadlines({ requestedExpiresAt, requestedDueAt, timeZone, now })`, computed once, as `02`'s `issueAssessment` does before its transaction. A request that cannot succeed must not create a guest. The transaction checks the brief and pipeline again and reuses `deadlines`.
2. **Normalise.** `recipientEmail = normalizeEmailAddress(input.email)` before any lookup or write.
3. **Find or create the user.** `find-or-create-invitee-user.ts`: `findOrCreateInviteeUser({ email, name }) → { userId, wasCreated }`.
   - Drizzle select `user.id` where `email = recipientEmail`.
   - If none: `(await auth.$context).internalAdapter.createUser({ email, name: name ?? "", emailVerified: false })`. `user.name` is `NOT NULL`, so a guest invited without a name gets `""`. `createUser` runs `user.create.after`, which calls `ensureCandidateProfile` on `db` and swallows errors.
   - If `isUniqueViolation`: re-read by email and return `wasCreated: false`. If the re-read also misses, throw `InviteeUserProvisioningError`.
   - `06` inserts the alias lookup before the user select; an alias match resolves `email_alias` even if another account owns that address.
4. **Resolution.** `wasCreated ? EmailGuest : EmailUser`. An existing guest who has never signed in resolves to `email_user` and is unverified, so its assessment stays hidden. A guest can only sign in through a link, and any link click sets `emailVerified`, so this is no stricter in practice. This is also what a company retry after a rolled-back invite resolves to (step 6).
5. **One transaction** (`db.transaction`):
   - `ensureCandidateProfile({ userId, database: tx })`.
   - If `wasCreated && name`: update `candidateProfile.displayName` where `userId` matches and `displayName IS NULL`. Existing accounts are never renamed.
   - `findOrCreateInviteLead({ organizationId, actorUserId, pipelineId, candidateProfileId, database: tx })` (in `assessment-invitations/helpers.ts`). It selects the lead on `lead_pipeline_candidate_idx`. If there is none, it calls `createLead({ …, source: LeadSource.Invite, database: tx })`. On `LeadAlreadyInPipelineError` it re-selects. `createLead` runs a nested `database.transaction`, which is a savepoint, so a unique violation rolls back only that savepoint and the outer transaction continues.
   - `insertInvitedAssessment({ organizationId, pipelineId, briefId, candidateProfileId, leadId, recipientEmail, resolution, timeZone, deadlines, database: tx }) → { assessmentId, schedules }` (`src/server/services/assessments/helpers.ts`, shared by both paths). It runs the pipeline-open guard, `lockBriefForOrganization` with the active check and `firstIssuedAt`, the assessment insert with `deadlines.dueAt`, and the invitation insert. It **does not send**. `schedules` is `resolveDeadlineJobsOnEntry` for the new row: `02`'s invitation expiry job, plus `07`'s invitation reminder job when `07`'s 48-hour window helper holds (`07` adds it there).
   - **Last, before the callback returns:** one call to `02`'s in-transaction sender with the composed events: the deadline-job events built from `schedules`, then `buildInvitationEmailEvent({ trigger: Issued, assessmentId, now: new Date() })`. A failed send throws and rolls back lead, assessment and invitation (README, Deadline jobs are sent inside the transaction).
   - The caller translates the partial-unique violation to `AssessmentAlreadyOpenError` outside the transaction, as in `02`. The violation fails the insert before the send is reached, so no event goes out for a refused invite.
6. **When the send fails.** The action returns the error and nothing but the guest remains. The company retries; the retry finds the guest (`wasCreated: false`, resolution `email_user`), and the candidate's invitation link click verifies the email, so the assessment is visible from the first click. The worst case stays a guest with no assessment, never emailed.

**`LeadSource.Invite` skips the searchable gate.** `createLead` wraps the `isSearchable` check in `if (source !== LeadSource.Invite)`. The guest's profile keeps `isSearchable = false`, so an invitation never makes anyone findable.

**The lead-page path** keeps resolution `lead`. `issueAssessment` keeps `02`'s order and swaps the inserts for the shared helper: role check; `resolveInvitationDeadlines` before the transaction; then in the transaction `findLeadForOrganization`, the recipient read, `insertInvitedAssessment` with the lead's pipeline and `resolution: Lead`, `readAssessmentSummaries`, and **last** the same single send: the events from `schedules` plus the `Issued` event. The unique-violation translation stays outside. Its return type (`AssessmentSummary`) does not change.

### Link capture

This PR owns the capture context. It is split across two modules so it can't form an import cycle.

- **`src/server/services/auth/magic-link-capture.ts`** has no imports beyond `node:async_hooks` and types, and no `server-only`, so Inngest workers can load it. It exports `magicLinkCaptureStorage = new AsyncLocalStorage<MagicLinkCaptureSink>()`. `MagicLinkCaptureSink` (`src/lib/types/auth.ts`) is `{ receive: (link: CapturedMagicLink) => void }`, and `CapturedMagicLink` is `{ url, token }`.
- **The branch in `03`'s `sendMagicLink`** (`send-magic-link.ts`) is prepended before its step 1: `const sink = magicLinkCaptureStorage.getStore(); if (sink) { sink.receive({ url, token }); return; }`. Nothing is sent, and `03`'s account check and limiter are skipped. The link is for a user this PR already resolved, and captured links must not count against the candidate's login budget.
- **`src/server/services/auth/capture-magic-link.ts`**: `captureMagicLink({ email, callbackPath, errorCallbackHref }) → CapturedMagicLink`. It holds a local `let captured: CapturedMagicLink | null = null`. It runs `magicLinkCaptureStorage.run({ receive: (link) => { captured = link; } }, () => auth.api.signInMagicLink({ body: { email, callbackURL: callbackPath, errorCallbackURL: errorCallbackHref }, headers: new Headers() }))`. The endpoint requires headers (`requireHeaders: true`). If `captured` is still null, it throws `InvitationLinkCaptureError`. The return value lives only in the caller's memory.

Login-page links run with no store, so `sendMagicLink` sends as before.

### Imports and the Better Auth cycle

`auth-config.ts` imports `auth-hooks.ts` (→ `ensure-candidate-profile.ts`, `request-account-ingestion.ts`) and `03`'s `send-magic-link.ts` (→ `sendEmail`, and now `magic-link-capture.ts`). Three modules in this PR import `auth`: `capture-magic-link.ts`, `find-or-create-invitee-user.ts` (for `internalAdapter`), and, through the first, `send-invitation-email.ts`. None is reachable from `auth-config.ts`, so there is no cycle. Three rules keep it that way:

- `magic-link-capture.ts` imports nothing that imports `auth-config.ts`. Merging it with `capture-magic-link.ts` would make `auth-config → send-magic-link → capture → auth-config`.
- Nothing imported by `auth-config.ts`, `auth-hooks.ts` or `send-magic-link.ts` may import `src/server/services/assessment-invitations/**` or `src/server/services/assessments/**`.
- `transitionAssessment` and `adoptInvitationLink` write `verification` through Drizzle on the caller's handle, never through `internalAdapter`. Its writes run on `db` outside our transaction (see the comment in `auth-config.ts`), and importing it would pull Better Auth into every service that transitions an assessment. `hashMagicLinkToken` is a pure `src/lib` helper, so the adopt service imports no auth module.

---

## Link revocation in `transitionAssessment`

When `expectedFrom === AssessmentStatus.Invited`, after the conditional status `UPDATE` (which also stamps `02`'s `milestoneAt`) returns a row, on the same handle:

1. `select currentLinkIdentifier from assessment_invitation where assessmentId = ?`. A legacy assessment has no invitation row and skips steps 2 and 3.
2. If non-null: `delete from verification where identifier = ?`.
3. `update assessment_invitation set currentLinkIdentifier = null where assessmentId = ?`.

The service body runs inside `database.transaction(...)`: a savepoint inside a caller's transaction, a real transaction when a caller passes `db`. The status write and the revocation therefore commit together. Callers cannot skip revocation: accept, decline, cancel, `02`'s invitation expiry job (`runAssessmentDeadlineJob`) and the `06` transfer all go through this service. `transitionAssessment` still sends no events: close events stay with the callers, after commit (`02`, Transitions).

---

## Prepare-and-send

### Event and function

`INNGEST_EVENT_ASSESSMENT_INVITATION_SEND = "assessment/invitation.send"`. Payload: `assessmentInvitationSendEventSchema` (`{ assessmentId, kind: InvitationEmailKind }`). `07`'s reminder jobs dispatch the same event, so the payload changes only additively.

`src/lib/helpers/assessments/build-invitation-email-event.ts` (pure): `buildInvitationEmailEvent(request: InvitationEmailEventRequest) → InvitationEmailEventSend` returns `{ id, name, data: { assessmentId, kind }, ts: now.getTime() }`. The request is a union on `InvitationEmailTrigger` (TS-only). The trigger fixes the kind and the id:

| Trigger | Carries | Kind | Event id | Sent by |
|---|---|---|---|---|
| `Issued` | `{ assessmentId, now }` | `Invitation` | `assessment-invitation-<assessmentId>` | Both issue paths, inside the transaction, last (one send with the deadline jobs) |
| `Resend` | `{ assessmentId, requestId, now }` | `InvitationResent` | `assessment-invitation-resend-<assessmentId>-<requestId>`, with `requestId = crypto.randomUUID()` minted once per request, so an SDK-level retry of that send deduplicates and two requests do not | Company resend and candidate recovery, directly |
| `Stuck` | `{ assessmentId, runStartedAt, now }` | `Invitation` | `assessment-invitation-<assessmentId>-stuck-<runStartedAt ms>`. The plain id is deduplicated for 24 hours, so a re-send must not reuse it; one value per tool run keeps a retried batch idempotent | `02`'s re-send tool, `--stuck` (below) |

`workers/workflows/assessments/send-invitation-email.ts`: `sendAssessmentInvitationEmailFunction`:

```text
id: "assessments-send-invitation-email"
retries: ASSESSMENT_INVITATION_EMAIL_RETRIES (20)
concurrency: [{ key: "event.data.assessmentId", limit: 1 }]
onFailure: console.error("[assessments-invitation-email]", { functionId, assessmentId, kind, error: event.data.error.message })
step.run("prepare-and-send") → executePrepareAndSendInvitationEmailActivity({ assessmentId, kind, sentAt: event.ts })
```

- **Retries.** 20 is the SDK maximum and matches `02`'s deadline jobs: about 24 hours of backoff, so an outage of the Hono server or the provider doesn't lose a first invitation. A run that still fails logs `[assessments-invitation-email]`; recovery is `ops:send-deadline-jobs --stuck`, which also re-sends unsent first invitations.
- **Concurrency, not skip.** Skip would drop a resend requested while the first send runs, and the candidate who asked for a new link would get nothing. The limit also means no two `prepare-and-send` steps for one assessment execute at once, so a duplicate `Invitation` run (a `--stuck` re-send, a dashboard replay) or an `Issued` run queued behind a company Resend always sees the other's completed `firstSentAt` stamp (`AlreadySent`) instead of racing its provider call.
- **No `cancelOn`.** The function is shared by the first send, resends and `07`'s reminders. Adopt's re-check discards a moot run, and a cancel would drop a resend the candidate is waiting for.
- A run that exhausts its retries leaves at most one adopted, undelivered link. Its token never left the process, and the next resend replaces it.

The activity calls `sendInvitationEmail` and maps errors with `toInngestError`, which gains `EmailNotConfiguredError`, `EmailRenderError` and `EmailSendRejectedError` as non-retriable. `EmailSendTransientError`, `InvitationLinkCaptureError`, `AssessmentRowNotCommittedError` and `06`'s `InvitationLinkOwnerChangedError` pass through and are retried. It returns `InvitationEmailRunResult` (`{ eligibility: InvitationEmailEligibility; transportKind: EmailTransportKind | null }`), which is JSON-safe and holds no secret.

### The service

`src/server/services/assessment-invitations/send-invitation-email.ts`: `sendInvitationEmail({ assessmentId, kind, sentAt })`. Business logic lives here rather than in the activity. **The url, token and identifier exist only in local variables in this function and are never logged or returned.**

1. **Target.** `findInvitationSendTarget({ assessmentId })` (in `helpers.ts`) reads the assessment, the invitation snapshot, and the candidate's primary `user.email` through `candidateProfile`.
   - **No assessment row.** The `Issued` event is sent inside the issue transaction, so its run can start before `COMMIT` is visible (README, Deadline jobs are sent inside the transaction). While `now < sentAt + ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS` (`isDeadlinePassed` is false), throw `AssessmentRowNotCommittedError`, which is retriable, so the retry finds the committed row. After the window the issue rolled back: return `NoAssessment`, not retried.
   - **Assessment, no invitation row** (a legacy assessment): `NoInvitation`.
   - If the unlocked pre-check is otherwise ineligible (including `AlreadySent`), return that result without creating a link.
2. **Capture.** `buildInvitationLinkRoutes(assessmentId)` returns `{ callbackPath, errorCallbackHref }`:
   - `callbackPath` is `/dashboard/assessments/<id>`.
   - `errorCallbackHref` is `03`'s `buildAuthRouteHref({ route: Login, callbackPath })` plus `&assessment=<id>`.

   Better Auth appends `error=<code>` itself (`magic-link/index.mjs:112-115`). `03`'s `/login` resolves `callbackURL`, so a signed-in visitor of a dead link goes straight to the assessment, and the `assessment` param drives the recovery button.

   Then `captureMagicLink({ email: primaryEmail, callbackPath, errorCallbackHref })`. The link is issued for the primary email because verify looks up users by that email.
3. **Adopt or discard.** `adoptInvitationLink({ assessmentId, kind, linkIdentifier: hashMagicLinkToken(token), now: new Date() })` in `adopt-invitation-link.ts`, in `db.transaction`. `now` is the worker's clock at adopt, like every send-time eligibility check; only job timing uses the database clock (`02`, Handlers).
   - `lockAssessmentById` (`02`'s, in `assessments/helpers.ts`, `FOR UPDATE`, no visibility filter). Then read the invitation, brief (`title`, `expectedHours`, `deadlineDays`), workspace name and `assessment.dueAt`.
   - `resolveInvitationEmailEligibility(kind, snapshot, now)`.
   - **Eligible:** delete `verification` where `identifier = previous currentLinkIdentifier` (skip if null). Update `verification.expiresAt = invitation.expiresAt` where `identifier = linkIdentifier`; if zero rows match, throw `InvitationLinkCaptureError` (retriable; the whole step starts over). Update the invitation: `currentLinkIdentifier = linkIdentifier`, `sendCount = sendCount + 1`, `lastSentAt = now`. Return `InvitationEmailContent`.
   - **Ineligible:** delete `verification` where `identifier = linkIdentifier`, and return `null`. The service returns the eligibility with `transportKind: null`. Nothing is retried.
   - **Owner changed** (added by `06`): the link was captured for an email that is no longer the owner's `user.email`, because a transfer committed between capture and adopt. Delete `verification` where `identifier = linkIdentifier` and throw `InvitationLinkOwnerChangedError`, which is retriable, so the step starts over and captures for the new owner. This is not an eligibility result and is the one discard that retries.
4. **Send.** `sendEmail({ to: content.recipientEmail, template: { kind: EmailTemplateKind.Invitation | InvitationResent, props } })`. `props` is built from `content` and `url` in memory.
5. **Stamp.** `update assessment_invitation set firstSentAt = now where assessmentId = ? and firstSentAt is null`, for both kinds.

**Why `firstSentAt` is stamped after the provider call, not at adopt.** `Invitation` is eligible only while `firstSentAt IS NULL`. If adopt stamped it, a retry of a first send that failed at step 4 would find `AlreadySent` and discard, and the invitation would be lost. Stamped after success, a retried first send stays eligible until one attempt delivers.

**Delivery is at least once.** A retry after any failure runs 1–5 again, and step 3 deletes the link the failed attempt adopted. The candidate gets two emails, of which only the newer link works, only in two cases: the provider accepted an attempt but the response was lost, or the stamp in step 5 failed. The older link lands on the recovery path. `sendCount` counts adopted attempts, not deliveries. Delivery is `08`'s `deliveredAt`. Resend tags for that correlation are added by `08`, not here.

**Invariant 7, precisely.** Eligibility is checked under the assessment lock in the same step, immediately before `sendEmail` (`01`, State handling). A transition that commits after adopt but before the provider call deletes the adopted link. The email then carries a dead link, which is the README's "Resend vs Accept" resolution.

### Eligibility

`src/lib/helpers/assessments/resolve-invitation-email-eligibility.ts` is pure and owned by this PR: `(kind: InvitationEmailKind, snapshot: InvitationEmailSnapshot, now: Date) → InvitationEmailEligibility`. The snapshot is `{ status, invitationExpiresAt: Date | null, firstSentAt: Date | null }`. It runs on a found assessment; `NoAssessment` is decided by the service before it (step 1). Checks run in order:

| Snapshot | `Invitation` | `InvitationResent` |
|---|---|---|
| `invitationExpiresAt` null (no invitation) | `NoInvitation` | `NoInvitation` |
| `status ≠ invited` | `NotInvited` | `NotInvited` |
| `isDeadlinePassed({ deadline: invitationExpiresAt, now })` | `InvitationClosed` | `InvitationClosed` |
| `firstSentAt` not null | `AlreadySent` | `Eligible` |
| otherwise | `Eligible` | `Eligible` |

`AlreadySent` makes `Invitation` idempotent without a sweep. It stops a second first email in three cases: a step retried after the stamp committed but before Inngest checkpointed the result; an `Issued` run queued behind a company Resend, which stamps `firstSentAt` too; and a duplicate `Invitation` run from a `--stuck` re-send or a dashboard replay. `07` extends the helper with kinds and snapshot fields for emails 3–7.

### Re-sending unsent first invitations

`04` extends `02`'s re-send tool (`scripts/ops/send-assessment-deadline-jobs.ts`, `ops:send-deadline-jobs`; `02`, Re-sending jobs). Nothing sweeps: the first send is scheduled atomically with the invitation, and this covers only a run that exhausted its retries or an exhausted Inngest quota.

`src/server/services/assessment-invitations/list-unsent-first-invitations.ts`: `listUnsentFirstInvitations({ database }) → string[]` selects assessment ids where all of these hold:

- `assessment.status = invited`;
- the clock is `OnTime`: `invitation.expires_at > now() at time zone 'utc'` (the database clock, as for `02`'s stuck rows);
- `invitation.firstSentAt IS NULL`;
- `invitation.createdAt < now() − ASSESSMENT_INVITATION_UNSENT_STUCK_AFTER_MS` (10 minutes).

In `--stuck` mode, `resendAssessmentDeadlineJobs` also sends `buildInvitationEmailEvent({ trigger: Stuck, assessmentId, runStartedAt, now })` for each id, in the same batches, with one `runStartedAt` for the whole run. It returns a count, never rows.

- **The age** is at least `ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS`, so a first send still inside its uncommitted-row retries is not doubled; a unit test pins the relation. A healthy first send stamps `firstSentAt` within seconds.
- **Re-sending is always safe.** Concurrency 1 per assessment and `AlreadySent` stop a duplicate email; adopt's re-check stops a moot one.
- **A permanently rejected address** (`EmailSendRejectedError`, so `firstSentAt` stays null) is listed on every `--stuck` run until it expires. Each re-send is refused by the provider again. The company's "Not sent yet" and **Resend invitation** remain.

The runbook is `02`'s, plus: run `--stuck` whenever `[assessments-invitation-email]` appears in the logs.

### The template

`src/server/email/templates/invitation-email.tsx`: `InvitationEmail(props: InvitationEmailProps)` renders both kinds. Props: `workspaceName`, `briefTitle`, `expectedHours`, `signInUrl`, `acceptByLabel`, `due: InvitationEmailDue`, `isResend`. `due` is a discriminated union on `InvitationEmailDueKind`: `Pinned` carries `{ dueAtLabel }`, `AfterAccept` carries `{ deadlineDays }`.

- Subject (`renderEmail`): `Invitation` → "{workspaceName} invited you to an assessment". `InvitationResent` → "Your new link for {briefTitle}". The subject never contains the link.
- Body: brief title and expected hours. "Accept by {acceptByLabel}". Then either "Due {dueAtLabel}" or "You'll have {deadlineDays} days after you accept". A button and a fallback link to `signInUrl`. "This link signs you in and works once. If it has expired or was already used, the page it opens lets you ask for a new one." The resend variant adds: "Earlier links for this invitation no longer work."
- Labels come from `formatInvitationTime({ instant, timeZone })` (pure, `src/lib/helpers/assessments/`), for example `Fri 19 Sep 2026, 5:00 PM CEST (15:00 UTC)`. It uses `@date-fns/tz`, which `02` adds.
- Company text is rendered only as React children (`01`, Rendering and escaping).

---

## Visibility

`src/lib/helpers/assessments/is-assessment-visible-to-candidate.ts` is pure: `({ resolution: AssessmentInvitationResolution | null, emailVerified }) → boolean`. It returns false only for `email_user` with `emailVerified` false. A legacy row with no invitation is always visible.

Visibility is enforced once, in the shared candidate helpers, so every candidate path inherits it: list, load, accept, decline, and also submit, pull-request listing, the dashboard mirror and the workbench.

- `assessments/helpers.ts` gains `readCandidateAssessmentAccess({ userId, assessmentId, database, lock })`. It selects the assessment (every column `02`'s callers read, including `submitRequestedAt`), the invitation (left join), and `user.emailVerified` through `candidateProfile`. With `lock`, it uses `FOR UPDATE OF assessment`, which is legal on the inner side of the left join. `findAssessmentForCandidate` and `lockAssessmentForCandidate` call it and return `null` when not visible, so callers throw `AssessmentNotFoundError` (404, not 403). `acceptAssessment` and `declineAssessment` need no code change, and `02`'s submit claim and finalize transactions, `openWorkbench`'s claim transaction and `retryAssessmentProvisioning` inherit the filter.
- **`lockAssessmentById` is never filtered.** `02`'s deadline jobs, `markAssessmentInProgress` and this PR's adopt use it, and a hidden `email_user` invitation must still expire and still receive its email.
- `listCandidateAssessments` selects `resolution` and `emailVerified`, filters with the same helper, and returns `CandidateAssessmentList` (`{ assessments, awaitingVerificationCount }`). The count is the number of hidden rows still `invited` whose clock is `OnTime`. Status alone lags the clock until the invitation expiry job runs (`02`, What enforces a deadline, and when).
- `loadCandidateAssessment` uses the unfiltered read. Not visible, `invited` and clock `OnTime` → it returns the narrow `{ view: CandidateAssessmentView.VerifyEmail, assessmentId, nextViewChangeAt: invitation.expiresAt }` with no workspace, brief, dates or disclosure. Not visible in any other case, including `invited` past `expiresAt` → `AssessmentNotFoundError`, so the page answers the same before and after the job writes `expired`. `02`'s `RefreshAtInstant` mounts on the narrow variant too, so an open prompt turns into not-found at `expiresAt`. Visible → `02`'s full detail.
- `resolveCandidateAssessmentView` takes `02`'s `CandidateAssessmentViewInput = AssessmentClockInput & { … }`; this PR adds `user: CandidateViewUser` (`{ emailVerified }`) and `resolution` to it, never to the shared `AssessmentClockInput`, which company actions and `resolveNextViewChangeAt` also take. In the `invited` branch of `02`'s status switch: clock `InvitationExpired` → `InvitationClosed`; resolution `email_user` and not verified → `VerifyEmail`; otherwise `AwaitingAcceptance` (`05`'s readiness views). `VerifyEmail` never applies to any other status, including `SubmissionPending`.

**The verify prompt is reachable.** Password sign-up does not verify email here (`emailAndPassword` has no verification configured). If a mail scanner consumed the link, a signed-in password user is sent by `03` to the `callbackURL` page, which renders `verify_email`. **Email me a sign-in link** calls `sendAssessmentVerificationLink` (`src/app/dashboard/actions.ts`, authenticated). The action takes only `{ assessmentId | null }` and calls `03`'s service `requestSignInLink({ email: user.email, callbackPath })`, with `callbackPath` built from `AppRoute.Assessments` (and the id when given). The email is always the session's own address, never input. `03`'s per-email limiter applies. Clicking the link verifies the email, so the next load is visible.

---

## Company: Resend invitation

`src/lib/helpers/assessments/can-resend-invitation.ts` is pure: `({ status, invitation, clock }: { status: AssessmentStatus; invitation: { expiresAt: Date } | null; clock: AssessmentClockState }) → boolean`. It is true only when `invitation !== null`, `status === invited` and `clock === OnTime` — a legacy `invited` row with no invitation row must never resend, even though its clock, having no `expiresAt` to check, also reads `OnTime`. The button and the services both read it: the button through `02`'s `resolveCompanyAssessmentActions`, which resolves the clock once from `AssessmentClockInput` and returns `canResendInvitation` from that same clock and `input.invitation`; `resendAssessmentInvitation` and `requestAssessmentLinkRecovery` resolve the clock with `02`'s `readAssessmentClock({ row, now: new Date(), database })` before calling it. None of these is a candidate decision, so none uses `requestedAt`.

`resend-assessment-invitation.ts`: `resendAssessmentInvitation({ organizationId, actorUserId, assessmentId })`:

1. `assertOrganizationRole` (manager).
2. `findAssessmentForOrganization`. Missing → `AssessmentNotFoundError`. `readAssessmentClock`; `!canResendInvitation({ status, invitation, clock })` → `AssessmentInvitationNotResendableError`.
3. `consumeAssessmentLinkResendBudget({ assessmentId })` (in `helpers.ts`). When the budget is spent it throws `AssessmentLinkResendRateLimitError`. A Redis outage falls back to the in-memory insurance limiter and is not a rate limit.
4. `inngest.send(buildInvitationEmailEvent({ trigger: Resend, assessmentId, requestId: crypto.randomUUID(), now }))`. Returns `void`; a failed send throws to the company.

The limiter is one `RateLimiterRedis` (`keyPrefix: "assessment-link-resend"`, `ASSESSMENT_LINK_RESEND_RATE_LIMIT` = 3 per `ASSESSMENT_LINK_RESEND_RATE_LIMIT_WINDOW_SECONDS` = 3600, keyed by `assessmentId`). It lives in the service helper because two action files and `07`'s access link must share one budget.

## Candidate: Send a new link

`request-assessment-link-recovery.ts`: `requestAssessmentLinkRecovery({ assessmentId })`:

1. `consumeAssessmentLinkResendBudget`. When the budget is spent, stop.
2. Read the assessment by id, with no user scope, and `readAssessmentClock`.
3. If `canResendInvitation({ status, invitation, clock })` → `inngest.send(buildInvitationEmailEvent({ trigger: Resend, … }))`. Otherwise do nothing. `07` adds the access-link branch after Accept.

`requestNewAssessmentLink` in `src/app/(auth)/actions.ts` is a **public** inline action: `"use server"`, `requestNewAssessmentLinkSchema.safeParse`, call the service, catch and log every error. It always returns the same `ActionResult`: "If this assessment is still open, we've emailed a new link." Invalid input, an unknown id, a closed assessment, a spent budget and a failure are indistinguishable. The recipient is always `invitation.recipientEmail`, and the page accepts no address.

**Resends are direct sends with no close event.** Neither path commits state, so there is no transaction to send inside and nothing for a crash to lose: a failed send surfaces to the company, or is logged by the public action, and the person clicks again. Neither closes an invitation or a deadline, so neither sends `02`'s close events, and the send function has no `cancelOn` (Event and function).

---

## `firstOpenedAt`

`record-invitation-opened.ts`: `recordInvitationOpened({ userId, assessmentId })`. It resolves the assessment through `findAssessmentForCandidate` (visibility-filtered), then runs `update assessment_invitation set firstOpenedAt = now where assessmentId = ? and firstOpenedAt is null`.

`CandidateAssessmentPanel` calls it after a successful load whose view is not `verify_email`, and catches and logs failures so a progress stamp cannot break the page. It runs in the server component, not at verify, so a mail scanner that fetches the link records nothing. Link prefetch stops at `(shell)/loading.tsx`, so the list page's `<Link>`s do not trigger it. `02`'s `RefreshAtInstant` re-renders the panel at each boundary; the repeat updates zero rows.

---

## The company never sees the link

- Actions return `{ assessmentId }` or `void`. `loadBusinessAssessment` extends `02`'s `AssessmentInvitationView` with `sendCount`, `firstSentAt`, `lastSentAt` and `firstOpenedAt`, and never selects `currentLinkIdentifier`.
- The url, token and identifier stay inside `sendInvitationEmail`. Step output, `console` calls (including `onFailure`) and thrown messages carry ids and enum values only. `01`'s console transport cannot run on a non-localhost origin.

---

## State handling

| Write | Guard | Transaction / lock | After commit | Idempotency / retry |
|---|---|---|---|---|
| Guest `user` (`internalAdapter.createUser`) | Manager role; preflight (brief active, pipeline open, deadlines valid); no user with this normalised email | None (Better Auth's adapter on `db`); unique `user.email` | `user.create.after` → `ensureCandidateProfile` (errors swallowed) | Unique conflict → re-read. A repeat finds the user. Worst case: a guest with no assessment, never emailed (also after a failed send) |
| Invite transaction: profile repair, `displayName`, lead, assessment, invitation; then one send, last: invitation expiry job, `07`'s invitation reminder when its window holds, `Issued` event | Re-checked in tx: manager role, brief locked and active, pipeline open with a first stage, the preflight deadlines, partial unique index | One `db.transaction`; brief row lock (`lockBriefForOrganization`), held during the send; `createLead` in a savepoint | Nothing | Atomic with its events. A failed send throws and rolls back; the company's retry reuses the guest as `email_user`. A duplicate send → `AssessmentAlreadyOpenError` (translated outside the aborted transaction, as in `02`), before any event, and the new lead rolls back too. Lead race → `LeadAlreadyInPipelineError` in the savepoint → re-select |
| Lead-path `issueAssessment` | As `02` | As `02`, via `insertInvitedAssessment`; the same single send last, after `readAssessmentSummaries` | Nothing | Same |
| Send the `Issued` event | Inside the transaction, after every write and read | The caller's; one `inngest.send` with the deadline jobs | — | Send fails → rollback. Send succeeds, commit fails → the run finds no assessment, retries through `ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS`, then returns `NoAssessment`. Run starts before `COMMIT` is visible → `AssessmentRowNotCommittedError`, retried until the row appears. Event id `assessment-invitation-<id>` |
| `--stuck` re-send of an unsent first invitation | `invited`, `OnTime`, `firstSentAt IS NULL`, invitation older than 10 min | None (read, then `inngest.send`) | — | Id suffixed per tool run. A duplicate run → `AlreadySent` at adopt |
| Adopt or discard link (`verification` delete/update, `currentLinkIdentifier`, `sendCount`, `lastSentAt`) | `resolveInvitationEmailEligibility` under lock, `now = new Date()` | `db.transaction`; `SELECT … FOR UPDATE` on `assessment` before touching invitation or verification; concurrency 1 per assessment across runs | `sendEmail` | Retry regenerates the link, and the next adopt deletes the previous one. Nothing captured, or the captured row is missing → `InvitationLinkCaptureError`, retried. Owner email changed (`06`) → discard and `InvitationLinkOwnerChangedError`, retried. Ineligible → discard, no retry |
| Email send | Eligible at adopt in the same step | — | Stamp `firstSentAt` | At least once; a duplicate carries a dead link. No provider idempotency key (`01`). 20 retries, then `onFailure` logs |
| `firstSentAt` stamp | Provider accepted; `firstSentAt IS NULL` | Single conditional `UPDATE` | — | Set once. If it fails, the step retries, and a second email with a newer link is possible |
| Revocation in `transitionAssessment` (`expectedFrom = invited`) | The status `UPDATE` matched a row | `database.transaction` (savepoint in callers, including `02`'s invitation expiry job); the `UPDATE`'s row lock serialises it with adopt | — | Deleting a missing row is a no-op; nulling is idempotent |
| Company resend send | Manager role; `canResendInvitation`; resend budget | None (read only) | — | Event id per request. The budget bounds repeats. Adopt re-checks, so a stale request is discarded |
| Public recovery send | Resend budget; `canResendInvitation` | None | — | Same; identical response always |
| `firstOpenedAt` | Visible to this user; `firstOpenedAt IS NULL` | Single conditional `UPDATE` | — | The first load wins; later loads and refreshes update zero rows |
| Verify-email sign-in link | Signed in; `03`'s per-email limit | `03`'s | `03`'s | `03`'s |

Postgres runs at `READ COMMITTED`, so each statement sees rows committed before it began. That is what lets revocation's `select currentLinkIdentifier`, which runs after the status `UPDATE` has waited on an adopt lock, see the adopted identifier. It is also why a run started before the issue's `COMMIT` sees no assessment at all.

### Races

| Race | Resolution |
|---|---|
| Two invites for one new email (any workspaces) | Unique `user.email`: one `createUser` wins (`email_guest`). The loser re-reads and continues as `email_user`. Its assessment stays hidden until the guest's first link click verifies the email, which either link does. The same brief in the same workspace → the second insert hits the partial unique index → `AssessmentAlreadyOpenError` |
| Invite vs the candidate signing up | Signup wins → the invite re-reads, and the unverified password account gets `email_user`, hidden until a link or the verify prompt. Invite wins → Better Auth refuses the signup (user exists), and the candidate uses the invitation or "Email me a sign-in link" |
| Resend vs Accept | Both lock the assessment row. Adopt first → Accept's revocation deletes the adopted link, and the email carries a dead link. Accept first → adopt sees `accepted`, deletes its new row, and sends nothing |
| Resend vs Cancel, or vs the invitation expiry job | Same lock, same outcomes. From `expiresAt` adopt returns `InvitationClosed` by the clock; after the job commits `expired` at `expiresAt + grace` it returns `NotInvited`. Both discard |
| Two resends at once | The concurrency limit runs them one after another. Without it, the row lock still orders the adopts, and the second deletes the first's link. Two emails; the first link is dead |
| Candidate clicks link N while a resend adopts N+1 | Verify deletes N itself. Adopt's delete of N is a no-op. The candidate is signed in, and N+1 still works until replaced or used |
| Inngest unreachable during Invite | The send inside the transaction throws; lead, assessment and invitation roll back. The guest remains. The company retries: resolution `email_user`, visible from the candidate's first link click |
| The send succeeds, then the commit fails or the process dies | The `Issued` run finds no assessment, retries through the uncommitted-row window, then returns `NoAssessment`. The invitation expiry job returns `Stale` (`02`) |
| The `Issued` run starts before `COMMIT` is visible | `findInvitationSendTarget` finds no assessment inside the window → `AssessmentRowNotCommittedError`, retried with backoff (15 s, 30 s, …); the retry finds the committed row and sends once |
| Company Resend runs before the queued `Issued` run | Resend adopts, sends and stamps `firstSentAt`. The `Issued` run returns `AlreadySent`. One email |
| First send exhausts its retries (long outage, exhausted quota) | `onFailure` logs `[assessments-invitation-email]`; the company page shows "Not sent yet". `--stuck` re-sends the `Issued` kind with a suffixed id, or the company resends |
| Two tabs open the page first | Conditional `firstOpenedAt IS NULL` update; one row change |

### Invariants

- **1** `currentLinkIdentifier IS NOT NULL ⇒ status = invited`. Only adopt sets it, only under lock with status `invited`. Every exit from `invited` nulls it in the transition's transaction, and both writers hold the assessment row lock.
- **7** An email is sent only if eligible when sent: eligibility runs under lock in the same step, immediately before `sendEmail`. An ineligible run, including a redundant `Invitation` (`AlreadySent`), deletes its link and sends nothing.
- **9** An `email_user` assessment is visible only to a verified user. The shared candidate helpers filter every read and write. `verify_email` exposes only the id the user navigated to, and only while the invitation is open.
- **12** kept: both invite paths insert only through `insertInvitedAssessment`, so the partial unique index governs every insert.
- **13** kept: both invite paths send `insertInvitedAssessment`'s `schedules`, including the invitation expiry job, in the transaction that commits the invitation.
- **16** Nothing commits without its first invitation email being scheduled: the `Issued` event is in the same single send, last in the transaction, so a failed send rolls the invitation back (README, Invariants).

### Unit tests (pure helpers only)

- `tests/unit/assessments/resolve-invitation-email-eligibility.test.ts`:
  - every `AssessmentStatus` other than `invited` → `NotInvited` for both kinds (the adopt half of invariant 1);
  - `now = expiresAt` → `InvitationClosed`; `expiresAt − 1ms` → `Eligible`;
  - no invitation → `NoInvitation`;
  - `firstSentAt` set → `AlreadySent` for `Invitation` and `Eligible` for `InvitationResent`;
  - closed with `firstSentAt` set → `InvitationClosed` (order).
- `tests/unit/assessments/build-invitation-email-event.test.ts`: `Issued` → the plain id and `ts = now`; `Resend` embeds its request id; `Stuck` embeds `runStartedAt` and never equals the plain id; two `Stuck` requests with one `runStartedAt` give one id.
- `tests/unit/assessments/assessment-invitation-timing-constants.test.ts`: `ASSESSMENT_INVITATION_UNSENT_STUCK_AFTER_MS ≥ ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS`; `ASSESSMENT_INVITATION_EMAIL_RETRIES` is 20.
- The capture context and the uncommitted-row branch have no pure logic of their own and no unit test. Verification steps 6, 16 and 18 cover them.
- `tests/unit/assessments/is-assessment-visible-to-candidate.test.ts`: all four resolutions × verified/unverified, plus null resolution (invariant 9).
- `tests/unit/assessments/resolve-candidate-assessment-view.test.ts` (`02`'s): unverified `email_user` while `OnTime` → `verify_email`, beating `awaiting_acceptance` (`05` swaps in its readiness views); the same row at `now = expiresAt` → `invitation_closed` (the loader answers not-found first); verified `email_user` falls through; `email_guest` and `lead` never yield it; no non-`invited` status yields it.
- `tests/unit/assessments/can-resend-invitation.test.ts`: `invited`, invitation present, clock `OnTime` → true; clock `InvitationExpired`, other statuses, or `invitation: null` with clock `OnTime` (a legacy `invited` row with no invitation) → false.
- `tests/unit/assessments/build-invitation-link-routes.test.ts`: relative paths only; `errorCallbackHref` carries `callbackURL` equal to `callbackPath` and `assessment=<id>`; no `error` param.
- `tests/unit/assessments/format-invitation-time.test.ts`: zone label and UTC; a DST boundary; a half-hour zone (`Asia/Kolkata`).
- `tests/unit/assessments/invite-candidate-schemas.test.ts`: email trimmed; blank name → undefined; name length cap; `requestNewAssessmentLinkSchema` rejects a non-uuid.
- `tests/unit/email/render-email.test.tsx` (`01`'s): both invitation kinds render the subject, both due variants and the UTC label; a brief title with `<script>` appears escaped in the HTML; the subject contains no URL.

The transition half of invariant 1, the visibility filter in SQL reads and the unsent-invitation select are service tests once DB mocks exist (`tests/setup.ts` registers none today).

---

## Schema changes

```ts
export const leadSourceEnum = pgEnum("lead_source", ["search", "manual", "invite"]);

export const assessmentInvitationResolutionEnum = pgEnum(
  "assessment_invitation_resolution",
  ["lead", "email_user", "email_guest"],
);

// assessment_invitation (02) gains:
// Hash of the one live invitation link's token; null once used, replaced, or revoked.
currentLinkIdentifier: text("current_link_identifier"),
sendCount: integer("send_count").notNull().default(0),
firstSentAt: timestamp("first_sent_at"),
lastSentAt: timestamp("last_sent_at"),
// First candidate page load with a session, not link verification (mail scanners).
firstOpenedAt: timestamp("first_opened_at"),

// verification (Better Auth's table) gains a third pgTable argument:
// Better Auth looks up by identifier on every verify; we delete by it on replace and revoke.
(table) => [index("verification_identifier_idx").on(table.identifier)],
```

Better Auth reads the table by field name, so an index it doesn't declare changes nothing for it.

TS mirrors with identical values: `LeadSource.Invite = "invite"` (`src/lib/enums/leads.ts`); `AssessmentInvitationResolution.EmailUser = "email_user"` and `EmailGuest = "email_guest"` (`src/lib/enums/assessments.ts`). `LEAD_SOURCE_LABELS` gains `Invite: "Invitation"`, and `toLeadSource` covers it through `Object.values`.

> After editing `schema.ts`, merge `origin/main`, then run `bun run db:generate` and, when ready, `bun run db:migrate`.

---

## UI

Business, `src/app/org/[orgSlug]/briefs/[briefId]/components/`:

- **`invite-candidate-form.tsx`** (client; shadcn `dialog`). Trigger: "Invite by email" (Phosphor `EnvelopeSimple`, `cursor-pointer`), in `BriefEditorPanel`'s header beside `BriefStatusControl`, only when the brief is `active`. Fields:
  - Email (required).
  - Name (optional; the hint says it is used only for someone new to recruit-me).
  - Pipeline `Select` (required), preselected to `defaultPipelineId`.
  - **Invitation expires by** and optional **Due date**, the same inputs, defaults, rounding preview and validation as `02`'s issue form.
  - The zone from `02`'s `useLocalTimeZone()`, sent as `timeZone`; submit stays disabled while it is `null`, as on `02`'s form.

  With no open pipelines, the trigger is disabled and a tooltip links to pipelines. Pending state on submit. On success: "Invitation to {email} is on its way" with a link to `/org/[orgSlug]/assessments/[id]`. Errors come from `result.error.message`, including a failed send, which the sender can retry.
- `BriefEditorPanel` loads `listInvitePipelineOptions({ organizationId, actorUserId })` → `InvitePipelineOptions` (`{ pipelines: PipelineOption[], defaultPipelineId: string | null }`). **Most recently used open pipeline:** the pipeline of the newest `lead` (by `lead.createdAt`) in this workspace with `createdByUserId = actor` whose pipeline is `open`. If there is none, the open pipeline with the newest `pipeline.createdAt`. If there is none, `null`.

Business, `src/app/org/[orgSlug]/assessments/[assessmentId]/components/`:

- **`resend-invitation-button.tsx`**: rendered on `isManager && detail.actions.canResendInvitation`, beside `CancelAssessmentButton`. Next to it: "Last sent {lastSentAt}", or "Not sent yet" when `firstSentAt` is null. On success: "A new invitation link is on its way". The link is never shown. `02`'s `RefreshAtInstant` on the detail panel hides it at `expiresAt`.

Candidate:

- **`src/app/dashboard/(shell)/assessments/[assessmentId]/components/verify-email-prompt.tsx`**: the `verify_email` view. "Confirm it's your inbox to see this invitation." **Email me a sign-in link** (`sendAssessmentVerificationLink` with the id). It shows no workspace or brief.
- `candidate-assessments-panel.tsx`: when `awaitingVerificationCount > 0`, an `Alert` saying "You have an invitation waiting. Confirm your email to see it", with the same button (id `null`).

Auth:

- `src/app/(auth)/login/page.tsx` reads `LOGIN_ASSESSMENT_QUERY_PARAM`. When it is present, it renders **`src/app/(auth)/components/request-new-link-button.tsx`** under `03`'s error message. After one click the button is replaced by the fixed confirmation. A signed-in visitor never sees it: the error URL carries `callbackURL`, and `03`'s `redirectSignedInUser` sends them to the assessment.

Phosphor only, semantic tokens only, `cursor-pointer` on every clickable element. No new shadcn installs (`dialog`, `select`, `alert`, `tooltip` exist).

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `lead_source` + `invite`; resolution enum + `email_user`, `email_guest`; five `assessment_invitation` columns; `verification_identifier_idx` |
| `src/lib/enums/leads.ts` | `LeadSource.Invite` |
| `src/lib/enums/assessments.ts` | `AssessmentInvitationResolution` + 2; `CandidateAssessmentView.VerifyEmail`; **new** TS-only `InvitationEmailKind`, `InvitationEmailEligibility` (incl. `AlreadySent`, `NoAssessment`), `InvitationEmailTrigger` (`Issued`, `Resend`, `Stuck`), `InvitationEmailDueKind` |
| `src/lib/types/auth.ts` | `CapturedMagicLink`, `MagicLinkCaptureSink` |
| `src/server/services/auth/magic-link-capture.ts` | **new**: `magicLinkCaptureStorage` (`AsyncLocalStorage`; no auth imports, no `server-only`) |
| `src/server/services/auth/capture-magic-link.ts` | **new**: `captureMagicLink` |
| `src/server/services/auth/send-magic-link.ts` (`03`) | Prepended capture branch |
| `src/server/auth-config.ts` | No code change: it already hands `03`'s `sendMagicLink` to the plugin, and the branch lives in that service. Its import graph now includes `magic-link-capture.ts` (see Imports) |
| `src/lib/enums/email.ts` (`01`) | `EmailTemplateKind.Invitation`, `InvitationResent` |
| `src/lib/types/email.ts` (`01`) | `InvitationEmailProps`, `InvitationEmailDue`; two union members |
| `src/lib/types/assessments.ts` | `InviteCandidateResult`, `InvitedAssessmentInsert` (`{ assessmentId, schedules }`), `InvitationEmailSnapshot` (with `firstSentAt`), `InvitationEmailContent`, `InvitationEmailRunResult`, `InvitationEmailEventRequest`, `InvitationEmailEventSend`, `CandidateAssessmentList`, the `verify_email` load variant (with `nextViewChangeAt`); `CandidateViewUser` (`{ emailVerified }`); `CandidateAssessmentViewInput` gains `user: CandidateViewUser` and `resolution`; `AssessmentInvitationView` gains `sendCount`, `firstSentAt`, `lastSentAt`, `firstOpenedAt`; `CompanyAssessmentActions` gains `canResendInvitation` |
| `src/lib/types/pipelines.ts` | `PipelineOption`, `InvitePipelineOptions` |
| `src/lib/constants/assessments.ts` | `ASSESSMENT_INVITATION_EMAIL_RETRIES` (20), `ASSESSMENT_INVITATION_UNSENT_STUCK_AFTER_MS` (10 min), `ASSESSMENT_LINK_RESEND_RATE_LIMIT`, `ASSESSMENT_LINK_RESEND_RATE_LIMIT_WINDOW_SECONDS`, `ASSESSMENT_INVITEE_NAME_MAX_CHARS` |
| `src/lib/constants/auth.ts` | `LOGIN_ASSESSMENT_QUERY_PARAM` |
| `src/lib/constants/leads.ts` | `LEAD_SOURCE_LABELS[Invite]` |
| `src/lib/constants/inngest-events.ts` | `INNGEST_EVENT_ASSESSMENT_INVITATION_SEND` |
| `src/lib/errors/assessments.ts` | `InviteeUserProvisioningError`, `InvitationLinkCaptureError`, `AssessmentInvitationNotResendableError`, `AssessmentLinkResendRateLimitError` |
| `src/lib/schemas.ts` | `inviteCandidateByEmailSchema` (reuses `02`'s deadline fields and `timeZoneSchema`), `resendAssessmentInvitationSchema`, `requestNewAssessmentLinkSchema`, `sendAssessmentVerificationLinkSchema`, `assessmentInvitationSendEventSchema` + type |
| `src/lib/helpers/assessments/resolve-invitation-email-eligibility.ts`, `is-assessment-visible-to-candidate.ts`, `can-resend-invitation.ts`, `build-invitation-link-routes.ts`, `build-invitation-email-event.ts`, `format-invitation-time.ts` | **new**: pure, tested |
| `src/lib/helpers/assessments/resolve-candidate-assessment-view.ts` (`02`) | `VerifyEmail` in the `invited` branch while `OnTime` |
| `src/lib/helpers/assessments/resolve-company-assessment-actions.ts` (`02`) | `canResendInvitation` |
| `src/server/services/assessment-invitations/invite-candidate-by-email.ts`, `find-or-create-invitee-user.ts`, `send-invitation-email.ts`, `adopt-invitation-link.ts`, `resend-assessment-invitation.ts`, `request-assessment-link-recovery.ts`, `record-invitation-opened.ts`, `list-unsent-first-invitations.ts`, `helpers.ts` | **new** |
| `src/server/services/assessments/helpers.ts` | `insertInvitedAssessment` (returns `schedules`, never sends), `readCandidateAssessmentAccess`; visibility in `findAssessmentForCandidate` / `lockAssessmentForCandidate`; `lockAssessmentById` unchanged |
| `src/server/services/assessments/issue-assessment.ts` | Uses `insertInvitedAssessment`; the `Issued` event joins `02`'s single send, last in the transaction |
| `src/server/services/assessments/resend-assessment-deadline-jobs.ts` (`02`) | `Stuck` mode also sends unsent first invitations |
| `src/server/services/assessments/transition-assessment.ts` | Link revocation on `expectedFrom = invited`, beside `02`'s `milestoneAt`; body in `database.transaction` |
| `src/server/services/assessments/list-candidate-assessments.ts` | Visibility filter; `awaitingVerificationCount` from the clock |
| `src/server/services/assessments/load-assessment.ts` | `verify_email` variant (not-found past `expiresAt`); business detail send facts |
| `src/server/services/leads/create-lead.ts` | Skip the searchable gate for `LeadSource.Invite` |
| `src/server/services/pipelines/list-invite-pipeline-options.ts` | **new** |
| `src/server/email/templates/invitation-email.tsx` | **new** |
| `src/server/services/email/render-email.tsx` (`01`) | Two cases and subjects |
| `workers/workflows/assessments/send-invitation-email.ts` | **new**: retries 20, per-assessment concurrency, `onFailure` log, no `cancelOn`; registered in `workers/workflows/functions.ts` |
| `workers/activities/assessments/prepare-and-send-invitation-email.ts` | **new** |
| `workers/activities/assessments/to-inngest-error.ts` | Email errors (`01`'s policy); `02`'s `AssessmentRowNotCommittedError` stays retriable for the send activity |
| `workers/workflows/inngest-client.ts` | Event type entry |
| `src/app/org/[orgSlug]/actions.ts` | `inviteCandidateByEmail`, `resendWorkspaceAssessmentInvitation` |
| `src/app/dashboard/actions.ts` | `sendAssessmentVerificationLink` |
| `src/app/(auth)/actions.ts` | **new or extended**: public `requestNewAssessmentLink` |
| `src/app/org/[orgSlug]/briefs/[briefId]/components/invite-candidate-form.tsx`, `brief-editor-panel.tsx` | **new** / mount + pipeline options |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/components/resend-invitation-button.tsx`, `assessment-detail-panel.tsx` | **new** / mount on `actions.canResendInvitation` + send facts |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/verify-email-prompt.tsx`, `candidate-assessment-panel.tsx` | **new** / `verify_email` branch, `recordInvitationOpened` |
| `src/app/dashboard/(shell)/assessments/components/candidate-assessments-panel.tsx` | Verification alert |
| `src/app/(auth)/login/page.tsx`, `src/app/(auth)/components/request-new-link-button.tsx` | `assessment` param / **new** |
| `tests/unit/assessments/*`, `tests/unit/email/render-email.test.tsx` | As listed in State handling |

---

## Key decisions

**Better Auth creates the user outside the transaction; everything else is one transaction.** This is the README's option. Better Auth stays the only writer of `user`, so hooks run for guests. A failed transaction, including one rolled back by a failed send, leaves a harmless guest that the next invite reuses as `email_user`.

**Preflight before creating a guest.** Role, brief, pipeline and deadline checks run once without a lock so a doomed request creates no user. The deadlines are resolved once there; brief and pipeline are checked again in the transaction because the preflight can go stale.

**The first send is an event inside the issue transaction.** Both paths compose the invitation expiry job, `07`'s invitation reminder and the `Issued` event into one `inngest.send`, last before `COMMIT` (`02`, Sending inside the transaction). A failed send rolls the invitation back, so nothing commits without its first email scheduled, and there is no enqueue gap to sweep. `insertInvitedAssessment` returns its schedules instead of sending, so the lead path can still read summaries before the one send.

**A missing assessment is retriable for a while.** A `ts: now` event can run before the transaction that sent it commits. Inside `ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS` the run retries; after it, the issue rolled back and the run stops. A missing invitation row on an existing assessment is still `NoInvitation`, never retried.

**Capture, adopt and send in one step, with verification writes through Drizzle.** The token never reaches step state. The `verification` changes commit atomically with the invitation counters under the assessment lock, which Better Auth's adapter cannot do.

**Revocation lives in `transitionAssessment`.** It is the one gate every exit from `invited` passes, so no caller can leave a live link on a closed invitation (invariant 1).

**Visibility in the shared candidate helpers.** One filter covers accept, decline, submit, the workbench and future candidate reads, and hidden rows answer 404 like someone else's. Only `loadCandidateAssessment` bypasses it, to return the content-free `verify_email` variant while the invitation is open. `lockAssessmentById` never filters, so jobs and sends reach hidden rows.

**Concurrency 1 per assessment, deterministic ids per request, 20 retries.** Sends for one invitation run in order, and a resend requested during the first send is queued rather than dropped. The retries match `02`'s deadline jobs, and `--stuck` covers what outlives them.

**One resend budget in the service layer.** The company action, the public action and `07`'s access link share it, as the README requires, without two action files each building a limiter on the same key.

**Resends are direct sends.** They commit no state and close nothing, so they need neither an in-transaction send nor a close event, and the person asking can click again.

**`Invitation` is idempotent on `firstSentAt`, stamped after the provider accepts.** A retried step, a `--stuck` re-send or an `Issued` run behind a company Resend can never double a first send, and a first send whose provider call failed stays eligible for its own retry. Resends are unaffected.

**Capture split into a store and a caller.** The `AsyncLocalStorage` store has no auth imports, so `03`'s `sendMagicLink` can read it without an import cycle. Only the caller imports `auth`.

**A magic link never removes a password.** Verifying an `email_user` account through the invitation link sets `emailVerified` and leaves any `credential` account and other sessions untouched. The owner is already a user, and deleting passwords would hit every legitimate password user, since password sign-up never verifies email today. The residual risk — someone who registered the address with a password keeps access after the real owner verifies — is accepted and recorded with its root cause in the README under "Known risks".

**The guest's profile keeps `origin = self_registered`.** "Guest" is derived from `account` rows (README, Where state lives), so no origin value is added.

---

## Rejected alternatives

- **A Drizzle `user` insert inside the transaction.** README decision log: `user.create` hooks would not run.
- **Enqueueing the first send after commit, with a sweep for lost enqueues.** A crash between commit and enqueue owes an email that only a sweep can find; `02` rejects sweeps (Rejected alternatives).
- **`insertInvitedAssessment` sending the events itself.** The lead path reads summaries after the inserts, so the send would not be last, and `07`'s reminder would need a second send.
- **Treating a missing assessment as `NoInvitation`.** A run that starts before `COMMIT` would discard the first email for good.
- **`internalAdapter.deleteVerificationValue` / `updateVerificationValue` for link writes.** They write on `db` outside our transaction, and would import Better Auth into `transitionAssessment`'s module graph.
- **Separate capture and adopt steps.** The token or url would be step output (`inngest.md`).
- **Storing the url so a retry can resend the same email.** A durable sign-in credential in our database; the README rejects stored links.
- **`singleton: { mode: "skip" }` on the send function.** It silently drops a resend requested during an in-flight send.
- **`cancelOn` on the send function.** It is shared by first sends, resends and `07`'s reminders; a close event would drop a resend, and adopt already discards a moot run.
- **Visibility checks inside each of list/load/accept/decline.** Submit, pull requests and the workbench would each need the same check and would eventually miss it.
- **403 for hidden assessments.** It confirms an invitation exists to anyone holding an unverified account for the address.
- **Better Auth's `sendVerificationEmail` for the verify prompt.** It needs `emailVerification` configured and a second link type. `03`'s sign-in link already verifies on use.
- **Accepting an address on the recovery page.** README: the page is public, and the recipient is always the invitation's.
- **Sending the resend inline from the action.** It loses the one-step token rule and Inngest's retries.

---

## Verification

Manual deadline edits follow `02`'s Verification, Manual deadline tests: hand-editing `expires_at` orphans the pending jobs (they return `Stale`), so write whole-second values and then run `bun run ops:send-deadline-jobs --assessment=<id>`.

1. `bun run check` passes. `db:generate` emits `ALTER TYPE lead_source ADD VALUE 'invite'`, two `ADD VALUE`s on `assessment_invitation_resolution`, five columns, and `CREATE INDEX verification_identifier_idx`.
2. Unit tests in State handling pass.
3. Import checks:
   - `rg "auth-config" src/server/services/assessments src/server/auth-hooks.ts src/server/services/candidate-profile src/server/services/github src/server/services/auth/magic-link-capture.ts` finds nothing.
   - `rg "assessment-invitations|capture-magic-link" src/server/auth-config.ts src/server/auth-hooks.ts src/server/services/auth/send-magic-link.ts src/server/services/email` finds nothing.
4. Ask the user to start the stack. As a manager, open an active brief. Confirm the pipeline defaults to the pipeline of your newest lead, and to the newest open pipeline in a workspace with no leads of yours. Invite a new address with a name.
5. In the database: one `user` (`emailVerified = false`, name set, no `account` rows); a `candidate_profile` with that `displayName` and `isSearchable = false`; a lead with `source = invite`; an `invited` assessment; an invitation with `resolution = email_guest`, `sendCount = 1`, `firstSentAt` set (at or just after `lastSentAt`), and `currentLinkIdentifier` equal to a `verification.identifier` whose `expiresAt` equals `invitation.expiresAt`. The Inngest dev server shows `assessment/invitation.send` (`assessment-invitation-<id>`) and `assessment/invitation.expire` (or its first hop) from one send.
6. Open the send run. The step output shows only `eligibility` and `transportKind`, with no url or token. The console transport prints the email with the zone and UTC labels and the due text.
7. Click the link: signed in, landed on `/dashboard/assessments/<id>`, `verification` row gone, `firstOpenedAt` set. Reload: `firstOpenedAt` unchanged.
8. Invite the same address to the same brief from another pipeline: `AssessmentAlreadyOpenError`, no new lead remains, and no second send event appears.
9. Sign up a password account, then invite its email from a second brief. As that user the list shows the verification alert and not the assessment. Visiting its URL shows `verify_email` with no brief text, and accept/decline actions answer not-found. Click the verify link: the assessment appears.
10. Company **Resend invitation** twice. Two new emails arrive. Every link but the newest lands on `/login?callbackURL=…&assessment=<id>&error=…`, and the newest signs in. A fourth resend within the hour → rate-limit message.
11. On the error page, **Send a new link** sends a new email. Cancel the assessment, click again: same message, no email, no new `verification` row, `currentLinkIdentifier` null. Try a random uuid: same message.
12. Resend, then Accept immediately (after `05`'s GitHub gate, or with GitHub linked). Either the run logs `NotInvited` and leaves no new `verification` row, or the email arrives with a dead link. In both cases `currentLinkIdentifier` is null after Accept.
13. **Invitation expiry.** On an invited assessment, set `expires_at` a few minutes ahead (whole seconds) and run `ops:send-deadline-jobs --assessment=<id>`. With the company page and an unverified user's `verify_email` page open: at `expires_at` Resend disappears, a recovery request sends nothing, and the prompt refreshes to not-found. At `expires_at + 2 minutes` the invitation expiry job writes `expired`, `currentLinkIdentifier` is null and the `verification` row is gone.
14. Issue a brief from a lead's page: the invitation email goes out with `resolution = lead`, and the send and the invitation expiry job come from one send.
15. Grep the server logs from steps 4–14 for `magic-link/verify?token=`: present only in console-transport output on localhost.
16. On `/login`, request "Email me a sign-in link" for the guest: it is sent (no capture store is active), and it does not change `currentLinkIdentifier`.
17. **Inngest unreachable during Invite.** Ask the user to stop the Inngest dev server, then invite a new address. The action returns an error; no lead, assessment or invitation exists, and the guest `user` does. Restart Inngest and invite again: it succeeds with `resolution = email_user`, one email arrives, and clicking its link makes the assessment visible.
18. **A run before `COMMIT`.** In the dev build, pause the issue transaction after the send and before the callback returns (for example, a temporary sleep of 20 seconds). The send run fails with `AssessmentRowNotCommittedError`, retries, and sends once after the commit. With a temporary throw instead of the sleep, the run retries until `ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS` has passed, then returns `NoAssessment`, and the invitation expiry job later returns `Stale`.
19. **`AlreadySent`.** From the Inngest dashboard, send `assessment/invitation.send` with `kind: invitation` for an already-sent invitation. The run returns `AlreadySent`, sends no email, and leaves no new `verification` row. The same event with `kind: invitation_resent` sends.
20. **`--stuck` and `onFailure`.** With retries lowered locally and the provider made unreachable in the dev build so the send throws `EmailSendTransientError`, invite a new address: once retries are exhausted, one `[assessments-invitation-email]` line is logged and the company page shows "Not sent yet". Restore the configuration, wait 10 minutes, run `bun run ops:send-deadline-jobs --stuck`: the assessment is listed, an event `assessment-invitation-<id>-stuck-<ms>` is sent, one email arrives and `firstSentAt` is set. Run `--stuck` again: nothing is listed.

---

## Open questions

- **Reusing a closed lead.** If the pipeline already holds the candidate as `rejected`, `hired` or `withdrawn`, the invite reuses that lead unchanged, as the lead-page path does today. Proposed default: reuse without reopening.
- **Guests without a name on company surfaces.** `user.name = ""` makes `candidateName` blank in lists. Proposed default: `readAssessmentSummaries` and `loadBusinessAssessment` fall back to `invitation.recipientEmail` when the name is empty.
- **Resend budget.** Proposed default: 3 per assessment per hour, shared by company, candidate and `07`.
- **Per-IP limit on the public recovery action.** Proposed default: none. Responses are identical, ids are uuids, and the per-assessment budget caps email volume.
- **`sendCount` and `lastSentAt` count adopted attempts.** A run whose provider call finally fails still counts, so they can move without a delivery. `firstSentAt` is stamped only after the provider accepts. Proposed default: accept; `deliveredAt` (`08`) is the delivery truth.
- **Invite fails when Inngest is unreachable, and leaves a guest.** The send is inside the transaction (inherits `02`'s open question for Issue), and the guest is created before it. Proposed default: accept; the guest is reused on retry and never emailed otherwise.
- **A permanently rejected address stays on every `--stuck` run** until its invitation expires. Proposed default: accept; each re-send costs one run, and the company sees "Not sent yet".
- **Inviting a member of the inviting workspace, or oneself.** Proposed default: no special case.
