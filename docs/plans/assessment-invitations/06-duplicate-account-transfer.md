# 06 — Duplicate Account Transfer

## Goal

A guest (B) who tries to connect a GitHub account that already belongs to another recruit-me user (A) can move everything B was invited to into A, in one click and one GitHub round trip. The magic link proved B's inbox; GitHub sign-in proves A. The transfer moves B's leads (merging into A's existing lead in the same pipeline) and assessments to A's profile, cancels B's copy of any brief A already has open, records the invited address as a verified `candidate_email_alias` of A, and deletes B, all in one transaction. Later invitations to that address resolve to A (`email_alias`), and the company's timeline shows "Linked to an existing recruit-me account".

This PR implements README sections "Duplicate accounts" and the `invited → cancelled` transfer trigger, the alias delivery rule, the "A's own email is verified" guard, invariant 10, and keeps invariants 9, 12, 13 and 14.

## Depends on

`04-invite-by-email.md` (guest creation, resolution + visibility, prepare-and-send, link deletion in `transitionAssessment`), `03-magic-link-sign-in.md` (`requestSignInLink`, `normalizeEmailAddress` and `hashMagicLinkToken` in `src/lib/helpers/auth/`), `05-github-gate-and-password.md` (`GithubReadiness`, the `connect_github` view whose link error is the entry point, the optional password that turns a guest into a non-guest). Through them, `02-invitation-record-and-deadlines.md` (`assessment_invitation`, the open-status partial unique index `assessment_open_brief_candidate_idx`, `resolveAssessmentClock`, the deadline jobs and their `assessmentId`-keyed verification, and `sendAssessmentJobCancellations` for the `invitation.closed` close event); `03` also carries `callbackURL` through callers. Existing: `transitionAssessment`, `findAssessmentForCandidate` (`src/server/services/assessments/`), `isUniqueViolation` (`src/server/services/organizations/helpers.ts`), `OAuthCallbackError.AccountAlreadyLinked` (`src/lib/enums/auth.ts`), and the cookie-consuming route handler precedent `src/app/api/github/setup/route.ts` with its action `beginGithubInstallation` (`src/app/org/[orgSlug]/actions.ts`).

---

## Shape of the flow

```text
 browser (signed in as B)                    Next                                         Postgres
 ────────────────────────                    ────                                         ────────
 /dashboard/assessments/[id]?error=account_already_linked_to_different_user   (05 link error)
 AccountTransferPrompt "Sign in with GitHub to move this assessment"
   startAccountTransfer({ assessmentId }) ─► createAccountTransfer(B)  ──────────────►  guard: B guest
                                            cookie account_transfer=<token>             insert account_transfer
                                              httpOnly, SameSite=Lax, Max-Age 900        (tokenHash only)
   ◄──── { callbackUrl: /assessments/transfer?assessment=<id> }
   authClient.signIn.social({ github, callbackURL, newUserCallbackURL: same, errorCallbackURL })
        │ GitHub ─► /api/auth/callback/github: findOAuthUser by GitHub id ─► A; new session cookie (A)
        ▼
 GET /assessments/transfer?assessment=<id>  (route.ts)
   getUser() = A; read cookie; delete cookie ─► redeemAccountTransfer({ token, currentUserId: A, requestedAssessmentId })
                                                 one transaction (below) ──────────────────► moves, cancels, alias, delete B
                                                 after COMMIT, best effort: invitation.closed per cancelled copy
   ◄──── 302 /dashboard/assessments/<A's copy or the moved id>?transfer=linked
```

---

## Start

### Entry point

`05`'s `connect_github` view links GitHub with `errorCallbackURL` back to the assessment page; Better Auth appends `error=account_already_linked_to_different_user` (`api/routes/callback.mjs:109`). When the page's `error` param is `OAuthCallbackError.AccountAlreadyLinked` and the viewer is a guest, `05`'s `GithubAccountConflictNotice` renders `AccountTransferPrompt` under its message:

> That GitHub account is already connected to another recruit-me account.
> **Sign in with GitHub to move this assessment** — everything sent to *x@example.com* moves to that account and this guest account is removed.

The prompt is its own client component rather than `GithubAuthButton`: the button starts OAuth immediately, and transfer must write the token first and must not start OAuth when that write fails.

### `startAccountTransfer` (action) → `createAccountTransfer` (service)

`src/app/dashboard/actions.ts`, `createAuthenticatedAction` with `startAccountTransferSchema` (`{ assessmentId }`), mirroring `beginGithubInstallation`:

1. `createAccountTransfer({ userId: B })`:
   - `account` rows for B → any ⇒ `AccountTransferSourceNotGuestError`.
   - `member` rows for B → any ⇒ same error.
   - `generateOpaqueToken()` (32 random bytes, hex); insert `account_transfer { tokenHash: hashOpaqueToken(token), fromUserId: B, expiresAt: now + ACCOUNT_TRANSFER_TTL_SECONDS }`; return the plaintext token.
2. `findAssessmentForCandidate({ userId: B, assessmentId })` → null ⇒ `AssessmentNotFoundError` (keeps a junk id out of the callback URL).
3. `cookies().set(ACCOUNT_TRANSFER_COOKIE, token, { httpOnly: true, secure: production, sameSite: "lax", maxAge: ACCOUNT_TRANSFER_TTL_SECONDS + ACCOUNT_TRANSFER_COOKIE_GRACE_SECONDS, path: AppRoute.AssessmentTransfer })`.
4. Return `{ callbackUrl: "/assessments/transfer?assessment=<id>" }`.

The client then calls `authClient.signIn.social({ provider: github, callbackURL, newUserCallbackURL: callbackURL, errorCallbackURL: "/dashboard/assessments/<id>?transfer=github_failed" })`.

- **SameSite=Lax**, not Strict: the request to `/assessments/transfer` ends a navigation that GitHub started; Lax cookies ride top-level GETs, Strict ones do not.
- **Path-scoped** to `/assessments/transfer`, so the token is sent nowhere else.
- **15 minutes** (`ACCOUNT_TRANSFER_TTL_SECONDS = 900`) covers Better Auth's 10-minute OAuth state (`oauth2/state.mjs:19`) plus the GitHub consent screen.
- The cookie's own `maxAge` runs 5 minutes longer than the token (`ACCOUNT_TRANSFER_COOKIE_GRACE_SECONDS = 300`), so a return after the token has expired still finds the cookie and redemption reports `expired`, not `no_cookie`.
- Starting twice writes two rows; the cookie holds the newer token and the older row expires unused.

Signing in with GitHub does not touch B's session row. The callback creates A's session and overwrites the cookie (`callback.mjs` → `setSessionCookie`); B's session rows die with B.

---

## Redeem

### Route handler

`src/app/assessments/transfer/route.ts` (GET), a route handler rather than a page for the reason `api/github/setup/route.ts` gives: consuming a single-use cookie means deleting it, which a render cannot.

1. `getUser()` → null ⇒ delete the cookie, redirect to `AppRoute.Login`.
2. Read `ACCOUNT_TRANSFER_COOKIE` → missing ⇒ redirect with outcome `no_cookie`.
3. Parse `accountTransferCallbackSchema` (`{ assessment?: string }`).
4. `redeemAccountTransfer({ token, currentUserId: user.id, requestedAssessmentId })`. The route passes no clock: the service reads it inside the transaction.
5. Delete the cookie on every result except the two retryable ones, `AccountTransferTargetEmailUnverifiedError` and `AccountTransferConflictClosingError` (`ACCOUNT_TRANSFER_COOKIE_KEPT_OUTCOMES`). The cookie's own `maxAge` still ends it at token expiry.
6. Success ⇒ `302 ${AppRoute.Assessments}/${redirectAssessmentId}?transfer=linked`, or `AppRoute.Assessments?transfer=linked` when there is none. A typed error ⇒ `302 AppRoute.Assessments?transfer=<AccountTransferOutcome>`. Any other error is logged and becomes `failed`.

`/assessments/transfer` is outside `PROTECTED_ROUTES`; the handler's own `getUser()` is the gate.

### `redeemAccountTransfer` — one transaction

`src/server/services/assessments/redeem-account-transfer.ts`. Framework-agnostic; returns `{ redirectAssessmentId: string | null }`.

```text
tx:
 1  tokenNow = new Date()
    UPDATE account_transfer SET used_at = tokenNow
      WHERE token_hash = h AND used_at IS NULL AND expires_at > tokenNow RETURNING *
    0 rows ─► SELECT by token_hash ─► resolveAccountTransferTokenState ─► Invalid | Used | Expired error
 2  fromUserId = currentUserId                                 ─► AccountTransferSameUserError
 3  SELECT user B FOR UPDATE                                   (missing ─► AccountTransferTokenUsedError)
 4  SELECT candidate_profile WHERE user_id IN (A, B) ORDER BY id FOR UPDATE
 5  guard B: no account rows, no member rows, emailVerified    ─► AccountTransferSourceNotGuestError
    guard A: user.emailVerified                                ─► AccountTransferTargetEmailUnverifiedError  (README)
    guard A: has a github account                              ─► AccountTransferTargetNotReadyError
 6  SELECT lead WHERE candidate_profile_id = B ORDER BY id FOR UPDATE
    SELECT assessment + assessment_invitation WHERE candidate_profile_id = B ORDER BY id FOR UPDATE OF assessment
    SELECT lead WHERE candidate_profile_id = A                         (stable: A's profile is locked)
    SELECT assessment + assessment_invitation WHERE candidate_profile_id = A AND status IN open
                                                                       (no insert can land: A's profile is locked)
 7  now = new Date()                                           (after every lock above)
    plan = planAccountTransfer({ sourceLeads, sourceAssessments, targetLeads, targetOpenAssessments,
                                requestedAssessmentId, now })
    plan.closingConflictIds non-empty                          ─► AccountTransferConflictClosingError
 8  leads:   move   ─► UPDATE lead SET candidate_profile_id = A.profile WHERE id = L_B
             merge  ─► UPDATE lead_note SET lead_id = L_A WHERE lead_id = L_B
                       UPDATE call      SET lead_id = L_A WHERE lead_id = L_B
 9  assessments, each:
             cancel ─► transitionAssessment(invited → cancelled)  (04: deletes the link, nulls currentLinkIdentifier)
             then   ─► UPDATE assessment SET candidate_profile_id = A.profile, lead_id = target lead
             still invited after the move ─► DELETE verification WHERE identifier = currentLinkIdentifier;
                                               NULL currentLinkIdentifier
10  merged leads: DELETE lead WHERE id = L_B                  (cascades only its lead_stage_transition rows)
11  UPDATE assessment_invitation SET account_transferred_at = now WHERE assessment_id IN B's
12  INSERT candidate_email_alias (plan.aliasEmails) ON CONFLICT (email) DO NOTHING
13  DELETE user WHERE id = B                                    (last)
after COMMIT (best effort, logged, never rethrown):
    sendAssessmentJobCancellations({ assessmentId, closes: [Invitation] }) for each id in plan.cancelIds
```

Step 1 is both the lock and the "used" mark: two tabs serialise on the row, and the second one's `used_at IS NULL` re-check fails. If a later step throws, the rollback clears `usedAt` again.

**The plan's clock is read after the locks.** Step 7 takes `now` only once every lock is held, so a transfer that waited on a lock can't judge a conflict open that has since passed its deadline. That is the README's rule that every guard other than a candidate decision uses the clock when it runs. The token check in step 1 has its own `tokenNow` because it runs before those locks.

**Close events after commit.** Each copy the transfer cancels had a pending invitation expiry job (and `07`'s invitation reminder job). The service sends `assessment/invitation.closed` for it after the transaction returns, exactly as `cancelAssessment` does from `invited` (`02`, Cancelling pending runs), so `cancelOn` stops those runs. A lost send is harmless: each job wakes, finds `cancelled`, and returns `Stale`.

Step 13 is a Drizzle delete through `tx`, not `internalAdapter.deleteUser`. `auth-config.ts` leaves Better Auth's `transaction` off, so its adapter would delete outside this transaction and break invariant 10. Nothing is lost by skipping it. `deleteUser` only removes sessions, accounts and the user (`db/internal-adapter.mjs:118-131`), and cascades do the same. `authDatabaseHooks` has no `user.delete` hooks, and sessions live only in Postgres (no `secondaryStorage`, no `cookieCache`).

### A's own email must be verified

Step 5 refuses the transfer while `A.emailVerified` is false. It reads A's `user` row inside the transaction; B's user lock does not cover it, and it doesn't need to. The only concurrent write to that column is a sign-in link verifying A, which moves it from false to true, and a transfer that read false simply fails and is retried.

**Why.** Every later link for an invitation to the alias is issued for A's primary email and delivered to the alias. Magic-link verify sets `emailVerified: true` on the user it signs in (`plugins/magic-link/index.mjs`, `updateUser(user.id, { emailVerified: true })`). So an alias click would mark A's primary address verified when only the alias was proven. Without the guard, this sequence breaks invariant 9:

1. Someone registers a password account with an address they don't own.
2. They link their own GitHub.
3. They are invited on their own address as a guest.
4. They transfer.
5. They click an alias link.

The squatted address is now verified, and `email_user` invitations sent to it become visible without its inbox. Requiring A's email to be verified before any alias attaches means an alias link can only verify something already proven, which closes that path.

**Recovery keeps the transfer alive.**

- `AccountTransferTargetEmailUnverifiedError` is retryable: the route keeps the cookie and redirects to `AppRoute.Assessments?transfer=target_email_unverified`.
- The banner offers **Verify your email**, which calls `requestAccountTransferVerificationLink` in `src/app/dashboard/actions.ts`. That action takes no input and calls `03`'s `requestSignInLink({ email: user.email, callbackPath: AppRoute.AssessmentTransfer })`, with `user` from the session. The address is never read from the page, so it can't be pointed at another inbox. `03`'s per-email rate limit applies.
- Clicking the link verifies A, signs A in again, and lands on `/assessments/transfer`. The cookie is still there, so redemption runs again and passes the guard. The requested `assessment` param is not carried, so the redirect uses rule 3 below.
- If the link is opened in another browser, that browser gets `no_cookie`, but A is now verified. The original tab's **Try again** link completes the transfer.
- Both paths must finish within the token's 15 minutes; a return after that but within the cookie's 5-minute grace still redeems and reads `expired`; past the grace the cookie itself is gone and it reads `no_cookie`.

### Leads: move or merge

For each lead `L_B` of B, in pipeline `P`:

| A in `P`? | Action | Why |
|---|---|---|
| no | Repoint `L_B.candidateProfileId` to A | Stage, status, notes, calls, transitions and assessments stay on the same row. Safe under `lead_pipeline_candidate_idx`, because A's profile is locked, so no lead for A can appear in `P` mid-transaction |
| yes (`L_A`) | Merge into `L_A`: notes and calls move, assessments point at `L_A`, `L_B` is deleted | The unique `(pipelineId, candidateProfileId)` allows one lead |

**On merge, `L_A` keeps its stage and status. B's stage transitions are dropped with `L_B`.** Justification:

- `L_A`'s stage is where the company actually put this person. B's lead was almost always created seconds before by the invite (`LeadSource.Invite`, first stage).
- Moving B's transitions into `L_A` would corrupt `L_A`'s history. `buildLeadTimeline` reads every `fromStageId = null` row as "Created", so the lead would show two creations. `findLatestTransitionsByLeadId` takes `max(movedAt)`, so "days in stage" would restart from a move that never happened to `L_A`.
- Notes and calls are people's words and meetings; they move. `call.leadId` cascades, so a call left on `L_B` would be deleted with it.
- A rejected or withdrawn `L_A` is not reopened (Open question 1).

### Assessments: move or cancel

For each assessment of B:

- **A has an open assessment of the same brief** (`briefId` match; briefs are workspace-scoped, so "same brief" already means same workspace), and neither copy is closing (below): transition B's copy `invited → cancelled` through `transitionAssessment`, **then** repoint it to A's profile and target lead. Cancelling first is what keeps `assessment_open_brief_candidate_idx` (invariant 12) satisfied at every statement. The cancelled copy is repointed, not left behind, because B's profile and `L_B` cascade on delete and the company's record of what it sent must survive. A's copy becomes the redirect target. B's cancelled copy goes into `plan.cancelIds`, and the service sends `invitation.closed` for it after commit.
- **A conflict where either copy is closed by the clock but not yet by status** is `closing`, and the whole transfer throws the retryable `AccountTransferConflictClosingError`:
  - B's copy is `invited` and `resolveAssessmentClock` returns `InvitationExpired`;
  - A's copy is `invited` with `InvitationExpired`, or `accepted` / `in_progress` with `DeadlinePassed` (including an `in_progress` copy held by a live submit claim).

  Cancelling B's live invitation in favour of a copy the clock has already closed would leave the candidate with nothing, and moving B's copy while A's still counts as open would break invariant 12. A retry after the expiry job runs resolves it either way: A's copy written `expired` is no longer open, so B's copy **moves intact**; A's copy finalized as `submitted` during its claim is a true duplicate, so B's copy is cancelled as above.
- **Otherwise**: repoint `candidateProfileId` and `leadId`. Declined, cancelled and expired copies move the same way.

**B's conflicting copy is always `invited`.** A conflict needs B's copy to be open (`invited`, `accepted`, `in_progress`, `submitted`). Every state past `invited` requires Accept, Accept requires `GithubReadiness = ready`, and that requires a `github` account row on B. B has no account rows (checked in step 5 under B's user lock), and never had one it could have removed: Better Auth refuses to unlink a user's last account (`api/routes/account.mjs:210`, `allowUnlinkingAll` is off). `planAccountTransfer` still treats a non-`invited` open conflict as a thrown `AccountTransferSourceNotGuestError`, so a broken assumption fails loudly and moves nothing.

**The invitation link of a moved `invited` copy is deleted.** It was issued for B's email, and B stops existing in this transaction. A fresh link comes from the next resend or "Send a new link". It is issued for A's primary email and delivered to the invitation's recipient (below). Deleting it here also stops a dead link from signing into any future user who registers B's address (Open question 2). The row is found by `verification.identifier = currentLinkIdentifier`, the `hashMagicLinkToken` digest `04` stored.

**The invitation needs no repointing.** `assessment_invitation` keys on `assessmentId`, so repointing the assessment repoints it. `accountTransferredAt` is set on every invitation B had, cancelled copy included. `resolution` keeps its original value (`lead`, `email_user` or `email_guest`; a guest already created by an earlier invitation resolves `email_user`, `04`), because it records how the recipient became a user at send time. All three grant visibility after the move: `email_user` needs `emailVerified`, and A's is guarded true in step 5.

**Pending jobs need no repointing either.** The invitation expiry job and `07`'s invitation reminder job carry `{ assessmentId, deadlineAt }`, their `cancelOn` matches on `assessmentId`, and on wake they lock the row by id and match its status and `expiresAt` (`02`, Deadline jobs). A move changes neither, so a moved `invited` copy keeps its jobs: the expiry job still expires it at `expiresAt + ASSESSMENT_DEADLINE_GRACE_MS`, now as A's, and the reminder issues its link for A's primary email (below). B's copies never have deadline freeze, deadline expiry or deadline reminder jobs, because those are sent by Accept and B never accepted. Nothing is re-sent.

### Alias

`plan.aliasEmails` = B's `user.email` ∪ the `recipientEmail` of every invitation B had, each passed through `normalizeEmailAddress`, deduplicated, minus A's `user.email`. In practice this is one address: every invitation that reached B was addressed to B's email. Each row gets `userId: A`, `verifiedAt: now` (B signed in through a magic link, and step 5 checks `emailVerified`), and `sourceAssessmentId`: the earliest-invited of B's assessments addressed to that email.

`ON CONFLICT (email) DO NOTHING` cannot hide a conflicting owner. While B exists, B's email is a `user.email`, and aliases are only ever created for emails of guests being deleted in the same commit.

### Redirect

`planAccountTransfer` resolves `redirectAssessmentId`:

1. `requestedAssessmentId` is one of B's cancelled conflicts ⇒ A's open copy of that brief.
2. `requestedAssessmentId` is one of B's assessments ⇒ that id (it now belongs to A).
3. Otherwise the most recently invited of B's moved assessments that is still `invited`, else null (the list).

The param is untrusted, but it only chooses among rows this transfer just moved.

### Failure cases

| Condition | Error (`src/lib/errors/assessments.ts`) | Outcome | Message |
|---|---|---|---|
| No cookie | — (route) | `no_cookie` | "We couldn't find a transfer started in this browser. Open your invitation link and choose Sign in with GitHub again." |
| No row for the hash | `AccountTransferTokenInvalidError` | `no_cookie` | same |
| `expiresAt ≤ now` | `AccountTransferTokenExpiredError` | `expired` | "That transfer expired after 15 minutes. Sign out, use Email me a sign-in link with your invited address, and start again." |
| `usedAt` set, or B already gone | `AccountTransferTokenUsedError` | `used` | "This invitation has already been moved to your account." |
| Current user is B | `AccountTransferSameUserError` | `same_user` | "You're still signed in to the invited account. Sign in with the GitHub account that's already on recruit-me." |
| B has an account or membership | `AccountTransferSourceNotGuestError` | `not_guest` | "The invited account now has its own sign-in, so it can't be merged. Sign in to it directly." |
| A's `user.emailVerified` is false | `AccountTransferTargetEmailUnverifiedError` | `target_email_unverified` | "Verify the email on your recruit-me account before we move this invitation. We'll send a link to *a@example.com*; it brings you straight back here." + **Verify your email** + **Try again** (cookie kept) |
| A has no GitHub account | `AccountTransferTargetNotReadyError` | `target_not_ready` | "Sign in with the GitHub account that's already on recruit-me, then start again." |
| A conflict is closing: B's copy is `invited` past `expiresAt`, or A's copy is `invited` past `expiresAt` or `accepted` / `in_progress` past an enforced `dueAt` (claim hold included), none yet written `expired` | `AccountTransferConflictClosingError` | `conflict_closing` | "One of these assessments is closing right now. Try again in a few minutes." + **Try again** (same URL; cookie kept) |
| GitHub sign-in failed | — (Better Auth `errorCallbackURL`) | `github_failed` | "GitHub sign-in didn't finish. Nothing was moved." |
| Anything else | — | `failed` | `AUTH_FALLBACK_ERROR_MESSAGE` |

**Why `conflict_closing` exists.** Invariant 5 forbids cancelling an `invited` assessment whose `expiresAt` has passed, and invariant 6 says only the expiry jobs write `expired`. Moving a conflicting copy without cancelling would break invariant 12. When A's copy is the one past its deadline, cancelling B's still-open copy would throw away the only live invitation. That leaves waiting for the expiry job, so the cookie is kept for exactly this outcome. One retryable state covers both sides, because the wait and the retry are the same.

- **When a retry succeeds.** The invitation expiry job writes `expired` at `expiresAt + ASSESSMENT_DEADLINE_GRACE_MS` (2 minutes) plus delivery delay. The deadline expiry job does the same at `dueAt + grace`, or at `submitRequestedAt + ASSESSMENT_SUBMIT_CLAIM_TTL_MS + grace` while a claim holds. Once the closing copy is `expired`, it no longer conflicts: B's copy moves intact, or, if B's copy was the expired one, it moves as a closed copy. If A's copy instead finalizes `submitted` during its claim, B's copy is cancelled as a true duplicate.
- **Late jobs.** Two minutes fits well inside the 15-minute token, but a claim hold can reach 17 minutes past `dueAt`, and a job delayed by an outage or an exhausted Inngest quota (`02`, Plan limits and cost) waits until `ops:send-deadline-jobs --stuck` runs. A retry after the token's 15 minutes reads `expired` (or `no_cookie` past the cookie's grace), and the candidate starts the transfer again from the invitation. Nothing moves in the meantime.

---

## Alias resolution at invite (extends `04`)

`04`'s guest creation step 3 (`findOrCreateInviteeUser`, which now also returns the resolution) becomes, on `normalizeEmailAddress(typedEmail)`:

```text
candidate_email_alias WHERE email = e      ─► user = alias.userId, resolution email_alias
user WHERE email = e                       ─► resolution email_user   (04)
neither                                    ─► internalAdapter.createUser ─► email_guest   (04)
```

The alias is checked first. An alias match resolves `email_alias` even when some other account also has `e` as its own `user.email` — for instance a later password or GitHub sign-up made after the alias existed. That later account never receives invitations sent to `e`; only the alias owner does.

`recipientEmail` is always the normalised typed address. The `04` transaction is unchanged except for one retry rule. If its insert fails with a foreign-key violation on `candidate_profile` or `user`, a transfer deleted the resolved guest between resolution and insert. The service then re-runs resolution once, which now finds the alias. The error code is `23503`, the precedent is `src/server/services/verification/store-claim-verdicts.ts`, and the check is extracted beside `isUniqueViolation` as `isForeignKeyViolation`.

### Prepare-and-send needs no second path

`04`'s prepare-and-send already separates the two addresses. This PR pins that separation as a rule and adds one adopt check:

- **Capture** calls `signInMagicLink({ email: owner.email })`. `owner` is read by joining `assessment_invitation → assessment → candidate_profile → user`. Magic-link verify looks the user up by that email (`plugins/magic-link/index.mjs`, `findUserByEmail`).
- **Send** addresses `assessment_invitation.recipientEmail`. It never uses the `email` that `sendMagicLink` received.
- **Adopt** (under the assessment lock) also requires the captured link's email to still equal the owner's `user.email`. A transfer that commits between capture and adopt changes the owner. The adopt then deletes the captured link and throws `InvitationLinkOwnerChangedError` (retriable, unlike an ineligible result), so the step retries and issues for A.

For `lead`, `email_user` and `email_guest` the two addresses are equal. For `email_alias`, and for any invitation moved by a transfer, they differ. Emails 1, 2 and the recovery path (`04`), and 3, 5 and 6 (`07`, through `adoptInvitationLink` or `confirmSignInLink`), all go through the same capture → lock-and-check → send, so none of them branches on resolution.

Visibility: `email_alias` is visible always (README table), because the alias was verified when it was created.

---

## Company timeline

`assessment_invitation.accountTransferredAt` is the only new fact. `08-assessment-progress.md`'s stage builder renders it as **Linked to an existing recruit-me account**, dated at that timestamp. For a copy cancelled by the transfer, the entries read "Linked…" and then "Cancelled", and A's open copy carries the progress from then on. Candidate names on company lists follow `user.name` through the profile join (`readAssessmentSummaries`), so they show A's name without any write. A bookmarked URL for a merged `L_B` becomes a lead-not-found. The assessment itself still opens from the brief and from `L_A`.

---

## State handling

### Writes

| Write | Guards | Transaction and lock order | After commit | Idempotency |
|---|---|---|---|---|
| `createAccountTransfer` insert | Signed in; B has no `account` or `member` rows | Single insert, no transaction (redeem re-checks everything) | Action sets the cookie | Each call is a new row; unused rows expire |
| `redeemAccountTransfer` | Token pending; A ≠ B; B guest and verified; **A's `emailVerified`** (retryable, cookie kept); A has GitHub; no closing conflict on either side, judged by `resolveAssessmentClock` at a `now` read after the locks (retryable, cookie kept) | `account_transfer` row → `user` B → both `candidate_profile` rows by id → B's `lead` rows by id → B's `assessment` rows by id → deletes of `verification` rows → `user` B delete. No in-transaction Inngest send: the transfer schedules no deadline | `assessment/invitation.closed` for each cancelled conflict via `sendAssessmentJobCancellations` (best effort, logged, never rethrown). No email, and no freeze (nothing of B's was ever accepted, so invariant 11 is untouched) | Single use: replay reads `used` (row survives B's delete because `fromUserId` has no FK). A lost close event costs a `Stale` wake |
| `requestAccountTransferVerificationLink` | Signed in; the address is the session user's `email`, never input | None of ours: `03`'s `requestSignInLink` (its Redis per-email limit, its direct send) | Email to A | Each call is a new link; `03`'s rate limit bounds them |
| `04` invite, alias branch | `04`'s guards | `04`'s transaction; FK violation ⇒ re-resolve once | `04`'s send | `04`'s |
| `04` adopt, owner-email check | `04`'s eligibility + link email = owner email | `04`'s assessment lock | Send | Mismatch → discard + `InvitationLinkOwnerChangedError` (retriable) → step retry |

**Why lock B's user row, then both profile rows, first.** A foreign-key insert takes `FOR KEY SHARE` on the referenced row, and `FOR UPDATE` conflicts with it. Locking these rows therefore serialises the transfer against:

- a new `account` or `session` for B (a GitHub link or password set in another tab),
- a `lead` or `assessment` insert for B (a new invite to B's email),
- a `lead` or `assessment` insert for A (a company adding A to a pipeline or sending A the same brief).

Whichever commits first, the other sees it. Reads after the locks run as new statements under READ COMMITTED, so they see rows committed while the transfer waited. The profile lock order is by id, and every other writer takes at most one of these rows, so there is no lock cycle.

### Races

| Race | Resolution |
|---|---|
| Two tabs redeem one token | Step 1's conditional update: the second waits on the row, re-checks `used_at IS NULL`, gets 0 rows ⇒ `used` |
| Transfer vs invitation expiry job | Both lock B's assessment row (the job through `lockAssessmentById`). Job first: B's copy is `expired`, closed, and moves. Transfer first: the move changes neither status nor `expiresAt`, so the job still matches the row, now owned by A; if it is still `invited` and past expiry, the job expires it, and `07`'s "Invitation expired" email goes to the invitation's recipient by `step.sendEvent` from the job's run. A conflicting copy past expiry but not yet expired ⇒ `conflict_closing`; retry after `expiresAt + 2 minutes` |
| Transfer vs A's conflicting copy closing | A's copy is read after A's profile lock, and the plan's `now` after every lock. Clock-closed but not yet `expired` (past `expiresAt`, past an enforced `dueAt`, or held by a live claim) ⇒ `conflict_closing`, nothing moves. Judged `OnTime` ⇒ B's copy is cancelled, and no expiry job can overtake that decision, because it writes no earlier than the deadline plus the grace. On retry: A's copy `expired` ⇒ B's copy moves intact; A's copy `submitted` ⇒ B's copy is cancelled |
| Transfer cancels a conflict vs its pending jobs | The expiry and reminder jobs are cancelled by the after-commit `invitation.closed`. A missed cancel wakes, finds `cancelled`, and returns `Stale` |
| Transfer vs company cancel | Both lock the assessment row. Cancel first: the copy is `cancelled` and moves. Transfer first: cancel finds the row (same `organizationId`) owned by A and cancels it, or gets `AssessmentInvalidTransitionError` if the transfer already cancelled it as a conflict |
| Transfer vs new invite to B's address, resolved to B before commit | The invite's lead/assessment insert waits on B's profile lock, then fails its FK once B is deleted ⇒ `04` re-resolves ⇒ `email_alias` to A. If the invite commits first, the transfer sees the new assessment and moves it |
| Transfer vs new invite to the alias after commit | Resolution finds the alias directly; `04`'s insert for A waits on nothing (the transfer is done) |
| Later sign-up (password or GitHub) claims an alias's address | The sign-up creates a new, unrelated user and never touches `candidate_email_alias`. `04`'s resolution still checks the alias before `user WHERE email = e`, so a subsequent invite to that address keeps resolving `email_alias` to A; the new account is never sent it |
| Transfer vs invite of the same brief to A | Serialised on A's profile. Invite first ⇒ the transfer cancels B's copy. Transfer first ⇒ the invite hits the partial unique index ⇒ `AssessmentAlreadyOpenError` |
| Transfer vs resend on a moved assessment | Adopt locks the assessment and compares link email with owner email ⇒ discard, `InvitationLinkOwnerChangedError`, retry for A |
| Redeem vs A verifying their email in another tab | A redeem that read `emailVerified = false` rolls back with the cookie kept; the verify link's return to `/assessments/transfer`, or **Try again**, redeems again and reads `true`. Verification only ever moves false → true, so a stale read can only refuse, never admit |
| Transfer vs B linking GitHub or setting a password in another tab | The account insert waits on B's user lock and fails its FK after the delete. Or it commits first and the transfer throws `not_guest` |

### Invariants

- **10** established: B is deleted in step 13 of the same transaction, after steps 8–10 move or merge every lead and assessment. `planAccountTransfer` returns an action for every source lead and assessment, or throws.
- **12** kept: the conflict cancel precedes the repoint, and A's profile lock keeps "A's open assessments" stable for the plan.
- **1** kept: the conflict cancel goes through `transitionAssessment` (link deleted), and moved `invited` copies have their link deleted and nulled.
- **5, 6** kept: the transfer never cancels a past-expiry invitation (its clock is read after the locks) and never writes `expired`.
- **9** kept:
  - An alias is created only for an A whose `emailVerified` is already true. Later alias links, which are issued for A's primary email and set `emailVerified`, therefore can never verify an unproven address and unlock `email_user` invitations to it.
  - Moved invitations keep `lead`, `email_user` or `email_guest` (visible, since A is verified), and new alias invitations are `email_alias` (always visible).
- **13, 14** kept: a move changes neither an assessment's status nor its `expiresAt` / `dueAt`, so every pending job still matches the row it was scheduled for; a copy the transfer cancels no longer matches, so its jobs return `Stale`. The transfer commits no new deadline, so it sends no job.

### Unit tests

`tests/unit/assessments/plan-account-transfer.test.ts`:

- A lead in a pipeline A is not in ⇒ move. A lead in a pipeline A is in ⇒ merge into `L_A`, with assessments targeting `L_A`.
- B `invited` + A open copy of the same brief ⇒ cancel, then repoint, the id is in `cancelIds`, and redirect maps to A's copy.
- B `declined` or `expired` with an A open copy ⇒ plain move (not open, no conflict, not in `cancelIds`).
- A conflicting B copy with `now ≥ expiresAt` ⇒ listed in `closingConflictIds`. `now` exactly at `expiresAt` counts as passed (README "Passed"); the planner decides through `resolveAssessmentClock`, never an inline comparison.
- A's conflicting copy `invited` past `expiresAt` ⇒ closing. A's copy `accepted` or `in_progress` past an enforced `dueAt` ⇒ closing, with or without a live submit claim. A's copy past an unenforced (legacy) `dueAt` ⇒ `OnTime`, so B's copy is cancelled.
- Retry after closing: A's copy now `expired` ⇒ B's copy moves intact (no cancel); A's copy now `submitted` ⇒ B's copy is cancelled.
- A non-conflicting B copy `invited` past `expiresAt` ⇒ plain move (its expiry job expires it as A's).
- A conflicting B copy not `invited` ⇒ throws.
- Every source lead and assessment gets exactly one action (invariant 10).
- After applying the plan to the input sets, no candidate profile has two open assessments of one brief (invariant 12).
- Alias emails are deduplicated, lowercased, and exclude A's primary email.
- Redirect resolution for all three rules, and for an id that is not B's.

`tests/unit/assessments/resolve-account-transfer-token-state.test.ts`: missing, used, expired at exactly `expiresAt`, pending.

The A-verified guard is one column read inside the service, so it has no pure helper. It is covered by Verification 15. Which outcomes keep the cookie is the constant `ACCOUNT_TRANSFER_COOKIE_KEPT_OUTCOMES`, not logic.

---

## Schema changes

```ts
export const assessmentInvitationResolutionEnum = pgEnum(
  "assessment_invitation_resolution",
  ["lead", "email_user", "email_guest", "email_alias"],
);

// assessment_invitation gains:
//   Set when a duplicate-account transfer moved this invitation's assessment to another user.
    accountTransferredAt: timestamp("account_transferred_at"),

// A verified address of a user other than its primary email. An alias email is
// never also a user.email: it is created in the commit that deletes that user.
export const candidateEmailAlias = pgTable(
  "candidate_email_alias",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    email: text("email").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    verifiedAt: timestamp("verified_at").notNull(),
    sourceAssessmentId: text("source_assessment_id").references(
      () => assessment.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("candidate_email_alias_user_idx").on(table.userId)],
);

// fromUserId has no foreign key on purpose: the row must outlive the guest it
// names so a replayed token reads as used rather than missing.
export const accountTransfer = pgTable(
  "account_transfer",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    tokenHash: text("token_hash").notNull().unique(),
    fromUserId: text("from_user_id").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    usedAt: timestamp("used_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("account_transfer_from_user_idx").on(table.fromUserId)],
);
```

TS mirror: `AssessmentInvitationResolution.EmailAlias = "email_alias"` in `src/lib/enums/assessments.ts`, in the same change.

What deleting B cascades, which is why B goes last:

| From | Cascades to |
|---|---|
| `user` B | `session`, `account` (none, guarded), `member` (none, guarded), `invitation.inviterId`, `call_participant`, `assessment_human_review.reviewerUserId` (none for a non-member), `candidate_email_alias.userId`, `candidate_profile` |
| `candidate_profile` B | **`lead`**, **`assessment`**, `github_account` (none for a guest), `candidate_agent_credential`, `resume` (→ experience, skills, education, projects, certifications, links), `resume_revision`, `profile_claim` (→ `claim_evidence`), `profile_chunk`; `github_import_item.candidateProfileId` set null |
| `lead` | **`lead_note`**, **`lead_stage_transition`**, **`call`** (→ `call_participant`), **`assessment`** |
| `assessment` | `assessment_invitation`, `assessment_repository`, sandboxes, worktrees, session events, agent sessions, prompts, metrics, human reviews (none exist before Accept) |

The bold rows are the ones this PR moves before the delete.

> After editing `schema.ts`, merge `origin/main`, then run `bun run db:generate` and `bun run db:migrate`.

---

## UI

```text
src/app/assessments/transfer/route.ts                                   redeem + redirect
src/app/dashboard/(shell)/assessments/
├── page.tsx                                                            passes `transfer` param
├── components/candidate-assessments-panel.tsx                          outcome banner (Alert)
└── [assessmentId]/
    ├── page.tsx                                                        passes `error`, `transfer` params
    └── components/account-transfer-prompt.tsx                          copy + button: action, then signIn.social
```

- The prompt renders only in `05`'s `connect_github` view when `error = account_already_linked_to_different_user`. The button has a Phosphor `GithubLogo`, `cursor-pointer`, a spinner while redirecting, and an inline error on action failure (nothing is started).
- The banner reads `ACCOUNT_TRANSFER_OUTCOME_MESSAGES[outcome]`. `linked` is a success Alert on the assessment page: "This assessment is now on your recruit-me account." `conflict_closing` adds a **Try again** link to `AppRoute.AssessmentTransfer` with the same `assessment` param, whichever side of the conflict is closing.
- `target_email_unverified` shows the signed-in user's email (read on the server, not from the URL) and two controls:
  - **Verify your email**: a client button calling `requestAccountTransferVerificationLink`. On `ok` it swaps to "Check *a@example.com* for a sign-in link. It brings you back here to finish." On error it shows `03`'s rate-limit message inline.
  - **Try again**: the same link as for `conflict_closing`.

  Both have `cursor-pointer`. The button's component is `account-transfer-verify-email.tsx` beside the panel.
- Nothing optimistic: the flow leaves the page.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `candidate_email_alias`, `account_transfer`; `assessment_invitation.accountTransferredAt`; `email_alias` enum value |
| `src/server/db/types.ts` | `CandidateEmailAlias`, `AccountTransfer` row types |
| `src/lib/enums/assessments.ts` | `AssessmentInvitationResolution.EmailAlias`; `AccountTransferOutcome`; `AccountTransferTokenState` |
| `src/lib/enums/routes.ts` | `AssessmentTransfer = "/assessments/transfer"` |
| `src/lib/errors/assessments.ts` | `AccountTransferTokenInvalidError`, `…TokenExpiredError`, `…TokenUsedError`, `…SameUserError`, `…SourceNotGuestError`, `…TargetEmailUnverifiedError`, `…TargetNotReadyError`, `…ConflictClosingError`; `InvitationLinkOwnerChangedError` (retriable in `04`'s `to-inngest-error.ts`) |
| `src/lib/constants/assessments.ts` | `ACCOUNT_TRANSFER_TTL_SECONDS`, `ACCOUNT_TRANSFER_COOKIE_GRACE_SECONDS`, `ACCOUNT_TRANSFER_COOKIE`, `ACCOUNT_TRANSFER_PARAM`, `ACCOUNT_TRANSFER_OUTCOME_MESSAGES`, `ACCOUNT_TRANSFER_COOKIE_KEPT_OUTCOMES` |
| `src/lib/types/assessments.ts` | `AccountTransferPlan` (with `cancelIds`, `closingConflictIds`), `PlanAccountTransferInput` (target open assessments carry `02`'s `AssessmentClockInput` facts), `AccountTransferResult` |
| `src/lib/schemas.ts` | `startAccountTransferSchema`, `accountTransferCallbackSchema` |
| `src/lib/helpers/assessments/plan-account-transfer.ts` | **new**, pure |
| `src/lib/helpers/assessments/resolve-account-transfer-token-state.ts` | **new**, pure |
| `src/server/lib/crypto/hash-opaque-token.ts` | **new**: `generateOpaqueToken`, `hashOpaqueToken` (sha256 hex) |
| `src/server/services/assessments/create-account-transfer.ts` | **new** |
| `src/server/services/assessments/redeem-account-transfer.ts` | **new**: reads the clock after the locks; sends `invitation.closed` for cancelled conflicts after commit |
| `src/server/services/organizations/helpers.ts` | `isForeignKeyViolation` beside `isUniqueViolation` |
| `04`'s invite service (`04-invite-by-email.md`) | alias branch; FK-violation re-resolve |
| `04`'s prepare-and-send step (`04-invite-by-email.md`) | adopt requires link email = owner `user.email`, else throws the retriable `InvitationLinkOwnerChangedError` |
| `src/app/dashboard/actions.ts` | `startAccountTransfer`; `requestAccountTransferVerificationLink` (calls `03`'s `requestSignInLink`) |
| `src/app/dashboard/(shell)/assessments/components/account-transfer-verify-email.tsx` | **new**: Verify your email button |
| `src/app/assessments/transfer/route.ts` | **new** |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/account-transfer-prompt.tsx` | **new** |
| `05`'s `github-account-conflict-notice.tsx` (`05-github-gate-and-password.md`) | render the prompt for a guest; props gain the guest flag and invited address |
| `src/app/dashboard/(shell)/assessments/page.tsx`, `components/candidate-assessments-panel.tsx`, `[assessmentId]/page.tsx` | outcome param → banner |
| `tests/unit/assessments/plan-account-transfer.test.ts`, `resolve-account-transfer-token-state.test.ts` | **new** |

---

## Key decisions

**One transaction, B deleted last, through Drizzle.** Invariant 10 means the delete must commit with the moves. Better Auth's adapter can't join our transaction, so the delete is ours. Cascades cover everything `internalAdapter.deleteUser` would do.

**Lock B's user row and both profile rows before reading anything.** FK inserts take key-share locks, so these locks fence off every concurrent writer that could add a lead, assessment, account or session for either person. That makes the plan a pure function of what was read.

**A pure planner.** Move-versus-merge, cancel-versus-repoint, alias emails and redirect are decided by `planAccountTransfer` over plain rows. The service only locks, reads and applies. Invariants 10 and 12 become unit tests.

**Merge keeps `L_A`'s stage, status and history; notes and calls move.** See "Leads: move or merge".

**The cancelled copy is kept, owned by A.** The company sent it and should still see it. Leaving it on B would cascade it away.

**Links issued for B are deleted.** B's email stops being a user in this commit, and a link for it is either dead or (without Open question 2) a link into whoever registers it next.

**A's own email must be verified before an alias attaches.** Alias links verify A's primary email as a side effect of Better Auth's magic-link verify. Requiring it to be proven first closes the path by which a squatted address could become verified and expose `email_user` invitations (invariant 9). The failure is retryable, with a one-click link from `03` that returns to redeem, so a legitimate but unverified A loses nothing.

**Retryable `conflict_closing` instead of cancelling a past-expiry invitation, or cancelling B's copy for a copy of A's the clock has closed.** It keeps invariants 5, 6 and 12 with no exception and never discards the candidate's only live invitation, at the cost of a rare "try again in a few minutes". One state covers both sides because the wait (the expiry job) and the retry are the same.

**The plan's clock is read after the locks, and close events go out after commit.** A lock wait can't turn a closed conflict into a cancel, and cancelling a copy saves its pending job runs the same way `cancelAssessment` does, without making the transfer depend on Inngest.

**A must already have a GitHub account, and B must have no workspace memberships.** Both guards sit inside the transaction (and the second also at transfer start) at no extra cost. Requiring A's GitHub account confirms the identity that reported the conflict; refusing when B has a `member` row stops the transfer from silently cascading away an accepted organization invitation.

**Cookie outlives the token by a grace period.** `ACCOUNT_TRANSFER_COOKIE_GRACE_SECONDS` (300) is added to the cookie's `maxAge` so a return after the token's 15 minutes but within the grace still finds the cookie and reads `expired` instead of `no_cookie`.

**`account_transfer.fromUserId` without a foreign key.** A cascade would delete the token with B, and `usedAt` would never be observable.

**Route handler, not page.** Deleting the cookie is a response side effect (`api/github/setup/route.ts` precedent).

---

## Rejected alternatives

- **Auto-merge on the GitHub conflict.** The link callback proves only the GitHub account; without a second sign-in there is no proof of A in this browser.
- **Carrying the token in the OAuth `callbackURL`.** URLs land in history, logs and referrers; the cookie is httpOnly and path-scoped.
- **Merging A into B (keep the guest).** A has GitHub, maybe a password, a profile and other workspaces' leads; B has one invitation. Moving the smaller side touches fewer rows and keeps A's sessions valid.
- **Moving B's stage transitions into `L_A`.** Double "Created" entries and a wrong days-in-stage (above).
- **Writing `expired` or cancelling a past-expiry invitation during transfer.** Breaks invariants 6 or 5.
- **Cancelling B's copy whenever A has an open copy, even one past its deadline.** A's copy is closed by the clock and will be `expired` within minutes, so the candidate would lose the one invitation still open. Waiting for the job and retrying moves B's copy intact.
- **Sending `invitation.closed` inside the transfer transaction.** A failed cancel would roll back the whole transfer for a cost saving (`02`, Cancelling pending runs).
- **Retrying the whole transaction on unique violations.** Not needed once A's profile is locked: no concurrent insert for A can land mid-transfer.
- **Changing `resolution` to `email_alias` on transferred invitations.** Resolution records how the recipient became a user when the invitation was sent; `accountTransferredAt` records the transfer.

---

## Verification

1. `bun run check` passes. `db:generate` emits two tables, one column, and one enum value.
2. Unit tests above pass.
3. As A: sign up with GitHub. As a company: invite `x@example.com` (a new address) to brief K. Open the link (signed in as guest B), click Connect GitHub, and authorize A's GitHub account. The conflict message and **Sign in with GitHub to move this assessment** appear.
4. Click it. Confirm an `account_transfer` row holds a hash (not the cookie value), and the `account_transfer` cookie is httpOnly, Lax, path `/assessments/transfer`, and expires in 15 minutes. After GitHub, you land on `/dashboard/assessments/<id>?transfer=linked` signed in as A, in `ready_to_accept`.
5. DB: the assessment and lead belong to A's profile. `accountTransferredAt` is set, `currentLinkIdentifier` is null, and its `verification` row is gone. A `candidate_email_alias` row exists for `x@example.com` pointing at A. Rows for user B, B's profile and B's sessions are gone.
6. Reload `/assessments/transfer` (cookie gone) ⇒ `no_cookie` banner. Replay the old cookie value by hand ⇒ `used`.
7. Merge: A already a lead in pipeline P with a note, B's lead in P has a note and a scheduled call. After transfer, one lead remains in P with both notes and the call. `L_A`'s stage and status are unchanged, and its timeline shows one "Created".
8. Conflict: A has K open. B is invited to K via another pipeline. After transfer, B's copy is `cancelled`, owned by A, with `accountTransferredAt` set, and the redirect goes to A's copy. Only one open K exists for A. The Inngest dev server shows `assessment/invitation.closed` for B's copy, and its pending invitation expiry run shows Cancelled (or, with the send blocked in a dev build, wakes later and returns `Stale`). A moved, non-conflicting `invited` copy's expiry run is still scheduled with its original `deadlineAt`.
9. Company sends K2 to `x@example.com` ⇒ resolution `email_alias`, assessment on A. The email arrives at `x@example.com`, and its link signs in as A.
10. Expired token: set `expiresAt` in the past before returning from GitHub ⇒ `expired`, nothing moved, B still exists.
11. Same user: start the transfer, then authorize a GitHub account with no recruit-me user whose email is B's ⇒ Better Auth links it to B ⇒ `same_user`, nothing moved.
12. Not a guest: start the transfer, set a password on B in another tab (`05`), then finish ⇒ `not_guest`.
13. Closing, B's side. Following `02`'s Verification, Manual deadline tests, set the conflicting B copy's `expires_at` to a whole-second instant just past (hand edits orphan its pending job), then run `bun run ops:send-deadline-jobs --assessment=<id>`. Before `expires_at + 2 minutes`, finish the transfer ⇒ `conflict_closing`, cookie kept, nothing moved. After the invitation expiry job runs, click **Try again** ⇒ linked, with B's copy `expired` and moved to A, and no `invitation.closed` sent (nothing was cancelled).
14. Two tabs: open the same `/assessments/transfer` URL in two tabs at once ⇒ one `linked`, one `used`.
15. Unverified A: set A's `email_verified = false` and run steps 3–4.
    - The redirect is to `?transfer=target_email_unverified`, the cookie is still present, nothing moved, and the token's `usedAt` is null.
    - Click **Verify your email** ⇒ an email arrives at A's own address (never at B's, or an address from the URL).
    - Click its link ⇒ `email_verified = true`, you land on `/assessments/transfer`, and the transfer completes with `?transfer=linked`.
    - Repeat, but let 15 minutes pass before clicking (still within the cookie's 5-minute grace) ⇒ `expired`.
    - Repeat again, but wait past the grace (more than 20 minutes) before clicking ⇒ the cookie itself is gone ⇒ `no_cookie`.
16. Target not ready: start the transfer, then before finishing GitHub OAuth swap the session to a signed-in user with no `github` account and open `/assessments/transfer` with the transfer cookie still set ⇒ `target_not_ready`, nothing moved.
17. Guest with a membership: accept an organization invitation while signed in as guest B (so B gets a `member` row), then call `startAccountTransfer` ⇒ `not_guest`, no cookie is set.
18. Alias checked first: after a transfer creates the alias for `x@example.com` pointing at A, sign up with a password using `x@example.com` (creating user C). Send a new invitation to `x@example.com` ⇒ resolution `email_alias`, the assessment lands on A, and C never receives it.
19. Closing, A's side. A has K `in_progress`; B is invited to K through another pipeline. Following `02`'s Verification, Manual deadline tests, set A's copy `due_at` to a whole-second instant just past and run `bun run ops:send-deadline-jobs --assessment=<A's id>`.
    - Finish the transfer before the deadline expiry job runs ⇒ `conflict_closing`, cookie kept, B's copy still `invited` and on B.
    - After the job writes A's copy `expired`, click **Try again** ⇒ linked, B's copy moved to A **intact** (`invited`, not cancelled), and the redirect goes to it.
    - Repeat with a live submit claim on A's copy (`02`'s scenario S2): `conflict_closing` holds through the claim; when A's copy finalizes `submitted`, **Try again** cancels B's copy and redirects to A's.
    - Repeat with A's copy `invited` past its `expires_at`: same `conflict_closing`, then an intact move after the invitation expiry job.

---

## Open questions

1. **Merging into a rejected or withdrawn `L_A`.** The moved assessment shows on a closed lead. **Proposed default:** leave `L_A`'s status alone; the company sees the assessment and can reopen the lead.
2. **Password or GitHub sign-up with an alias email.** Actual behaviour: `user.email` is unique but knows nothing of aliases. Once B is deleted, `/sign-up/email` with `x@example.com` creates a new unverified user C, and GitHub sign-up whose primary email is `x@example.com` does the same. Since `04`'s resolution checks the alias before `user WHERE email = e`, invitations to `x@example.com` still resolve `email_alias` and land on A; C is an inert, unverified duplicate that never receives them. **Proposed default:** don't block sign-up in v1. A Better Auth `user.create.before` hook in `src/server/auth-hooks.ts` rejecting emails that match a `candidate_email_alias` row remains optional cleanup, not a correctness requirement.
3. **"Email me a sign-in link" with an alias address.** Today `03`'s `requestSignInLink` finds no user for it and silently sends nothing. **Proposed default:** `03`'s `requestSignInLink` resolves the alias and runs the same capture → send path, issuing for A's primary email and delivering to the typed alias. Delivery to that address is safe because it is verified as A's.
4. **B's non-assessment data.** A guest can upload a resume before connecting GitHub; the profile cascade deletes the rows and orphans the Storage object. **Proposed default:** the prompt says "anything else added to this guest account is removed", and the redeem service returns B's resume storage paths for the route to delete after commit (best effort).
5. **Offer the transfer from `/dashboard/github` too.** A guest can hit the same conflict there. **Proposed default:** no; guests arrive through an assessment, and the prompt needs an assessment to land on.
