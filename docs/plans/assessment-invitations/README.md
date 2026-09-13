# Assessment Invitations

A company invites anyone to an assessment by email. The platform creates a guest account for that email, emails a magic link that signs the candidate in and lands them on the assessment, asks for GitHub just in time, enforces the invitation expiry and the due date, and shows the company where the candidate is.

> Candidate sourcing is external to the platform; completing the assessment happens on the platform.

Origin: [`docs/ideas/05-assessment-invitations.md`](../../ideas/05-assessment-invitations.md). This series extends `business-platform/06-assessment-lifecycle.md`. It does not replace that lifecycle: it adds an invitation in front of it, two expiry edges, time guards, and email. Every state rule below is written so a reader can check an implementation against it.

---

## The flow in one pass

1. A company member sends a brief to an email (or to an existing lead), sets **invitation expires by** and an optional **due date**.
2. The server finds or creates the user for that email (a **guest** when new), then writes profile, lead, assessment and invitation in one transaction.
3. After commit, an Inngest function prepares a magic link and emails the **invitation**.
4. The candidate clicks it: Better Auth verifies the email, signs them in, and redirects to `/dashboard/assessments/[id]`.
5. The page asks them to connect GitHub, waits for the import, then enables **Accept**.
6. Accept fixes the due date, cancels the invitation link, and provisions the repository. Provisioning moves the assessment to `in_progress`.
7. The candidate submits before the due date, or the expiry cron closes the assessment and freezes the repository.
8. Reminder and closure emails follow the invitation expiry and the due date. The company watches all of it on the assessment progress timeline.

---

## State model

### Where state lives

One lifecycle, one column. Everything else is either a fact with a timestamp or derived at read time.

| State | Held in | Kind |
|---|---|---|
| Assessment lifecycle | `assessment.status` + milestone timestamps | **Source of truth.** The only lifecycle state in the series. |
| Invitation | `assessment_invitation` (one row per assessment) | Facts only: recipient, expiry, time zone, send counters, link identifier, reminder and closure send timestamps. **No status column** — an invitation is open exactly when the assessment is `invited` and `now < expiresAt`. |
| Invitation link | `verification` row (Better Auth) + `assessment_invitation.currentLinkIdentifier` | Exists or not. Better Auth deletes it on use; we delete it on replace and on every exit from `invited`. |
| Account kind | `account` rows | Derived: guest (no rows), password (`credential`), GitHub (`github`). |
| GitHub readiness | `account` (github) + `github_account` | Derived `GithubReadiness`: `not_connected`, `importing`, `ready`. |
| Candidate page | all of the above + `now` | Derived `CandidateAssessmentView` from one pure resolver. |
| Duplicate-account transfer | `account_transfer` | Token row: pending until `usedAt` or `expiresAt`. |

Two columns never drift because there is only one: an invitation can't say "open" while the assessment says `accepted`.

### Assessment transitions

Rows marked **new** change `resolveAssessmentTransition` or add a trigger. Every guard runs inside the transaction that writes the transition, on a row locked with `FOR UPDATE`.

| From → to | Triggered by | Guard | Same transaction | After commit |
|---|---|---|---|---|
| — → `invited` | Company sends (brief or lead) | Manager role; brief active; pipeline open; no open assessment of this brief for this candidate profile (partial unique index); `expiresAt > now`; `dueAt` (if pinned) `≥ expiresAt` | Insert assessment + invitation (resolution, time zone, rounded times) | Invitation email (`04`) |
| `invited` → `accepted` | Candidate Accept | Visible to this user; `now < invitation.expiresAt`; `GithubReadiness = ready` | `acceptedAt`, `disclosureVersion`, `dueAt = pinned ?? roundUp(now + deadlineDays)`; **delete invitation link** | Provision event (exists) |
| `invited` → `declined` | Candidate Decline | Visible; `now < invitation.expiresAt` | `closedAt`; **delete invitation link** | — |
| `invited` → `cancelled` | Company Cancel, or duplicate-account transfer when the other account already has this brief open (`06`) | Manager role, or a valid transfer token | `closedAt`; **delete invitation link** | — |
| `invited` → `expired` **new** | Expiry cron | `now ≥ invitation.expiresAt` | `closedAt`; **delete invitation link** | "Invitation expired" email (`07`) |
| `accepted` → `in_progress` | Provisioning's last step (exists) | **new:** `now < dueAt` | `startedAt` | — |
| `accepted` → `cancelled` | Company Cancel | Manager role | `closedAt` | **new:** freeze event |
| `accepted` → `expired` **new** | Expiry cron | `now ≥ dueAt` | `closedAt` | Freeze event; "Deadline passed" email (`07`) |
| `in_progress` → `submitted` | Candidate Submit | **new:** `now < dueAt` | `submittedAt`, PR number | Freeze + reconcile (exists) |
| `in_progress` → `expired` | Expiry cron (edge exists, trigger **new**) | `now ≥ dueAt` | `closedAt` | Freeze event (downgrades the collaborator, terminates the sandbox, and for workbench assessments runs the final metrics rollup); "Deadline passed" email (`07`) |
| `in_progress` → `cancelled` | Company Cancel | Manager role | `closedAt` | Freeze event (exists) |
| `submitted` → `completed` / `cancelled` | Company (exists) | unchanged | unchanged | unchanged |

**One writer for expiry.** Only the expiry cron writes `expired`. An action that finds its time guard failing throws a typed error (`AssessmentInvitationExpiredError`, `AssessmentDeadlinePassedError`) and writes nothing; the resolver already shows the closed view, and the cron catches up within one tick.

**Link deletion lives in `transitionAssessment`.** Any transition whose `expectedFrom` is `invited` deletes the `verification` row named by `currentLinkIdentifier` and nulls it, in the same transaction. Callers can't forget it.

**`expired` carries its reason in timestamps.** `acceptedAt IS NULL` means the invitation expired; otherwise the deadline passed. No new enum.

### Time rules

- **Rounding.** Every stored deadline is rounded **up** to the next whole hour **in the invitation's time zone** (`assessment_invitation.timeZone`, the sender's IANA zone captured by the form). The rounded instant is the deadline: "Expires at 5:00 PM".
- **Passed** means `now ≥ t`. Every guard, the cron, and the resolver use the same comparison helper.
- **Invitation expiry** is required: default now + 7 days, at most 30 days, strictly in the future after rounding.
- **Pinned due date** is optional; if set, rounded, and `invitationExpiresAt ≤ dueAt`.
- **Unpinned due date** is fixed at Accept: `roundUp(acceptedAt + brief.deadlineDays)` in the invitation's zone.
- **Cron cadence** is 5 minutes (`ASSESSMENT_EXPIRY_CRON`). The rounding is the grace period; there is no other.
- **Legacy assessments** (no invitation row) have no invitation expiry. Deadline enforcement applies only when `dueAt ≥ ASSESSMENT_DEADLINE_ENFORCED_FROM`, the release date (decision log).

### The invitation link

A magic link signs into an **account**, not into an assessment. The assessment page, not the link, decides what the candidate may do.

**Lifecycle.** issued → used (Better Auth deletes the row) · replaced (a resend deletes it) · revoked (the assessment leaves `invited`) · expired (`verification.expiresAt = invitation.expiresAt`).

**Prepare-and-send** — one Inngest step, so no token ever lands in step output:

1. **Capture.** Call `auth.api.signInMagicLink` inside a link-capture context (owned by `04`). `sendMagicLink` sees the context and hands `{ url, token }` to it instead of sending. Login-page requests have no context and send normally.
2. **Adopt or discard.** Transaction: lock the assessment row; re-check eligibility (`resolveInvitationEmailEligibility`). Eligible → delete the previous link row, set `currentLinkIdentifier = hash(token)`, set the new row's `expiresAt` to the invitation's, bump `sendCount`/`lastSentAt`. Not eligible → delete the new row and stop.
3. **Send** through Resend.
4. **Stamp** `firstSentAt` where it is null, only after the provider accepts the send, so a first send that failed stays eligible for its retry and for the sweep.

Accept, decline, cancel and expire lock the same row, so a resend and a transition serialise: whichever commits second sees the other's result. A failed Resend call retries the whole step and issues a fresh link; an ambiguous failure can deliver two emails, of which only the newer link works, and the older one lands on the recovery path below.

**Recovery.** Invitation links carry `errorCallbackURL = /login?callbackURL=<assessment page>&assessment=<id>`; Better Auth appends `error=<code>` itself. The login page shows "That link has expired or was already used" and **Send a new link**: a public, rate-limited action that always answers "If this assessment is still open, we've emailed a new link" and, when eligible, emails the **invitation's** recipient — never an address typed on the page. A signed-in user who opens a dead link is sent to the `callbackURL` destination rather than `/dashboard`.

**Mail scanners.** Verification is a GET that consumes the token, so a scanner that pre-fetches the link can use it up. Accepted: the candidate lands on the recovery path and gets a new link in one click. For the same reason "link opened" is recorded when the assessment page first loads with a session, not when the link is verified.

### Signing back in

The session is a cookie that lasts 7 days and renews while used; clearing cookies, a new browser or a new device signs the candidate out. A magic link works once, so the original invitation link can never sign them in again.

| The candidate has | Ways back in |
|---|---|
| Only the invitation email | "Email me a sign-in link" on `/login`, or "Send a new link" on the recovery page |
| GitHub connected | "Continue with GitHub" — Better Auth finds the user by GitHub account id before email, so it lands in the guest account even when the GitHub email differs — or a sign-in link |
| A password set | Password, GitHub, or a sign-in link |

"Email me a sign-in link" is rate-limited per email in Redis. Better Auth's own limiter counts per IP, is off outside production, lives in process memory, and does not apply to server-side `auth.api` calls, so it is not relied on.

### Creating the guest

1. Normalise the email: trim and lowercase. Better Auth lowercases on every lookup; a mixed-case insert would be invisible to magic-link verification and would create a second user.
2. Find the user by verified alias (`06`) first, then by email. If neither exists, `internalAdapter.createUser({ email, name, emailVerified: false })`. On a unique-email conflict, re-read by email. Our `user.create.after` hook runs `ensureCandidateProfile`.
3. One transaction: `ensureCandidateProfile({ userId, database: tx })` (a no-op when the hook worked, a repair when it didn't), find or create the lead (`LeadSource.Invite`), insert the assessment and the invitation.
4. After commit, send the invitation (prepare-and-send).

Step 1–2 are safe to repeat and step 3 is atomic, so no failure leaves a send that a retry can't finish. The worst case is a guest with no assessment, which no email ever reached.

### Duplicate accounts

A guest (B) connecting a GitHub account already linked to another user (A) fails with `account_already_linked_to_different_user`. The candidate has proven B through the magic link and can prove A through GitHub, so the platform merges on request:

1. The error page offers **Sign in with GitHub to move this assessment**. A server action, still signed in as B, writes an `account_transfer` token (single use, ~15 minutes) into an httpOnly cookie, then starts GitHub sign-in with `callbackURL=/assessments/transfer`.
2. GitHub sign-in replaces the session with A's.
3. `/assessments/transfer` redeems the token in one transaction, guarded by: token pending (`usedAt IS NULL`, not expired); B is still a guest (no `account` rows and no workspace `member` rows); current user A ≠ B; A has a linked GitHub account; **A's own email is verified** — otherwise A is asked to verify it with a sign-in link first, because alias links issued for A's primary email would later mark it verified without proof (invariant 9). It moves B's leads and assessments to A's profile — merging into A's existing lead when A is already in that pipeline, notes included — repoints the invitation, and, where A already has an open copy of the same brief from the same workspace, cancels B's copy and then repoints it to A's profile and target lead rather than leaving it behind (B's copy is always still `invited`, because Accept needs GitHub and GitHub is what conflicted), and redirects to A's copy. It then records the invited email as a verified `candidate_email_alias` of A, marks the token used, and deletes B last.
4. Redirect to the assessment, signed in as A with GitHub ready.

Later invitations to the alias resolve to A (`email_alias`) — checked before `user.email`, so an alias match wins even if some other account has that address as its own, unverified email; a later sign-up with an alias address never receives invitations sent to it. The magic link is issued for **A's primary email**, because verification looks users up by that email, and delivered to the **invitation's recipient**, because the sender takes the address from the invitation. The company's timeline shows "Linked to an existing recruit-me account".

### Visibility

`assessment_invitation.resolution` records how the recipient became this user:

| Resolution | Meaning | Candidate can see the assessment when |
|---|---|---|
| `lead` | Sent from an existing lead's page; the company chose the profile | always |
| `email_user` | Typed email matched an existing user | `user.emailVerified` |
| `email_alias` | Typed email matched a verified alias (`06`) | always (verified by construction) |
| `email_guest` | Typed email created a guest | always (a guest can only sign in through the link, which verifies) |

The `email_user` rule stops anyone who once registered the candidate's address with a password from seeing the invitation without the inbox. A hidden assessment answers not-found everywhere (list, accept, decline, submit, workbench), with one exception: its own page, while `invited`, renders the content-free `verify_email` view (no workspace, brief or dates) with a button that emails a sign-in link to the account's own address.

### What the candidate sees

`resolveCandidateAssessmentView({ assessment, invitation, user, githubReadiness, now })` returns one `CandidateAssessmentView`. The page renders one component per value; nothing else branches on raw columns.

| View | When |
|---|---|
| `verify_email` | invited, resolution `email_user`, not verified |
| `invitation_closed` | invited, `now ≥ expiresAt` (cron not yet run) — or `expired` with `acceptedAt` null |
| `connect_github` | invited, open, readiness `not_connected` |
| `github_importing` | invited, open, readiness `importing` |
| `ready_to_accept` | invited, open, readiness `ready` |
| `provisioning` | accepted, `now < dueAt` |
| `in_progress` | in_progress, `now < dueAt` |
| `deadline_passed` | accepted/in_progress with `now ≥ dueAt`, or `expired` with `acceptedAt` set |
| `submitted`, `completed`, `declined`, `cancelled` | that status |

### What the company can do

| Assessment | Resend invitation | Resend access link | Cancel |
|---|---|---|---|
| `invited`, `now < expiresAt` | yes | — | yes |
| `invited`, `now ≥ expiresAt` | — | — | — (cron expires it) |
| `accepted` / `in_progress`, `now < dueAt` | — | yes | yes |
| `accepted` / `in_progress`, `now ≥ dueAt` | — | — | — |
| `submitted` | — | — | yes |
| terminal | — | — | — |

Buttons read the same resolver helpers the services use, so the UI can't offer an action the service will refuse. A legacy assessment (no invitation row) gets neither Resend invitation nor Resend access link.

### Emails

Every row is checked **again at send time** by `resolveInvitationEmailEligibility(request, snapshot, now)` (`04` introduces it for emails 1–2; `07` extends it to 3–7). Failing the check skips the email, deletes any link prepared for it, and does not retry.

| # | Email | When | Eligible only if | Link |
|---|---|---|---|---|
| 1 | Invitation | After the send commits; re-enqueued by the cron sweep if the first send never happened | `invited`, `now < expiresAt`, `firstSentAt IS NULL` | Invitation link |
| 2 | Invitation resent | Company resend, or candidate "Send a new link" | `invited`, `now < expiresAt` | New invitation link, same expiry |
| 3 | Invitation reminder | Cron at `expiresAt − 24h` | `invited`, `now < expiresAt`, `expiresAt − firstSentAt ≥ 48h`, not yet sent | New invitation link |
| 4 | Invitation expired | Cron sweep after expiries | `expired`, `acceptedAt IS NULL`, invitation row exists, closed within the last 24h, closure email not yet sent | none |
| 5 | Access link | Company resend, or candidate "Send a new link" | `accepted`/`in_progress` and `now < dueAt`, or `submitted` | Sign-in link (~15 min) to the assessment |
| 6 | Deadline reminder | Cron at `dueAt − 24h` | `accepted`/`in_progress`, `now < dueAt`, `dueAt − acceptedAt ≥ 48h`, not yet sent | Sign-in link to the assessment |
| 7 | Deadline passed | Cron sweep after expiries | `expired`, `acceptedAt` set, `dueAt ≥ ASSESSMENT_DEADLINE_ENFORCED_FROM`, invitation row exists, closed within the last 24h, closure email not yet sent | none |

- **Before Accept only `expiresAt` matters**; after Accept only `dueAt`. Accept revokes the invitation link, so 1–4 can't fire afterwards.
- **Expiry before reminders.** Each cron run writes expiries first, then sends owed reminders; an assessment that just expired fails the reminder check.
- **Reminders and closure emails are stamped only after sending.** The send function, in the same Inngest step as the Resend call, sets `invitationReminderSentAt` / `deadlineReminderSentAt` / `closureEmailSentAt` with a conditional update (`WHERE <col> IS NULL`) only after Resend accepts the send — never before. A crash between acceptance and the stamp can duplicate the email, the same at-least-once exposure as the invitation series.
- **Every email is recoverable from database state, not from "an event was queued".** All product emails go through Inngest; the exceptions are sign-in links requested interactively — the login page, `04`'s verify-email prompt, and `06`'s transfer verify step, all sent directly through `03`'s `requestSignInLink` because the person is waiting and can click again. Inngest retries steps, but it cannot make a database commit and an event enqueue atomic. So the cron re-derives what is owed: closure emails and reminders by their sent column being null (each within its window), and an initial invitation whose first send never happened by a sweep (`invited`, open, `firstSentAt IS NULL`, created more than `ASSESSMENT_INVITATION_SEND_SWEEP_DELAY` ago and within `ASSESSMENT_INVITATION_SEND_SWEEP_WINDOW`). Owed sends are enqueued with time-bucketed event ids (5-minute buckets), so a failed send is re-enqueued on a later tick. Nothing depends on "the transition committed in this run".
- **Rate limit.** Emails 2 and 5 share one per-assessment limit, whoever triggers them.
- **Recipient** is always `assessment_invitation.recipientEmail`. **Times** are shown in the invitation's zone with UTC beside them.

### Races and how they resolve

| Race | Resolution |
|---|---|
| Two companies invite one new email | Unique `user.email`: the loser's create fails, it re-reads the user and continues |
| Invite vs the candidate signing up | Same unique index |
| Resend vs Accept | Both lock the assessment row; the resend's adopt step sees `accepted` and discards its link, or Accept deletes the adopted link |
| Accept at 4:59:59 vs cron at 5:00 | Accept checks `now < expiresAt` under lock; the cron's `expectedFrom: invited` then fails and it moves on |
| Submit vs cron at the deadline | Submit re-checks `now < dueAt` inside its transition; the loser's `expectedFrom` fails |
| Cancel or expire while provisioning runs | Exit from `accepted` sends `assessment-freeze-<id>` (a no-op if no repository yet). Provisioning's last step, finding the assessment no longer `accepted` or past `dueAt`, sends a freeze with a **distinct** id (`…-provisioning-<eventId>`), because Inngest drops a repeated id for 24 hours. The freeze function queues per assessment (`concurrency` limit 1) instead of `singleton: skip`, so the second freeze runs after the first rather than being dropped (`02`) |
| Invite commits but the enqueue fails (process dies, Inngest unreachable) | The cron sweep finds `invited`, open, `firstSentAt IS NULL` and re-enqueues with a time-bucketed id; the `Invitation` kind is eligible only while `firstSentAt IS NULL`, so a sweep racing a slow first send cannot send twice |
| Expiry commits but the closure email is never enqueued | The closure email is owed by state (`expired`, column still null), so the next cron run finds it owed and sends it |
| Reminder enqueued, then Accept | The send-time re-check fails and it is skipped |
| Two tabs redeem one transfer token | Conditional update on `usedAt IS NULL` |
| Two sends of one brief to one candidate at once | Partial unique index on `(candidateProfileId, briefId)` for open statuses: the second insert fails and is translated to `AssessmentAlreadyOpenError` |

### Invariants

Each is a unit test on a pure helper or a service test once DB mocks exist.

1. `currentLinkIdentifier IS NOT NULL` ⇒ `status = invited`.
2. Every stored `expiresAt` and `dueAt` is on the hour in the invitation's time zone.
3. Pinned `dueAt` ⇒ `invitation.expiresAt ≤ dueAt`.
4. `status ∈ {accepted, in_progress}` ⇒ `dueAt IS NOT NULL`.
5. No action succeeds on an `invited` assessment with `now ≥ expiresAt`, or on an `accepted`/`in_progress` one with `now ≥ dueAt`.
6. Only the expiry cron writes `expired`.
7. An email is sent only if its eligibility holds when it is sent.
8. Each reminder or closure-email column is set at most once, and only after Resend accepted that email.
9. A candidate sees an `email_user` assessment only when their email is verified.
10. A guest user is deleted only after all its leads and assessments have moved, in the same transaction.
11. An exit from `accepted` for any reason other than `in_progress` results in a freeze event.
12. At most one open assessment exists per candidate profile per brief.

---

## Existing behaviour this series changes

Found while reading the lifecycle code; each lands in `02`, `03` or `04`.

| Today | Change |
|---|---|
| `accepted` → `cancelled` sends no freeze; provisioning can finish afterwards and leave a writable repository (`cancel-assessment.ts` freezes only from `in_progress`) | Freeze on every exit from `accepted`; provisioning's last step freezes when the status moved on |
| `dueAt` is display-only (`isAssessmentOverdue`); nothing writes `expired` | Expiry cron + time guards on accept, decline, submit, cancel, open workbench, mark in progress, retry provisioning |
| `openWorkbench` checks status only | Also `now < dueAt` |
| `createLead` requires `candidateProfile.isSearchable` | `LeadSource.Invite` skips it; the guest's profile stays unsearchable |
| `issueAssessment` allows duplicate open assessments for one lead and brief | A second open assessment of the same brief for the same candidate profile is refused, whichever pipeline it comes from |
| Login and signup always land on `/dashboard`; middleware drops the destination | `callbackURL` carried through middleware, `requireUser()`, both forms, and the GitHub button callers |

---

## Verified behaviour this design relies on

Read from the installed packages (better-auth **1.4.22**; `package.json` pins `~1.4.18`). Re-check these if Better Auth is upgraded.

| Behaviour | Where |
|---|---|
| `magicLink({ expiresIn })` is seconds, default `300`, no upper bound | `better-auth/dist/plugins/magic-link/index.mjs:63`, `index.d.mts:8` |
| Tokens are single use: deleted on the first verify, expired or not | `magic-link/index.mjs:121-125` |
| Issuing a link does not revoke earlier ones; there is no cap on how many exist | `magic-link/index.mjs:53-78` |
| `storeToken` accepts a custom hasher | `magic-link/index.mjs:30-34` |
| Verify creates a user unless `disableSignUp`, sets `emailVerified`, creates a session, redirects to `callbackURL` / `newUserCallbackURL` / `errorCallbackURL?error=` | `magic-link/index.mjs:110-151` |
| `sendMagicLink` receives only `{ email, url, token }` | `magic-link/index.mjs:73-77` |
| Plugin rate limit 5 per 60s per IP and path; limiter on only in production, memory storage by default, HTTP requests only | `magic-link/index.mjs:154-160`, `context/create-context.mjs:145-148`, `api/index.mjs:164` |
| `internalAdapter.createUser` lowercases the email and runs every `user.create` hook | `db/internal-adapter.mjs:52-58`, `db/with-hooks.mjs:6-30` |
| `bearer` and `organization` register no database hooks | `context/helpers.mjs:13-35` |
| Social sign-in finds the user by provider account id before email | `db/internal-adapter.mjs:367-398` |
| Linking a provider account owned by another user fails with `account_already_linked_to_different_user` | `api/routes/callback.mjs:109` |
| `setPassword` has no HTTP path (server only), needs a session, creates the `credential` account | `api/routes/update-user.mjs:189-215` |
| Sessions last 7 days and renew daily | `context/create-context.mjs:121-122` |

From the repo:

| Behaviour | Where |
|---|---|
| `transitionAssessment` is a conditional `UPDATE … WHERE status = expectedFrom`; callers lock | `src/server/services/assessments/transition-assessment.ts:92-111` |
| `lockAssessmentForCandidate` / `…ForOrganization` use `FOR UPDATE` | `src/server/services/assessments/helpers.ts` |
| `accepted → in_progress` is written by provisioning's last step, not by repository activity | `workers/activities/assessments/mark-assessment-in-progress.ts:21-33` |
| `dueAt` is the pinned date or `now + brief.deadlineDays` at Accept | `src/server/services/assessments/accept-assessment.ts:74-76` |
| Accept requires a `github_account` row, which ingestion writes asynchronously after linking | `accept-assessment.ts:60-65`, `src/server/services/github/request-account-ingestion.ts` |
| Freeze tolerates a missing repository, collaborator and sandbox; it terminates the sandbox and, for workbench assessments, runs the final metrics rollup | `workers/workflows/assessments/freeze-repository.ts` |
| `terminateEndedSandboxes` kills sandboxes of `ASSESSMENT_TERMINAL_STATUSES`, which includes `expired` | `src/server/services/workbench/terminate-ended-sandboxes.ts` |
| Cron template: `WORKBENCH_PAUSE_IDLE_CRON = "*/5 * * * *"` | `src/lib/constants/workbench.ts:32` |
| No email provider, templates or email env vars exist | — |

---

## Decision log

| Decision | Chosen | Rejected | Why |
|---|---|---|---|
| Entry path | One flow for every candidate, however sourced | Separate paths for platform and off-platform candidates | Sourcing is external; completion is on the platform |
| Account at invite | Guest `user` created at send | Placeholder profile claimed later | No claim step; the lead and assessment attach to a real profile immediately |
| Who writes `user` | Better Auth `internalAdapter.createUser`, then one Drizzle transaction for profile, lead, assessment, invitation | Drizzle insert inside the transaction | Better Auth stays the only writer of `user`, so future `user.create` hooks run for guests; a failed second step leaves a harmless, reusable guest |
| Link | Better Auth magic-link plugin | Our own long-lived token that mints sessions | Session minting, cookie signing and user creation stay in Better Auth |
| Link scope | Signs into the account; the assessment page enforces state | Link bound to assessment access | One place enforces state |
| Link storage | Custom hasher we own, `currentLinkIdentifier` on the invitation | Default plain storage | We can find and delete a specific link |
| Sign-up through links | `disableSignUp: true` | Open | Links only reach accounts we created or that already exist |
| Login-page link lifetime | ~15 minutes | Days | A long-lived sign-in credential in an inbox |
| Invitation link lifetime | `invitation.expiresAt`, set per row | Global `expiresIn` | Each invitation carries its own expiry |
| Email provider | Resend | Postmark, SES, SendGrid | Chosen |
| Company can see the link | Never | Copy-link fallback | Whoever opens it is signed in as the candidate |
| GitHub | Required after sign-in, before Accept | At sign-up | Any sign-in method works; GitHub is asked for when needed |
| Accept | Kept after GitHub | Auto-accept on GitHub connect | Records disclosure consent; starts the deadline |
| Invite form | One step from the brief: email, name, pipeline, expiry, optional due date | Add lead, then issue | Chosen as the better flow |
| Deadlines | Rounded up to the hour in the sender's time zone, enforced | Display-only | "Expires at 5:00 PM"; rounding is the grace period |
| Unaccepted invitations | Expire at `invitationExpiresAt` | Stay open | A closed state the company can see |
| Duplicate account | Transfer on proof of both identities + email alias | Error and re-invite | Common case; keeps one account per person |
| Password | Optional, `auth.api.setPassword` from a server action | Required | Never blocks the assessment |
| Reminders | In scope | Later | Chosen |
| Reminder timing | 24h before `expiresAt` (invited) and before `dueAt` (accepted/in progress); skipped when the window is under 48h; each column stamped once, only after Resend accepts the send | Several reminders | One useful nudge; no reminder straight after accepting a short assessment |
| Email eligibility | Re-checked at send time against state and both deadlines | Checked when queued | A state change between queue and send must win |
| Closure emails | "Invitation expired" and "Deadline passed" to the candidate | Silent | The candidate learns why access ended |
| Company emails | None; the progress timeline shows everything | Notifications | Out of scope |
| Email delivery | At least once; a duplicate carries a dead older link that the recovery path handles | Exactly once | Links are regenerated on retry and never stored |
| Email normalisation | Trim and lowercase before any lookup or write | As typed | Better Auth lowercases on lookup |
| Existing lead path | Kept; resolution `lead` | Removed | The brief form is for email; the lead page already exists |
| Pipeline on the invite form | Required; defaults to the most recently used open pipeline | Per-workspace default pipeline | Every assessment needs a lead and every lead a pipeline |
| Invitation expiry field | Required; default 7 days; 1–30 days | Optional | Unaccepted invitations must close |
| Resend and expiry | A resend keeps the invitation's expiry | Extends it | Extension is deferred |
| Resend rules | Candidate and company can get a new link until the assessment is closed; invitation link while invited, access link after Accept | Company only | "Not kicked out yet" is the test |
| Recovery recipient | Always the invitation's email | Address typed on the page | The page is public |
| Rate limits | Our Redis limiter: per email on `/login`, per assessment for resends | Better Auth's limiter | Better Auth's is per IP, production only, in memory, and skipped by server calls |
| Returning candidates | Sign-in link always; GitHub once connected; password if set | Magic link only | Losing the session must never strand a guest |
| "Link opened" stage | First assessment page load with a session | Verify request | Mail scanners trigger verify |
| Times in emails | Invitation's time zone with UTC beside | Candidate's zone | Unknown when the email is written |
| Alias delivery | Link issued for the account's primary email, delivered to the invited address | Link for the alias | Verification looks users up by primary email |
| Plan location | Own series, `docs/plans/assessment-invitations/` | Inside `business-platform/` | Chosen |
| Duplicate sends | At most one **open** (`invited`, `accepted`, `in_progress`, `submitted`) assessment per candidate profile per brief, enforced by a partial unique index; sending again after it closes is allowed | No rule; per lead per brief | Blocks accidental double sends across a workspace's pipelines while allowing retakes. Briefs are workspace-scoped, so companies never restrict each other |
| Deadlines on live assessments | Enforce only when `dueAt ≥ ASSESSMENT_DEADLINE_ENFORCED_FROM` (the release date) | Enforce everything on release | Releasing must not expire and freeze assessments that were already overdue under display-only deadlines |
| Email transport | Inngest for every product email; sign-in links requested interactively (login page, `04`'s verify-email prompt, `06`'s transfer verify step, all via `03`'s `requestSignInLink`) are sent directly | Direct sends | Retries and ordering per assessment; interactive sign-in links are for someone waiting on the page |
| Recovering lost sends | Cron re-derives owed emails from database state: the sent column being null for reminders and closure emails, a sweep for never-sent invitations | Trusting that an enqueued event survives | A commit and an enqueue can't be atomic |
| Freeze after a provisioning race | Distinct event id and a per-assessment queue on the freeze function | Same id; `singleton: skip` | Inngest drops repeated ids for 24h; skip drops the one freeze that finds the repository |
| Duplicate-account transfer | Requires the existing account's email to be verified | No check | Alias links would otherwise verify an unproven address |
| Progress view split | Company timeline in `08`; the candidate's checklist is their page view (`05`) | Two derivations | One source of truth per audience |
| Passwords on magic-link verification | Kept: verifying an unverified password account through a magic link sets `emailVerified` and deletes nothing | Delete the password and revoke other sessions | Password sign-up never verifies email today, so deletion would hit every legitimate password user; the squatting risk is accepted and its root cause flagged (Known risks) |
| Guests and search | Invited guests stay out of search (`isSearchable` false) until they opt in; `LeadSource.Invite` skips `createLead`'s searchable gate | Guests searchable | An invitation is not consent to be found by other companies |
| Candidate name | Optional on the invite form; written to `user.name` and `candidateProfile.displayName` for new guests only | Required, or never collected | Useful on the timeline without blocking a send; never overwrites an existing account's name |
| Deadline extension, review of expired work, per-brief summary | Deferred | — | Chosen |

---

## Schema overview

The user runs `bun run db:generate` after each PR that changes the schema (merge `origin/main` first).

| PR | Tables | Enums |
|---|---|---|
| 02 | Partial unique index `assessment_open_brief_candidate_idx` on `assessment (candidateProfileId, briefId)` where status is open (precedent: `assessment_sandbox_live_idx`); `assessment_invitation` (`assessmentId` unique, `organizationId`, `recipientEmail`, `resolution`, `timeZone`, `expiresAt`, timestamps) | `assessment_invitation_resolution` (`lead`) + TS mirror |
| 04 | `assessment_invitation` gains `currentLinkIdentifier`, `sendCount`, `firstSentAt`, `lastSentAt`, `firstOpenedAt`; `verification` gains an index on `identifier` | `assessment_invitation_resolution` gains `email_user`, `email_guest`; `lead_source` gains `invite` |
| 06 | `candidate_email_alias` (`email` unique, `userId`, `verifiedAt`, `sourceAssessmentId`), `account_transfer` (`tokenHash`, `fromUserId`, `expiresAt`, `usedAt`); `assessment_invitation` gains `accountTransferredAt` | `assessment_invitation_resolution` gains `email_alias` |
| 07 | `assessment_invitation` gains `invitationReminderSentAt`, `deadlineReminderSentAt`, `closureEmailSentAt` | — |
| 08 | `assessment_invitation` gains `deliveredAt` | `webhook_provider` gains `resend` |

Each column lands in the PR that first writes it, so no PR ships an unused column.

`resolveAssessmentTransition` gains `invited → expired` and `accepted → expired` in `02` (TS only; `assessment_status` already has `expired`).

---

## Packages and environment

| Item | PR | Status |
|---|---|---|
| `resend` | 01 | Approved |
| `@react-email/components` for templates in `src/server/email/templates/` (inline styles; exempt from the semantic-token and shadcn rules, which email clients can't render) | 01 | Approved |
| Time-zone rounding: `@date-fns/tz` + `date-fns` | 02 | Approved |
| `RESEND_API_KEY`, `EMAIL_FROM` | 01 | New env (`src/env.ts`, `.env.example`) |
| `RESEND_WEBHOOK_SECRET` | 08 | New env |

---

## PR index

| # | Doc | Scope | Depends on |
|---|---|---|---|
| 01 | `01-email-foundation.md` | Resend client in `src/server/email/`, `EMAIL_FROM`, console transport when no key, base template, one send service. No product emails. | — |
| 02 | `02-invitation-record-and-deadlines.md` | `assessment_invitation`; expiry and time-zone capture on the existing issue form; rounding helper; `invited/accepted → expired` edges; time guards on accept, decline, submit, cancel, open workbench, mark in progress, retry provisioning; expiry cron (no emails); freeze on exit from `accepted` and the provisioning race fix; one open assessment per candidate per brief; `resolveCandidateAssessmentView` | — |
| 03 | `03-magic-link-sign-in.md` | Plugin (`disableSignUp`, custom hasher, ~15 min, public `POST /sign-in/magic-link` closed via `disabledPaths`); `callbackURL` through middleware, `requireUser()`, forms and GitHub callers with a safe-path helper; "Email me a sign-in link" on login through a sign-in-link service with a per-email Redis limit; `/login?error` messages; email normalisation and token hash helpers | 01 |
| 04 | `04-invite-by-email.md` | Guest creation; invite form on the brief (email, name, pipeline, expiry, due date); `LeadSource.Invite`; resolution + visibility (`verify_email`); link-capture context; prepare-and-send; link deletion in `transitionAssessment`; `resolveInvitationEmailEligibility` (emails 1–2); initial-send sweep step in the expiry cron; company "Resend invitation"; candidate "Send a new link" for invited; `firstOpenedAt` | 02, 03 |
| 05 | `05-github-gate-and-password.md` | `GithubReadiness`; acceptance checklist (connect → importing → accept) with refresh; optional set-password prompt | 04 |
| 06 | `06-duplicate-account-transfer.md` | Conflict page; cookie-bound transfer token; GitHub sign-in round trip; move leads and assessments (lead merge); alias table and alias lookup at invite; delete the guest | 04, 05 |
| 07 | `07-reminders-and-closure-emails.md` | Emails 3–7; reminder and closure-email sends in the cron sweep; "Resend access link" for company and candidate; extends `resolveInvitationEmailEligibility` | 04 |
| 08 | `08-assessment-progress.md` | Company timeline from one stage builder; Resend tags on invitation-series sends; Resend delivery webhook (Hono) → `deliveredAt` | 04 |

Resend tags: whichever of `07` and `08` merges second tags the other's send paths.

`01` and `02` can run in parallel. After `04`, `05`, `07` and `08` can run in parallel; `06` follows `05`.

---

## Progress stages

Derived by one stage builder from the tables above; nothing new is stored for them except `firstOpenedAt` and `deliveredAt`.

Invitation sent → email delivered → link opened → GitHub connected → accepted → repository ready (`in_progress`) → first commit → pull request opened → submitted → completed. Closed branches: declined, cancelled, invitation expired, deadline passed.

"First commit" shows that a commit exists, never when: disclosure V1 keeps individual commit times private.

The candidate does not get a second derivation. Their page is `resolveCandidateAssessmentView` (`02`, `04`, `05`), whose pre-accept views are the checklist: connect GitHub → accept → submit, with the due time.

---

## Glossary

| Term | Meaning |
|---|---|
| Guest | A `user` with no `account` rows, created by an invitation |
| Invitation | The `assessment_invitation` row plus the assessment while `invited` |
| Invitation link | A magic link issued for an invitation; expires with it; one current link per invitation |
| Access link | A short-lived magic link to an assessment after Accept |
| Resolution | How an invitation's email became a user: `lead`, `email_user`, `email_alias`, `email_guest` |
| Readiness | `GithubReadiness`: `not_connected`, `importing`, `ready` |
| Link capture | Running `signInMagicLink` so `sendMagicLink` returns the link instead of sending it |
| Prepare-and-send | Capture → adopt-or-discard under lock → send |
| Expiry cron | The 5-minute Inngest function that writes `expired`, re-enqueues invitations whose first send never happened (the send sweep), and enqueues owed reminder and closure-email sends |
| Assessment progress | The company timeline and candidate checklist. Not the CRM "pipeline" and not the workbench "reasoning graph" |

---

## Known risks

**Unverified password sign-ups (root cause, not fixed in this series).** Email/password sign-up has no email verification (`src/server/auth-config.ts` sets no `emailVerification`), so every password account stays `emailVerified = false` until a magic link verifies it. GitHub sign-ups take GitHub's own verified flag. Consequence: anyone can register someone else's address with a password. If a company later invites that address (`email_user`), the real owner's magic-link click verifies the squatter's account and the squatter's password still works, so they can see the assessment.

- **Accepted for this series.** The password is kept on verification (Decision log); the attack needs the squatter to register the exact address before an invitation to it exists.
- **Fix when prioritised:** send a verification email on password sign-up and require verification before password sign-in (Better Auth `emailVerification` with `sendVerificationEmail` over Resend from `01`), so new password accounts prove their inbox at creation. Existing unverified password accounts would verify on their next sign-in.

Checking the alias first closes this path for invitations specifically — a later sign-up with an alias address never receives invitations sent to it — but sign-up itself is not blocked from using an alias address, which stays an open question (`06`).

---

## Deferred

- Extending a due date or invitation expiry
- Reviewing work on an expired assessment
- Per-brief summary of candidates by stage
- Company-facing emails
- Candidate import and claiming imported profiles (separate feature)

---

## Open questions

None at series level. Per-PR docs carry their own.
