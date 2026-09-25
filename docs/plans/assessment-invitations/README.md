# Assessment Invitations

A company invites anyone to an assessment by email. The platform creates a guest account for that email, emails a magic link that signs the candidate in and lands them on the assessment, asks for GitHub just in time, enforces the invitation expiry and the due date, and shows the company where the candidate is.

> Candidate sourcing is external to the platform; completing the assessment happens on the platform.

Origin: [`docs/ideas/05-assessment-invitations.md`](../../ideas/05-assessment-invitations.md). This series extends `business-platform/06-assessment-lifecycle.md`. It does not replace that lifecycle: it adds an invitation in front of it, two expiry edges, time guards, and email. Every state rule below is written so a reader can check an implementation against it.

---

## The flow in one pass

1. A company member sends a brief to an email (or to an existing lead), sets **invitation expires by** and an optional **due date**.
2. The server finds or creates the user for that email (a **guest** when new), then writes profile, lead, assessment and invitation in one transaction.
3. The same transaction schedules the invitation email, as an Inngest event sent last before commit, and an Inngest function then prepares a magic link and emails the **invitation**.
4. The candidate clicks it: Better Auth verifies the email, signs them in, and redirects to `/dashboard/assessments/[id]`.
5. The page asks them to connect GitHub, waits for the import, then enables **Accept**.
6. Accept fixes the due date, cancels the invitation link, and provisions the repository. Provisioning moves the assessment to `in_progress`.
7. The candidate submits before the due date. At the due date a deadline job freezes the repository; after a short grace period another closes the assessment as `expired`.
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
| Timed work (expiries, the deadline freeze, owed emails) | Inngest events stored by Inngest Cloud: deadline and reminder jobs (future `ts`) carry `{ assessmentId, deadlineAt }`; email send events carry `{ assessmentId, kind }` | Not state. Sent inside the transaction that commits the deadline; the handler acts only if the locked row still matches `deadlineAt`, so a moot job is a no-op. Closing actions send a best-effort cancel event after commit to save runs. |
| Submit claim | `assessment.submitRequestedAt` | A fact: the instant a submit request arrived before `dueAt`. Never cleared. |

Two columns never drift because there is only one: an invitation can't say "open" while the assessment says `accepted`.

### Assessment transitions

Rows marked **new** change `resolveAssessmentTransition` or add a trigger. Every guard runs inside the transaction that writes the transition, on a row locked with `FOR UPDATE`. Candidate decisions (Accept, Decline, Submit) are judged at `requestedAt`, the server time the action received the request; every other guard uses the clock when it runs.

| From → to | Triggered by | Guard | Same transaction | After commit |
|---|---|---|---|---|
| — → `invited` | Company sends (brief or lead) | Manager role; brief active; pipeline open; no open assessment of this brief for this candidate profile (partial unique index); `expiresAt > now`; `dueAt` (if pinned) `≥ expiresAt` | Insert assessment + invitation (resolution, time zone, rounded times); **new:** one event send, last: the invitation expiry job (`02`), the invitation email (`04`) and the invitation reminder (`07`) | — |
| `invited` → `accepted` | Candidate Accept | Visible to this user; `requestedAt < invitation.expiresAt`; `GithubReadiness = ready` | `acceptedAt = requestedAt`, `disclosureVersion`, `dueAt = pinned ?? roundUp(requestedAt + deadlineDays)`; **delete invitation link**; **new:** send deadline freeze and deadline expiry jobs (last) | **new:** `invitation.closed`; provision event (exists) |
| `invited` → `declined` | Candidate Decline | Visible; `requestedAt < invitation.expiresAt` | `closedAt`; **delete invitation link** | **new:** `invitation.closed` |
| `invited` → `cancelled` | Company Cancel, or duplicate-account transfer when the other account already has this brief open (`06`) | Manager role, or a valid transfer token | `closedAt`; **delete invitation link** | **new:** `invitation.closed` (the transfer's in `06`) |
| `invited` → `expired` **new** | Invitation expiry job at `expiresAt + grace` | Row still `invited` with `expiresAt = deadlineAt`; `now ≥ expiresAt + grace` (database clock) | `closedAt`; **delete invitation link** | "Invitation expired" email via `step.sendEvent` in the job's run (`07`) |
| `accepted` → `in_progress` | Provisioning's last step (exists) | **new:** `now < dueAt` | `startedAt` | — |
| `accepted` → `cancelled` | Company Cancel | Manager role | `closedAt` | **new:** freeze event; `deadline.closed` |
| `accepted` / `in_progress`, status unchanged **new** | Deadline freeze job at `dueAt` | Row still `accepted`/`in_progress` with `dueAt = deadlineAt`; `now ≥ dueAt` (database clock) | — | Freeze event from the job's run: pushes stop at the deadline |
| `accepted` → `expired` **new** | Deadline expiry job at `dueAt + grace` | Row still `accepted` with `dueAt = deadlineAt`; `now ≥ dueAt + grace` | `closedAt` | Freeze event and "Deadline passed" email (`07`) from the job's run |
| `in_progress` → `submitted` | Candidate Submit | **new:** a submit claim (`submitRequestedAt`) committed before GitHub is called: `requestedAt < dueAt`, or a retry with `requestedAt < submitRequestedAt + ASSESSMENT_SUBMIT_CLAIM_TTL_MS`; the pull request was created before an enforced `dueAt` | `submittedAt = submitRequestedAt`, PR number | **new:** `deadline.closed`; freeze + reconcile + workbench prompt score (exists) |
| `in_progress` → `expired` | Deadline expiry job (edge exists, trigger **new**) | Row still `in_progress` with `dueAt = deadlineAt`; `now ≥ dueAt + grace`; no live submit claim (else the run sleeps until `submitRequestedAt + TTL + grace` and re-decides) | `closedAt` | Freeze event from the job's run (downgrades the collaborator, terminates the sandbox, and for workbench assessments runs the final metrics rollup), dropped as a duplicate id when the deadline freeze already sent it; "Deadline passed" email (`07`) |
| `in_progress` → `cancelled` | Company Cancel | Manager role | `closedAt` | Freeze event (exists); **new:** `deadline.closed` |
| `submitted` → `completed` / `cancelled` | Company (exists) | unchanged | unchanged | unchanged |

**One writer for expiry.** Only the expiry jobs (invitation expiry, deadline expiry) write `expired`. An action that finds its time guard failing throws a typed error (`AssessmentInvitationExpiredError`, `AssessmentDeadlinePassedError`) and writes nothing. The guards and views already compare the stored deadline with the clock, so they flip at the exact instant; the `expired` write follows after the grace period, and nothing user-facing depends on it.

**Link deletion lives in `transitionAssessment`.** Any transition whose `expectedFrom` is `invited` deletes the `verification` row named by `currentLinkIdentifier` and nulls it, in the same transaction. Callers can't forget it.

**Close events cancel pending jobs, best effort.** After commit, Accept, Decline and Cancel from `invited` send `assessment/invitation.closed`; Submit and Cancel from `accepted`/`in_progress` send `assessment/deadline.closed`. The job functions `cancelOn` them to save runs. A lost cancel is harmless: the job wakes, finds its row no longer matches, and does nothing. Scheduling is atomic because a lost job is a bug; cancelling is not, because a lost cancel only costs a `Stale` wake.

**Deadline jobs and owed emails are sent inside the transaction, in one send.** Pure builders return event payloads, and the service composes them into one `inngest.send` after all its writes and reads, before `COMMIT`. Issue composes the invitation expiry job, the invitation email and the invitation reminder; Accept composes the deadline freeze and deadline expiry jobs (when enforced) and the deadline reminder. An event sent this way can run before `COMMIT`, so its handler treats "assessment not found" as retriable for `ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS` (10 minutes) after the event's `ts`, and only then as `Stale`. A failed send rolls the action back; a send whose commit fails leaves a job that finds no matching row. Sending before the lock could carry a `dueAt` that differs from the committed one, and sending after commit loses the job to a crash (`02`).

**`expired` carries its reason in timestamps.** `acceptedAt IS NULL` means the invitation expired; otherwise the deadline passed. No new enum.

### Time rules

- **Rounding.** Every stored deadline is rounded **up** to the next whole hour **in the invitation's time zone** (`assessment_invitation.timeZone`, the sender's IANA zone captured by the form). The rounded instant is the deadline: "Expires at 5:00 PM".
- **Passed** means `now ≥ t`. Every guard, every deadline job, and the resolver use the same comparison helper.
- **Invitation expiry** is required: default now + 7 days, at most 30 days, strictly in the future after rounding.
- **Pinned due date** is optional; if set, rounded, and `invitationExpiresAt ≤ dueAt`.
- **Unpinned due date** is fixed at Accept: `roundUp(acceptedAt + brief.deadlineDays)` in the invitation's zone, with `acceptedAt = requestedAt`.
- **Judged at receipt.** Accept, Decline and Submit compare the deadline with `requestedAt`, captured by the server action before auth. Latency before the server receives a request is not covered.
- **Grace** (`ASSESSMENT_DEADLINE_GRACE_MS`, 2 minutes) separates a deadline from the `expired` write. It exceeds `maxDuration` (60 seconds) on the candidate assessment page, so a request received before the deadline commits before the expiry reads the row, or never commits.
- **Submit claim.** A pre-deadline submit request commits `submitRequestedAt` before calling GitHub. A retry within `ASSESSMENT_SUBMIT_CLAIM_TTL_MS` (15 minutes) of it finishes the submission, and the deadline expiry waits until `submitRequestedAt + TTL + grace`.
- **Pushes stop at `dueAt`.** The freeze runs at the deadline itself; the grace and the claim only extend the window to submit existing work.
- **Deadline jobs run at their target.** Inngest calls the handler at the event's `ts`, so nothing polls or sweeps. The free plan caps an event's delay at 7 days (`INNGEST_MAX_EVENT_DELAY_MS`), and deadlines reach 30 days, so a job **hops**: it wakes at `resolveNextWakeAt`, on a grid of steps just under 7 days counted back from the target, re-verifies under the lock, and sends its next hop until the target. Every sender picks from the same grid, so duplicate sends dedupe.
- **The re-send tool.** `bun run ops:send-deadline-jobs` with `--backfill` (the one-off for assessments accepted before `02`, widened by `07` to open `invited` rows with an invitation so their reminders are scheduled), `--stuck` (rows whose jobs should already have closed them, plus `04`'s unsent first invitations: `invited`, clock `OnTime`, `firstSentAt IS NULL`, created more than `ASSESSMENT_INVITATION_UNSENT_STUCK_AFTER_MS` (10 minutes) ago, re-sent with the per-run id `assessment-invitation-<id>-stuck-<ms>`) or `--assessment=<id>`. `02` defines the deadline-job selections, and `04` and `07` extend them. It re-sends `02`'s deadline jobs and `07`'s reminder jobs; handlers re-verify and the sent-at columns dedupe, so re-sending is always safe.
- **Manual tests that move a deadline** write a whole-second `expires_at` / `due_at` and then run `--assessment=<id>`. A hand edit alone orphans the pending jobs, which return `Stale` (`02`, Verification, "Manual deadline tests").
- **Enforcement never waits for a job.** Guards and views compare the stored deadline with the clock and flip at the exact instant. Only push revocation (at `dueAt`), the `expired` write (after grace) and later emails wait for a job.
- **Legacy assessments** (no invitation row) have no invitation expiry. Deadline enforcement applies only when `dueAt ≥ ASSESSMENT_DEADLINE_ENFORCED_FROM`, the release date (decision log).

### The invitation link

A magic link signs into an **account**, not into an assessment. The assessment page, not the link, decides what the candidate may do.

**Lifecycle.** issued → used (Better Auth deletes the row) · replaced (a resend deletes it) · revoked (the assessment leaves `invited`) · expired (`verification.expiresAt = invitation.expiresAt`).

**Prepare-and-send** — one Inngest step, so no token ever lands in step output:

1. **Capture.** Call `auth.api.signInMagicLink` inside a link-capture context (owned by `04`). `sendMagicLink` sees the context and hands `{ url, token }` to it instead of sending. Login-page requests have no context and send normally.
2. **Adopt or discard.** Transaction: lock the assessment row; re-check eligibility (`resolveInvitationEmailEligibility`). Eligible → delete the previous link row, set `currentLinkIdentifier = hash(token)`, set the new row's `expiresAt` to the invitation's, bump `sendCount`/`lastSentAt`. Not eligible → delete the new row and stop.
3. **Send** through Resend.
4. **Stamp** `firstSentAt` where it is null, only after the provider accepts the send, so a first send that failed stays eligible for its retry.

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
3. One transaction: `ensureCandidateProfile({ userId, database: tx })` (a no-op when the hook worked, a repair when it didn't), find or create the lead (`LeadSource.Invite`), insert the assessment and the invitation, and, last, one event send composed of the invitation email, the invitation expiry job and the invitation reminder. Prepare-and-send runs from that event.

Steps 1–2 are safe to repeat and step 3 is atomic: the invitation commits with its first email and its jobs scheduled, or not at all (invariant 16). The worst case is a guest with no assessment, which no email ever reached. The email event can run before the commit is visible; its handler retries "not found" within the uncommitted-row window (invariant 17).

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

`resolveCandidateAssessmentView(input: CandidateAssessmentViewInput)` returns one `CandidateAssessmentView`. The input is `02`'s clock input (`assessment`, `invitation`, `now`), widened by `04` with `user: CandidateViewUser` (`{ emailVerified }`) and `resolution` and by `05` with `githubReadiness` and `isStalled`. The page renders one component per value; nothing else branches on raw columns. The server also passes the next instant at which the view can change by time alone (`expiresAt`, `dueAt`, or the end of a submit claim), and an open page calls `router.refresh()` when it passes, so a tab left open across a deadline stops offering the action (`02`).

| View | When |
|---|---|
| `verify_email` | invited, clock `OnTime` (`now < expiresAt`), resolution `email_user`, not verified. Past `expiresAt` the hidden assessment is not found |
| `invitation_closed` | invited, `now ≥ expiresAt` (not yet written `expired`) — or `expired` with `acceptedAt` null |
| `connect_github` | invited, open, readiness `not_connected` |
| `github_importing` | invited, open, readiness `importing` |
| `ready_to_accept` | invited, open, readiness `ready` |
| `provisioning` | accepted, `now < dueAt` |
| `in_progress` | in_progress, `now < dueAt` |
| `submission_pending` | in_progress, `now ≥ dueAt`, `submitRequestedAt` set and `now < submitRequestedAt + ASSESSMENT_SUBMIT_CLAIM_TTL_MS`: the submit form stays, with the received time |
| `deadline_passed` | accepted/in_progress with `now ≥ dueAt` (and no live submit claim), or `expired` with `acceptedAt` set |
| `submitted`, `completed`, `declined`, `cancelled` | that status |

### What the company can do

| Assessment | Resend invitation | Resend access link | Cancel |
|---|---|---|---|
| `invited`, `now < expiresAt` | yes | — | yes |
| `invited`, `now ≥ expiresAt` | — | — | — (the invitation expiry job closes it) |
| `accepted` / `in_progress`, `now < dueAt` | — | yes | yes |
| `in_progress`, `now ≥ dueAt`, live submit claim (`submission_pending`) | — | — (the candidate can sign in with GitHub) | — |
| `accepted` / `in_progress`, `now ≥ dueAt`, no live claim | — | — | — |
| `submitted` | — | — | yes |
| terminal | — | — | — |

Buttons read the same resolver helpers the services use, so the UI can't offer an action the service will refuse. A legacy assessment (no invitation row) gets neither Resend invitation nor Resend access link.

### Emails

Every row is checked **again at send time** by `resolveInvitationEmailEligibility(request, snapshot, now)` (`04` introduces it for emails 1–2; `07` extends it to 3–7). Failing the check skips the email, deletes any link prepared for it, and does not retry.

| # | Email | When | Eligible only if | Link |
|---|---|---|---|---|
| 1 | Invitation | A `ts: now` event sent inside the issue transaction | `invited`, `now < expiresAt`, `firstSentAt IS NULL` | Invitation link |
| 2 | Invitation resent | Company resend, or candidate "Send a new link" | `invited`, `now < expiresAt` | New invitation link, same expiry |
| 3 | Invitation reminder | Reminder job at deadline − 24h: `InvitationReminder` (`assessment/invitation.remind`, `deadlineAt = expiresAt`), scheduled in the issue transaction when the 48-hour window from `firstSentAt ?? now` holds. At the target it returns `ReminderDue` and sends the email event, id `assessment-<kind>-<assessmentId>-<deadlineAtMs>` | `invited`, `now < expiresAt`, `expiresAt − firstSentAt ≥ 48h`, not yet sent. No `NotDue` check: the job owns the timing | New invitation link |
| 4 | Invitation expired | `step.sendEvent` from the invitation expiry job's run (`closureEmailKind`), id `assessment-<kind>-<assessmentId>` | `expired`, `acceptedAt IS NULL`, invitation row exists, within 24h of the deadline (`now < expiresAt + 24h`), closure email not yet sent | none |
| 5 | Access link | Company resend, or candidate "Send a new link" | `accepted`/`in_progress` and `now < dueAt`, or `submitted`. Not during `submission_pending`: the candidate can sign in with GitHub | Sign-in link (~15 min) to the assessment |
| 6 | Deadline reminder | Reminder job at deadline − 24h: `DeadlineReminder` (`assessment/deadline.remind`, `deadlineAt = dueAt`), scheduled in the Accept transaction when enforced and `dueAt − acceptedAt ≥ 48h`. At the target it returns `ReminderDue` and sends the email event, id `assessment-<kind>-<assessmentId>-<deadlineAtMs>` | `accepted`/`in_progress`, `now < dueAt`, `dueAt − acceptedAt ≥ 48h`, not yet sent | Sign-in link to the assessment |
| 7 | Deadline passed | `step.sendEvent` from the deadline expiry job's run (`closureEmailKind`), id `assessment-<kind>-<assessmentId>` | `expired`, `acceptedAt` set, `dueAt ≥ ASSESSMENT_DEADLINE_ENFORCED_FROM`, invitation row exists, within 24h of the deadline (`now < dueAt + 24h`), closure email not yet sent | none |

- **Before Accept only `expiresAt` matters**; after Accept only `dueAt`. Accept revokes the invitation link, so 1–4 can't fire afterwards.
- **A moot email is stopped twice.** A reminder job's run is cancelled by `invitation.closed` / `deadline.closed`, or wakes to `Stale`; a send that still runs fails its eligibility check. `cancelOn` sits on the reminder functions, never on the shared send function, so resends and closure emails are never cancelled.
- **Closure windows are anchored on the deadline.** Emails 4 and 7 are eligible only while `now < expiresAt + 24h` / `now < dueAt + 24h` (`ASSESSMENT_CLOSURE_EMAIL_WINDOW_MS`), so a job delayed by more than 24 hours skips the email. Templates show `expiresAt` / `dueAt`, never `closedAt`.
- **Clocks.** Send-time eligibility uses `new Date()` at adopt or confirm; job timing uses the database clock.
- **Reminders and closure emails are stamped only after sending.** The send function, in the same Inngest step as the Resend call, sets `invitationReminderSentAt` / `deadlineReminderSentAt` / `closureEmailSentAt` with a conditional update (`WHERE <col> IS NULL`) only after Resend accepts the send — never before. The columns are the durable dedupe beyond Inngest's 24-hour event-id window. A crash between acceptance and the stamp can duplicate the email, the same at-least-once exposure as the invitation series.
- **Every owed email is scheduled with the state change that owes it.** All product emails go through Inngest; the exceptions are sign-in links requested interactively — the login page, `04`'s verify-email prompt, and `06`'s transfer verify step, all sent directly through `03`'s `requestSignInLink` because the person is waiting and can click again. The first send and the reminder jobs are composed into the one event send inside the transaction that commits the invitation or the deadline, so a failed send rolls the state back and nothing commits without its email. Closure emails are sent by `step.sendEvent` from the expiry job's run, which is durable within the run. A send that fails is retried by Inngest. Nothing sweeps for owed work.
- **Rate limit.** Emails 2 and 5 share one per-assessment limit, whoever triggers them.
- **Recipient** is always `assessment_invitation.recipientEmail`. **Times** are shown in the invitation's zone with UTC beside them.

### Races and how they resolve

| Race | Resolution |
|---|---|
| Two companies invite one new email | Unique `user.email`: the loser's create fails, it re-reads the user and continues |
| Invite vs the candidate signing up | Same unique index |
| Resend vs Accept | Both lock the assessment row; the resend's adopt step sees `accepted` and discards its link, or Accept deletes the adopted link |
| Submit retried after a transient GitHub failure, past `dueAt` | The first request's claim committed before GitHub was called. A retry with `requestedAt < submitRequestedAt + TTL` passes the claim guard and finalizes with `submittedAt = submitRequestedAt`; the deadline expiry holds until `claim + TTL + grace` |
| Crash after the submit claim commits | The claim is durable. A retry within the TTL submits; with no retry the expiry runs at `claim + TTL + grace` |
| Double submit | Both requests claim under the lock. The first finalize submits; the second finds `submitted` at claim or finalize and returns success. One submission |
| Retry just before `claim + TTL` | Received before the boundary, it commits within `maxDuration`, which is shorter than the grace, so it commits before the held expiry at `claim + TTL + grace` reads the row |
| Two parallel submits, one with a bad pull request number | The claim is never cleared on `AssessmentNoPullRequestError`, so the valid request still finalizes |
| Accept received at 4:59:59, processed after 5:00 | Accept is judged at `requestedAt < expiresAt` under lock and commits within `maxDuration`. The invitation expiry runs no earlier than `expiresAt + grace`, finds `accepted`, and does nothing |
| Submit at the deadline | Submit's claim commits under lock before GitHub is called. The freeze at `dueAt` stops pushes but not the pull-request read. The expiry at `dueAt + grace` holds while a claim is live, and whichever of finalize and expiry commits second fails its status check |
| Cancel or expire while provisioning runs | Exit from `accepted` sends `assessment-freeze-<id>` (a no-op if no repository yet). Provisioning's last step, finding the assessment no longer `accepted` or past `dueAt`, sends a freeze with a **distinct** id (`…-provisioning-<eventId>`), because Inngest drops a repeated id for 24 hours. The freeze function queues per assessment (`concurrency` limit 1) instead of `singleton: skip`, so the second freeze runs after the first rather than being dropped (`02`) |
| Invite or Accept: the job send fails (Inngest unreachable) | The send is inside the transaction, so it throws and rolls back. Nothing commits without its job; the user retries |
| Invite or Accept: the send succeeds, then the commit fails or the process dies | The event fires later, locks the assessment, finds no row matching its `deadlineAt` (still `invited`, or no row), and does nothing; a missing row becomes `Stale` once the uncommitted-row window has passed |
| The first invitation email runs before Issue's `COMMIT` | Its `ts` is now, so the send function can start before the row is visible. "Assessment not found" is retriable within `ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS`, so it retries until the commit shows; a rolled-back issue ends as not found after the window |
| Transfer while A's conflicting copy is closed by the clock but not yet by status (`invited` past `expiresAt`, or `accepted`/`in_progress` past `dueAt`, including a claim hold) | A retryable "closing" state, `conflict_closing` (`06`). Once the expiry job writes `expired`, the retry moves B's copy intact. If A's copy instead finalizes as `submitted` through a live claim, B's copy is cancelled as a true duplicate |
| The expiry job runs more than 24 hours late (outage, quota) | The closure email's window is anchored on `expiresAt` / `dueAt`, so the send finds it ineligible and skips it |
| A pull request opened after `dueAt`, submitted during a live claim | Verify reads GitHub's `created_at`; at or after an enforced `dueAt` it throws `AssessmentPullRequestAfterDeadlineError`, on every retry |
| Expiry commits but the closure email is never enqueued | The email is sent by `step.sendEvent` in the same run after the expiry step; a crash replays the run, the expiry step reports `AlreadyApplied`, and the send happens |
| Reminder scheduled, then Accept | The reminder run is cancelled by `invitation.closed`, or wakes to `Stale`; a send already dispatched fails the send-time re-check and sends nothing |
| A reminder run delayed past its deadline (outage, quota) | The job still reaches `ReminderDue` and dispatches the email event; send-time eligibility refuses it with `InvitationClosed` or `DeadlinePassed`, so nothing is sent |
| A deadline job wakes after its assessment was submitted, cancelled or declined, or re-accepted with a different `dueAt` | Usually its run was already cancelled by the close event. If not (a lost cancel, or a hop created after it), the row no longer matches status and `deadlineAt` under the lock: `Stale`, no write |
| A delayed freeze left from a rolled-back Accept, then a re-accept | The deadline freeze is its own verifying job, so the stale one finds a different (or no) `dueAt` and does nothing; it can't freeze the new repository early |
| A job's step retried after its transaction committed | The row is `expired` with the matching anchor: `AlreadyApplied` re-reports the freeze, which its stable id dedupes |
| Our server is unreachable when a job's `ts` arrives | Inngest retries with backoff; 20 retries cover about 24 hours. Beyond that the run fails and `onFailure` logs. The free plan keeps only 24 hours of run history, so recovery is `ops:send-deadline-jobs --stuck`, which finds rows whose jobs should have closed them and re-sends their jobs. Guards and views already enforce the deadline by the clock |
| The Inngest quota is exhausted | Every function pauses until the quota resets or the plan is upgraded. Guards and views still enforce by the clock; push revocation and `expired` writes wait, and `--stuck` recovers them |
| Two tabs redeem one transfer token | Conditional update on `usedAt IS NULL` |
| Two sends of one brief to one candidate at once | Partial unique index on `(candidateProfileId, briefId)` for open statuses: the second insert fails and is translated to `AssessmentAlreadyOpenError` |

### Invariants

Each is a unit test on a pure helper or a service test once DB mocks exist.

1. `currentLinkIdentifier IS NOT NULL` ⇒ `status = invited`.
2. Every stored `expiresAt` and `dueAt` is on the hour in the invitation's time zone.
3. Pinned `dueAt` ⇒ `invitation.expiresAt ≤ dueAt`.
4. `status ∈ {accepted, in_progress}` ⇒ `dueAt IS NOT NULL`.
5. Candidate decisions are judged at receipt: Accept and Decline succeed only if `requestedAt < expiresAt`, and Submit only if `requestedAt < dueAt` or a retry arrives within `ASSESSMENT_SUBMIT_CLAIM_TTL_MS` of a pre-deadline claim, and only with a pull request created before `dueAt`. Every other assessment action is refused on an `invited` assessment with `now ≥ expiresAt`, or on an `accepted`/`in_progress` one with `now ≥ dueAt`.
6. Only the expiry jobs write `expired`.
7. An email is sent only if its eligibility holds when it is sent.
8. Each reminder or closure-email column is set at most once, and only after Resend accepted that email.
9. A candidate sees an `email_user` assessment only when their email is verified.
10. A guest user is deleted only after all its leads and assessments have moved, in the same transaction.
11. An exit from `accepted` for any reason other than `in_progress` results in a freeze event, and an `accepted`/`in_progress` assessment with an enforced `dueAt` is frozen at `dueAt`.
12. At most one open assessment exists per candidate profile per brief.
13. Every committed invitation expiry, and every enforced `dueAt`, has its deadline jobs sent in the transaction that committed it.
14. A deadline job acts only when the locked row still matches the deadline it was scheduled for (status and `expiresAt` / `dueAt` equal to its `deadlineAt`).
15. A candidate request received before its deadline that reaches its final write is never refused for timing: the grace exceeds the maximum request duration, and a submit claim holds the expiry until `submitRequestedAt + TTL + grace`.
16. Nothing commits without its first invitation email being scheduled: the email event is part of the issue transaction's one event send (`04`).
17. A handler never treats a row its sending transaction hasn't committed yet as missing: "assessment not found" is retriable until `ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS` after the event's `ts`, and that window exceeds the maximum duration of any request that sends inside a transaction.

---

## Existing behaviour this series changes

Found while reading the lifecycle code; each lands in `02`, `03` or `04`.

| Today | Change |
|---|---|
| `accepted` → `cancelled` sends no freeze; provisioning can finish afterwards and leave a writable repository (`cancel-assessment.ts` freezes only from `in_progress`) | Freeze on every exit from `accepted`; provisioning's last step freezes when the status moved on |
| `dueAt` is display-only (`isAssessmentOverdue`); nothing writes `expired` | Freeze at `dueAt`, `expired` written after the grace period, and time guards on accept, decline, submit, cancel, open workbench, mark in progress, retry provisioning |
| `submitAssessment` checks nothing against `dueAt` and calls GitHub before the transition | A submit claim commits under lock before GitHub is called; the transition is a second locked transaction judged at the claimed instant |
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
| `submitAssessment` reads the pull request from GitHub, then transitions with no lock and no `dueAt` check; after commit it sends freeze, reconcile and (workbench) prompt score | `src/server/services/assessments/submit-assessment.ts` |
| `createAuthenticatedAction` runs `getUser()` and schema parsing before the handler | `src/server/action-helpers.ts` |
| Accept, Decline and Submit forms render on one page segment; no segment sets `maxDuration` yet | `src/app/dashboard/(shell)/assessments/[assessmentId]/` |
| The Next.js web app deploys separately from the Hono + Inngest server (e.g. Vercel) | `Dockerfile` header |
| "Grace exceeds the longest request" assumes the web app runs on Vercel with the candidate page's `maxDuration` enforced; moving platforms must re-check it | `02`, Candidate decisions are judged at receipt |
| The candidate page refreshes only after its own actions (`router.refresh()`) | `submit-assessment-form.tsx`, `assessment-acceptance.tsx` |
| `check()` is available for constraints; `schema.ts` has none yet | `drizzle-orm` `^0.45.1`, `pg-core/checks.d.ts` |
| The app runtime uses the Supabase transaction pooler | `.claude/rules/database.md` |
| Cron template: `WORKBENCH_PAUSE_IDLE_CRON = "*/5 * * * *"` | `src/lib/constants/workbench.ts:32` |
| The Inngest SDK (`^3.54.0`) accepts `ts` (epoch milliseconds) on a sent event | `inngest/types.d.ts` (`ts?: number`) |
| A function's `retries` is at most 20 | `inngest/components/InngestFunction.d.ts` (`retries?: 0 \| … \| 20`) |
| `cancelOn` takes `{ event, if, match (deprecated), timeout }`; a cancel is valid up to a year or until the function ends | `inngest/components/InngestFunction.d.ts` (`cancelOn`), `inngest/types.d.ts` (`Cancellation`) |
| A future `ts` "has the same effect as running `await step.sleepUntil(event.ts)`"; a past `ts` is not documented (verified in the dev server, `02`) | https://www.inngest.com/docs/reference/events/send |
| Cancellation can "prevent a scheduled Function run from running"; it does not stop runs enqueued after the cancel | https://www.inngest.com/docs/features/inngest-functions/cancellation |
| Free (Hobby) plan: 50k executions a month (run + steps), 500k events, 5 concurrent steps, 7-day max sleep or delay, 24h history, execution paused when the quota is exhausted | https://www.inngest.com/pricing, https://www.inngest.com/docs/usage-limits/inngest |
| No alerting is wired: failed runs are visible only in the Inngest dashboard; existing `onFailure` handlers repair state | `workers/workflows/inngest-client.ts`, `workers/workflows/github/ingest-account.ts` |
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
| Deadlines | Rounded up to the hour in the sender's time zone, enforced at the exact instant | Display-only | "Expires at 5:00 PM" |
| Unaccepted invitations | Expire at `invitationExpiresAt` | Stay open | A closed state the company can see |
| Duplicate account | Transfer on proof of both identities + email alias | Error and re-invite | Common case; keeps one account per person |
| Password | Optional, `auth.api.setPassword` from a server action | Required | Never blocks the assessment |
| Reminders | In scope | Later | Chosen |
| Reminder timing | 24h before `expiresAt` (invited) and before `dueAt` (accepted/in progress); skipped when the window is under 48h; each column stamped once, only after Resend accepts the send | Several reminders | One useful nudge; no reminder straight after accepting a short assessment |
| Email eligibility | Re-checked at send time against state and both deadlines | Checked when queued | A state change between queue and send must win |
| Closure emails | "Invitation expired" and "Deadline passed" to the candidate | Silent | The candidate learns why access ended |
| Closure email window | 24 hours anchored on `expiresAt` (4) / `dueAt` (7), sent from the expiry job's run from `closureEmailKind` with id `assessment-<kind>-<assessmentId>`; templates show the deadline | 24 hours from `closedAt`; sending from a sweep | A job delayed past a day would otherwise send stale news; the deadline, not the write, is what the candidate missed |
| Pull requests during a claim | Must be created before an enforced `dueAt` (`AssessmentPullRequestAfterDeadlineError`) | Any open or merged pull request | Pushes are frozen at `dueAt`; the claim is time to submit existing work, not to package new work |
| Reminders | Deadline-job kinds `InvitationReminder` / `DeadlineReminder`, scheduled in the issue / Accept transaction by `resolveDeadlineJobsOnEntry` when one pure 48-hour window helper holds (from `firstSentAt ?? now` / `acceptedAt`; skipped once sent or past the deadline), run by `02`'s job machinery, which returns `ReminderDue` and sends the email event at `deadline − 24h` with id `assessment-<kind>-<assessmentId>-<deadlineAtMs>`; `cancelOn` on the reminder functions only | Delayed sends of the email event itself; `cancelOn` on the send function | One verification path for all timed work; a close must never cancel a resend or a closure email |
| One event send per transaction | Pure builders return payloads; the service composes them into one `inngest.send`, last before `COMMIT`; `04`'s `insertInvitedAssessment` returns `{ assessmentId, schedules }` without sending | A send per contributor | Several sends could half-succeed and orphan events |
| Handler before `COMMIT` | "Assessment not found" is retriable within `ASSESSMENT_UNCOMMITTED_ROW_WINDOW_MS` (10 minutes) of the event's `ts`, then `Stale` | Treating not found as `Stale` at once | A `ts: now` event can outrun its own commit; a first email must not be dropped for that |
| Invitation email delivery | `assessments-send-invitation-email` with retries 20 and an `onFailure` log `[assessments-invitation-email]`; `--stuck` re-sends unsent first invitations | Default retries | The same outage tolerance and recovery as deadline jobs |
| Access link during a claim | Not offered during `submission_pending` | Offered | The candidate can sign in with GitHub, and the claim window is 15 minutes |
| Timeline during a claim and after a deadline | During a live claim "Submitted" is current and the page refreshes at the claim's end; closures show `expiresAt` / `dueAt`; stages ordered by stage, `submittedAt` the judged instant | Closing at `dueAt`; showing `closedAt` | The company sees what the candidate sees, and the deadline is the meaningful instant |
| Transfer against a clock-closed copy | A retryable closing state until the expiry job writes `expired`; then B's copy moves intact, or is cancelled if A's copy submitted through a claim | Cancelling or moving at once | Keeps invariants 5, 6 and 12 without guessing how the claim ends |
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
| Timed work and owed emails | Deadline jobs: Inngest events with a future `ts`, sent inside the transaction that commits the deadline (after the writes, before `COMMIT`); closure emails by `step.sendEvent` from the expiry job's run | A 5-minute sweep cron; a scheduled-action table with a poller; sending after commit; sending before the transaction; long-running per-assessment `sleepUntil` workflows; per-minute polling | A failed send rolls the state back and a failed commit leaves a job that finds nothing, so no gap remains without a table, poller or sweep. After commit loses the job to a crash; before the lock can carry a different `dueAt`; sweeps grow with history |
| Verifying jobs | Every event carries `{ assessmentId, deadlineAt }`; the handler locks the assessment and acts only if status and anchor still match; deterministic ids `${job}-${assessmentId}-${deadlineAtMs}` (`-hop-${wakeAtMs}` for hops) | Relying on cancellation for correctness; a delayed send of the existing freeze event | Stale, duplicate, replayed and rolled-back jobs become no-ops, and hops are safe. Cancellation can miss a hop created after the cancel or a lost cancel send. An unverified delayed freeze from a rolled-back accept could freeze a re-accept early |
| Cancelling pending jobs | `assessment/invitation.closed` and `assessment/deadline.closed`, sent after commit, best effort; job functions `cancelOn` them | Sending them inside the transaction; no cancellation | Saves free-plan executions; a lost cancel only costs a `Stale` wake, so it must not be able to roll back a decline or submit |
| Free-plan delay cap | Hop: `resolveNextWakeAt` picks the next wake on a grid anchored on the target, with steps of `INNGEST_MAX_EVENT_DELAY_MS` (7 days) less a margin; each wake re-verifies and sends the next hop | A paid plan now; wakes computed from `now` | Deadlines reach 30 days; hops disappear on a paid plan. A grid makes every sender pick the same wake times, so re-sends dedupe |
| Deadline job delivery | `retries: 20` (the SDK maximum, about 24h of backoff), per-assessment concurrency 1, `onFailure` logs; recovery with `ops:send-deadline-jobs --stuck` (also on deploy days) | The default 4 retries (about 4 minutes); replaying runs from the dashboard | A server outage must not drop a freeze or an expiry; the free plan keeps 24 hours of history, about the retry window |
| Freeze after a provisioning race | Distinct event id and a per-assessment queue on the freeze function | Same id; `singleton: skip` | Inngest drops repeated ids for 24h; skip drops the one freeze that finds the repository |
| When a candidate decision is judged | `requestedAt`, server time captured before auth in the action wrapper | Transaction time; client time | GitHub or queue latency must not refuse a click that arrived in time; client clocks are untrusted |
| Submit near the deadline | A durable submit claim committed under lock before GitHub is called; never cleared; refreshed by later pre-deadline requests; retries within `ASSESSMENT_SUBMIT_CLAIM_TTL_MS` keep it | Verify then transition; clear the claim on no pull request; keep only the first claim | The transition can't hold a lock across a network call; clearing broke a parallel submit, and a first-claim-only rule locked out an early attempt with no pull request |
| When pushes stop | `dueAt`, while the status is still `accepted`/`in_progress` | At expiry | The grace and the claim hold extend only the window to submit existing work |
| Grace | `ASSESSMENT_DEADLINE_GRACE_MS` (2 minutes) between a deadline and the `expired` write, greater than `maxDuration = 60` on the candidate page, pinned by a unit test | Rounding as the only grace | A request received in time must commit before the expiry reads the row; the platform kills requests at `maxDuration`, which makes that a hard bound |
| Database guarantees | Locked reads with conditional writes; related writes in one transaction; `CHECK` constraints for `dueAt` on live rows and `submitRequestedAt < dueAt`; nothing that needs a session (advisory locks, `LISTEN`) | App-only checks | Postgres enforces what it can; the transaction pooler supports only per-transaction guarantees |
| Open pages at a deadline | The server passes the next boundary; the page refreshes itself when it passes | Rely on the next navigation | A tab left open would keep offering Submit or Accept |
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
| 02 | Partial unique index `assessment_open_brief_candidate_idx` on `assessment (candidateProfileId, briefId)` where status is open (precedent: `assessment_sandbox_live_idx`); `assessment_invitation` (`assessmentId` unique, `organizationId`, `recipientEmail`, `resolution`, `timeZone`, `expiresAt`, timestamps); `assessment` gains `submitRequestedAt` and two `CHECK` constraints (`dueAt` set while `accepted`/`in_progress`; `submitRequestedAt < dueAt`). Deadline jobs are Inngest events, not tables | `assessment_invitation_resolution` (`lead`) + TS mirror |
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
| 02 | `02-invitation-record-and-deadlines.md` (split across `02a`/`02b`/`02c`, see `02-split.md`) | `assessment_invitation`; expiry and time-zone capture on the existing issue form; rounding helper; `invited/accepted → expired` edges; accept, decline and submit judged at receipt, with a submit claim; time guards on cancel, open workbench, mark in progress, retry provisioning; deadline jobs sent inside the transaction (invitation expiry, deadline freeze, deadline expiry) with verifying handlers, hops and a backfill script (no emails); grace longer than `maxDuration`; `CHECK` constraints; freeze on exit from `accepted` and the provisioning race fix; one open assessment per candidate per brief; `resolveCandidateAssessmentView` with `submission_pending` and refresh at the next boundary | — |
| 03 | `03-magic-link-sign-in.md` | Plugin (`disableSignUp`, custom hasher, ~15 min, public `POST /sign-in/magic-link` closed via `disabledPaths`); `callbackURL` through middleware, `requireUser()`, forms and GitHub callers with a safe-path helper; "Email me a sign-in link" on login through a sign-in-link service with a per-email Redis limit; `/login?error` messages; email normalisation and token hash helpers | 01 |
| 04 | `04-invite-by-email.md` | Guest creation; invite form on the brief (email, name, pipeline, expiry, due date); `LeadSource.Invite`; resolution + visibility (`verify_email`); link-capture context; prepare-and-send; link deletion in `transitionAssessment`; `resolveInvitationEmailEligibility` (emails 1–2); the first send as a `ts: now` event inside the issue transaction; company "Resend invitation"; candidate "Send a new link" for invited; `firstOpenedAt` | 02, 03 |
| 05 | `05-github-gate-and-password.md` | `GithubReadiness`; acceptance checklist (connect → importing → accept) with refresh; optional set-password prompt | 04 |
| 06 | `06-duplicate-account-transfer.md` | Conflict page; cookie-bound transfer token; GitHub sign-in round trip; move leads and assessments (lead merge); alias table and alias lookup at invite; delete the guest | 04, 05 |
| 07 | `07-reminders-and-closure-emails.md` | Emails 3–7; `InvitationReminder` and `DeadlineReminder` deadline-job kinds scheduled in the issue and Accept transactions; closure emails sent from the expiry jobs' runs via `closureEmailKind`; "Resend access link" for company and candidate; extends `resolveInvitationEmailEligibility` | 04 |
| 08 | `08-assessment-progress.md` | Company timeline from one stage builder; Resend tags on invitation-series sends; Resend delivery webhook (Hono) → `deliveredAt` | 04 |

Resend tags: whichever of `07` and `08` merges second tags the other's send paths.

`01` and `02` can run in parallel. After `04`, `05`, `07` and `08` can run in parallel; `06` follows `05`.

---

## Progress stages

Derived by one stage builder from the tables above; nothing new is stored for them except `firstOpenedAt` and `deliveredAt`.

Invitation sent → email delivered → link opened → GitHub connected → accepted → repository ready (`in_progress`) → first commit → pull request opened → submitted → completed. Closed branches: declined, cancelled, invitation expired, deadline passed.

- **Stages are ordered by stage, not by time.** `submittedAt` is the judged instant (the submit claim), which can be earlier than a later stage's timestamp.
- **Time-based closures show the deadline instant.** "Invitation expired" shows `expiresAt` and "Deadline passed" shows `dueAt`, both before and after the expiry job writes `expired`.
- **A live submit claim does not close the timeline.** While the candidate page shows `submission_pending`, "Submitted" is the current stage ("received at …"), and the company page refreshes at the claim's end.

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
| Deadline job | An Inngest event with a future `ts` carrying `{ assessmentId, deadlineAt }`, sent inside the transaction that commits the deadline; its handler locks the assessment and acts only if the row still matches. `02` has three: invitation expiry, deadline freeze, deadline expiry; `07` adds the invitation and deadline reminder kinds |
| Hop | An intermediate wake of a deadline job whose target is beyond Inngest's free-plan delay cap, on a grid counted back from the target: it re-verifies and sends the next event, until the target |
| Close event | `assessment/invitation.closed` or `assessment/deadline.closed`, sent after commit by an action that makes pending deadline jobs moot; it cancels their runs to save executions and is never needed for correctness |
| Grace | `ASSESSMENT_DEADLINE_GRACE_MS`: the delay between a deadline and the `expired` write, longer than any candidate request may run |
| Submit claim | `assessment.submitRequestedAt`: the locked, durable record that a submit request arrived before `dueAt`; a retry within the claim TTL finishes the submission at that instant |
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
