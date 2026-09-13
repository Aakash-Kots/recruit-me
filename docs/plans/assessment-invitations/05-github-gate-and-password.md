# 05 — GitHub Gate and Optional Password

## Goal

Replace the pre-accept screen's single "Link GitHub" branch with a checklist that runs on the assessment page itself: **connect GitHub → wait for the import → accept**. Connecting happens in place (link mode, back to the same page), the importing step refreshes itself until the `github_account` row appears, and a stalled import gets a way out instead of a spinner that never ends. `GithubReadiness` and the three pre-accept views of `resolveCandidateAssessmentView` land here.

Alongside it, a non-blocking **set a password** prompt for candidates who have no `credential` account, so losing the session never strands a guest.

This PR adds no schema. Accept's server-side `github_account` check is unchanged and stays the only guard.

## Depends on

`04-invite-by-email.md` (guests exist and land on `/dashboard/assessments/[id]` through the invitation link; `verify_email` in the resolver). Through it, `02-invitation-record-and-deadlines.md` (`resolveCandidateAssessmentView` and its input `CandidateAssessmentViewInput`, `CandidateAssessmentView` including `invitation_closed` and `submission_pending`, `resolveAssessmentClock`, `loadCandidateAssessment`'s `view` / `nextViewChangeAt` / `displayTimeZone`, and `RefreshAtInstant`) and `03-magic-link-sign-in.md` (`callbackURL` carried through the GitHub button callers). Existing: `acceptAssessment` (`src/server/services/assessments/accept-assessment.ts`), `requestGithubAccountIngestion` and the `account` hooks (`src/server/auth-hooks.ts`), `ingestGithubAccountFunction` (`workers/workflows/github/ingest-account.ts`), `GithubAuthButton` (`src/shared-components/github-auth-button.tsx`), `resolveOAuthErrorMessage`, `AssessmentAcceptance` and `CandidateAssessmentPanel` (`src/app/dashboard/(shell)/assessments/[assessmentId]/components/`), `createAuthenticatedAction`, and the `translateInvitationError` precedent for Better Auth `APIError`s (`src/server/services/organizations/helpers.ts`).

---

## What the code does today

Read from the repo; the design below rests on each line.

| Fact | Where |
|---|---|
| Linking GitHub runs `internalAdapter.createAccount` (first link) or `updateAccount` (relink), both through database hooks | `better-auth/dist/api/routes/callback.mjs:107-127` |
| `accountLinking.allowDifferentEmails: true`, so a guest can link a GitHub account whose email differs | `src/server/auth-config.ts:45-49` |
| A GitHub account already owned by another user redirects to `errorCallbackURL?error=account_already_linked_to_different_user` | `callback.mjs:109` |
| `account.create.after` / `update.after` enqueue ingestion for `providerId = github`, swallowing (and logging) a failed send | `src/server/auth-hooks.ts:27-40` |
| The ingest event id is `github-ingest-<profileId>-<YYYY-MM-DD>`: a relink or sign-in on the same day enqueues nothing new | `src/server/services/github/request-account-ingestion.ts:25-31` |
| The `github_account` row is written by the **first** step, `start-sync`, after the token is validated and the viewer read — seconds after linking, not after the whole import | `workers/activities/github/start-sync.ts:66-71`, `upsert-github-account.ts` |
| If `start-sync` fails for good (revoked token → `NonRetriableError`; transient errors after `GITHUB_INGEST_RETRIES`; a `github_user_database_id` unique collision), `onFailure` runs `setGithubSyncStatus(..., expectedCurrentStatus: syncing)`, which matches **no row** — nothing records the failure | `ingest-account.ts:36-49`, `set-github-sync-status.ts:41-48` |
| A later-step failure leaves the row with `syncStatus = failed`; the row still exists | same |
| Accept and provisioning read only `github_account` (`id`, `login`) — never `syncStatus` | `accept-assessment.ts:60-65`, `load-provisioning-context.ts:79-84` |
| Better Auth's schema gives `account.updatedAt` an `onUpdate`, so it moves on every relink and every GitHub sign-in | `@better-auth/core/dist/db/get-tables.mjs:211-215` |
| `setPassword` has no path, uses `sensitiveSessionMiddleware` (real session, no cookie cache, no freshness check), enforces `minPasswordLength`/`maxPasswordLength`, then `findAccounts` → `linkAccount({ providerId: "credential" })`; an existing credential throws `BAD_REQUEST "user already has a password"` | `better-auth/dist/api/routes/update-user.mjs:189-218`, `api/routes/session.mjs:273-277` |
| Better Auth's defaults are 8 / 128; `signUpSchema` repeats them as literals | `src/lib/schemas.ts:157-162` |

**The gap.** A candidate whose `start-sync` never succeeds has a GitHub `account` row and no `github_account` row forever, and a same-day reconnect enqueues nothing. Without a fix they sit on "importing" until the invitation expires. See [Importing, and when it stalls](#importing-and-when-it-stalls).

---

## GithubReadiness

TS-only, derived, like `GithubLinkState` (no `pgEnum`):

```ts
// Derived at read time from the account and github_account rows, never stored.
/** How far a candidate is from having a GitHub login an assessment can be provisioned for. */
export enum GithubReadiness {
  NotConnected = "not_connected",
  Importing = "importing",
  Ready = "ready",
}
```

`findGithubReadinessFacts({ userId, candidateProfileId, database })` (`src/server/services/github/`) reads two facts:

```ts
/** The two timestamps GitHub readiness is derived from. */
export type GithubReadinessFacts = {
  /** Latest `account.updatedAt` among the user's GitHub accounts; null when none. */
  githubLinkRefreshedAt: Date | null;
  /** `github_account.createdAt` for the profile; null until start-sync writes it. */
  githubImportedAt: Date | null;
};
```

`resolveGithubReadiness(facts)` (`src/lib/helpers/github/resolve-github-readiness.ts`, pure):

| `githubImportedAt` | `githubLinkRefreshedAt` | Readiness |
|---|---|---|
| set | any | `ready` |
| null | set | `importing` |
| null | null | `not_connected` |

**`ready` is exactly "a `github_account` row exists"**, the same predicate Accept checks inside its transaction. That is deliberate: the UI can never offer Accept when the service refuses it, and never hides it when the service allows it. The one odd case follows: a `github_account` row with no GitHub `account` (GitHub unlinked after a password was set) reads `ready`. Provisioning needs only `login`, so it works.

`candidateProfileId` is the **assessment's** profile, the one Accept checks; visibility (`04`) guarantees it is the signed-in user's.

`syncStatus` is not an input. Accept needs a login, not a finished import; a candidate whose repository sync later fails is still ready.

### Importing, and when it stalls

`isGithubImportStalled({ githubLinkRefreshedAt, now })` (pure) is true when `now − githubLinkRefreshedAt ≥ GITHUB_IMPORT_STALLED_AFTER_MS`. It is a **sub-state of the `github_importing` view**, not a fourth readiness value (the README fixes three). The code records no failure, so elapsed time is the only honest signal. The copy says "taking longer than expected", not "failed".

A stalled importing step offers two actions:

1. **Try again** → `retryGithubImport` action → `retryGithubImport({ userId, now })` service:
   - `ensureCandidateProfile`, then read facts and resolve readiness.
   - `not_connected` → `GithubAccountNotLinkedError`. `ready` → return (nothing to do). `importing` but not stalled → return.
   - Stalled → `inngest.send({ id: "github-ingest-<profileId>-retry-<floor(now / GITHUB_IMPORT_RETRY_WINDOW_MS)>", name: INNGEST_EVENT_GITHUB_ACCOUNT_INGEST, data: { candidateProfileId } })`.

   The windowed id caps retries at about one per window whoever clicks; the function's `singleton: skip` absorbs a click while a slow run (a rate-limit `RetryAfterError`, say) is still going. The day-keyed id in `requestGithubAccountIngestion` is untouched.
2. **Reconnect GitHub** → the same link-mode button. It refreshes a revoked token (`updateAccount`) and resets the stall clock. A same-day reconnect enqueues nothing through the hook, which is why **Try again** exists.

Permanent causes that neither fixes (a `github_user_database_id` already held by another profile) get the stall copy's last line: connect a different GitHub account, or ask the company to resend to the email of the account that already owns this GitHub. See Open questions.

---

## The candidate view

`05` replaces `02`'s single invited-and-open value, `CandidateAssessmentView.AwaitingAcceptance`, with three, fed by `githubReadiness`. `AwaitingAcceptance` is deleted from the enum along with its test cases, so no dead member survives. The three new members take its place in the enum, after `InvitationClosed`, so the enum reads in the README table's order. Rows are evaluated top to bottom. `invitation_closed` comes before `verify_email` because `verify_email` shows only while `invited` and the clock is `OnTime` (`02`, Candidate view); both come before every readiness row:

```text
invited:
  invitation && now ≥ invitation.expiresAt          → invitation_closed     (02, unchanged)
  resolution email_user and !emailVerified          → verify_email          (04; only while the clock is OnTime)
  githubReadiness = not_connected                   → connect_github        new
  githubReadiness = importing                       → github_importing      new
  githubReadiness = ready                           → ready_to_accept       new
```

A legacy assessment (no invitation row) has no expiry and falls straight to the readiness rows. Every other status resolves as in `02` and ignores readiness, including `submission_pending` (`in_progress` past `dueAt` with a live submit claim).

**Resolver input.** `02` defines the extension point `CandidateAssessmentViewInput = AssessmentClockInput & { … }` (`02`, Candidate view), and `04` adds `user { emailVerified }` and `resolution`. `05` adds two fields:

```ts
/** What the candidate view resolves from: 02's clock input plus 04's and 05's facts. */
export type CandidateAssessmentViewInput = AssessmentClockInput & {
  user: CandidateViewUser;                           // 04: { emailVerified }, named in 04
  resolution: AssessmentInvitationResolution | null; // 04
  githubReadiness: GithubReadiness;                  // 05
  isStalled: boolean;                                // 05: sub-state of github_importing
};
```

`AssessmentClockInput.assessment` is `02`'s `AssessmentLifecycleFacts`, which already carries `submitRequestedAt`; `05` adds nothing there. `isStalled` does not change the view value; it travels with it so the importing step renders from the same resolution.

**Resolved in the loader.** `loadCandidateAssessment` (`02` adds `view` and `nextViewChangeAt` to `AssessmentCandidateDetail`) reads the readiness facts, derives `githubReadiness` and `isStalled` with the same `now` it passes to `resolveCandidateAssessmentView` and `resolveNextViewChangeAt`, and returns `githubReadiness`, `githubLinkRefreshedAt`, `githubLogin` and `isStalled` in place of `hasLinkedGithub: boolean`. `CandidateAssessmentPanel` resolves nothing: it keeps switching on `detail.view` (`02`, UI) and renders `AssessmentAcceptance` for the three pre-accept values.

---

## Acceptance checklist

```text
 connect_github                    github_importing                        ready_to_accept
 ──────────────                    ────────────────                        ───────────────
 ● Connect GitHub   [button]       ✓ Connect GitHub                        ✓ Connect GitHub
 ○ Import your account             ◌ Importing your account…               ✓ GitHub ready (@login)
 ○ Accept                            (stalled: Try again · Reconnect)      ● Accept
 [error notice if ?error=]         router.refresh() every N s              [ack checkbox] [Accept] [Decline]
 Accept disabled · Decline         Accept disabled · Decline
```

The brief, the AI note, the disclosure and the workbench alert render above the checklist in all three views, **as today**. The acknowledgement checkbox is live in all three. Accept is enabled only when `view === ready_to_accept && isAcknowledged && !isSubmitting`. `AssessmentAcceptance` stays mounted across `router.refresh()`, so a box ticked while importing is still ticked when the view turns ready. Decline is available in every pre-accept view.

`AcceptanceChecklist` is the candidate's whole checklist (README "Progress view split"): **Connect GitHub → Accept → Submit, with the due time**. Importing shows as the in-progress state of the Connect step. The same component is mounted at the top of `AssessmentProgress`, which renders `provisioning`, `in_progress`, `submission_pending`, `submitted` and `completed` (`02`, UI). Its step states are a pure, exhaustive mapping from `CandidateAssessmentView` (`resolveAcceptanceChecklistSteps`, `src/lib/helpers/assessments/resolve-acceptance-checklist-steps.ts`), so it adds no derivation of its own:

| View | Connect | Accept | Submit | Due line |
|---|---|---|---|---|
| `connect_github` | current | upcoming | upcoming | "Due …" when pinned |
| `github_importing` | current (importing) | upcoming | upcoming | "Due …" when pinned |
| `ready_to_accept` | done | current | upcoming | "Due …" when pinned |
| `provisioning`, `in_progress` | done | done | current | "Due {dueAt}" |
| `submission_pending` | done | done | current | "Due {dueAt} (passed). We received your submission at {submitRequestedAt}; finish by {nextViewChangeAt}." |
| `submitted`, `completed` | done | done | done | none |

Every other view (`verify_email`, `invitation_closed`, `deadline_passed`, `declined`, `cancelled`) renders no checklist. Times use `formatDateTime(…, detail.displayTimeZone)`, as `02`'s lines do.

**Connect.** `GithubAuthButton` in `GithubAuthMode.Link`, with `callbackUrl` and `errorCallbackUrl` both set to `buildCandidateAssessmentRoute({ assessmentId })`. Better Auth appends `?error=` itself (`callback.mjs:58-64`), and building the URL fresh means a retry after a failure never stacks two `error` params. The hook enqueues ingestion before the callback redirects, so the page usually loads straight into `github_importing`.

**Error notice.** `page.tsx` passes `searchParams.error` down. In `connect_github` only, `GithubConnectErrorNotice` renders:

- `error === OAuthCallbackError.AccountAlreadyLinked` → `GithubAccountConflictNotice` (own file, props `{ assessmentId }`): "That GitHub account already belongs to another recruit-me account, so it can't be connected here too. Connect a different GitHub account, or ask the company to send the invitation to the email you use on that account." `06-duplicate-account-transfer.md` adds **Sign in with GitHub to move this assessment** inside this component, extending its props with what the prompt needs (whether the viewer is a guest, the invited address).
- any other code → `resolveOAuthErrorMessage(error)` in a destructive `Alert`.

Once the view leaves `connect_github`, the stale `?error=` is ignored.

**Importing.** `GithubImportingStep` (client) runs the one effect this PR adds. It syncs with a timer, a real external system:

```ts
useEffect(() => {
  if (hasStoppedRefreshing) return;
  const startedAt = Date.now();
  const timer = setInterval(() => {
    if (Date.now() - startedAt >= GITHUB_IMPORT_REFRESH_MAX_DURATION_MS) {
      setHasStoppedRefreshing(true);
      return;
    }
    router.refresh();
  }, GITHUB_IMPORT_REFRESH_INTERVAL_MS);
  return () => clearInterval(timer);
}, [router, hasStoppedRefreshing]);
```

It stops in three ways. When the view changes, the step unmounts and the cleanup clears the timer. When the cap passes, the step shows **Check again**, which calls `router.refresh()` and restarts the loop. And when the tab leaves the page. `isStalled` arrives as a prop, computed by the loader from `githubLinkRefreshedAt` with the same `now` as the view, so the clock is the server's and not the browser's.

**Refreshing at the invitation expiry.** This timer is not the only refresher. `02`'s `<RefreshAtInstant instant={detail.nextViewChangeAt} />` stays mounted on `CandidateAssessmentPanel` for every view, and while `invited` with an open invitation `resolveNextViewChangeAt` returns `expiresAt` whatever the readiness. So `ready_to_accept`, `connect_github` and a stopped importing step all turn `invitation_closed` at `expiresAt` without a timer of their own. The two can both call `router.refresh()`; each refresh just re-runs the loader. It picks between the spinner copy and the stall copy with its two actions. **Try again** follows the `RetryProvisioningButton` pattern, then shows "Retrying…" until the next refresh changes the view.

**Ready.** A check with `@login` from the `github_account` row (read with the facts), then the existing acknowledgement, Accept and Decline. On `AssessmentGithubNotLinkedError` (unreachable in practice, since the row is never deleted short of a profile cascade), Accept shows the message and refreshes.

**Expiry lines and errors kept from `02`.** The rewrite keeps `02`'s lines (`02`, UI, `AwaitingAcceptance` row) in all three pre-accept views: "Invitation expires {expiresAt}" and, when pinned, "Due {dueAt}", both formatted in `detail.displayTimeZone`. Accept and Decline are judged at `requestedAt` (`02`, Candidate decisions are judged at receipt), so a click received at or after `expiresAt` (a tab whose refresh hasn't fired yet, or a slow network) returns `AssessmentInvitationExpiredError`. Both buttons show that message and call `router.refresh()`, which lands on `invitation_closed`.

---

## Optional password

**Where.** On the candidate assessment page only, as a compact card **below** everything else. It shows for the views `connect_github`, `github_importing`, `ready_to_accept`, `provisioning` and `in_progress`: the stretch during which the candidate will come back. It does not show for `submission_pending`: that window lasts at most `ASSESSMENT_SUBMIT_CLAIM_TTL_MS` (15 minutes) past the deadline, and the page's only job then is finishing the submit. Below the page's actions it can never sit between the candidate and Accept, Submit or Open workbench. Not on the dashboard profile page: a guest's whole experience is the assessment page, and one place avoids a second prompt to dismiss. Not in the shell layout, which would repeat it on every tab.

**Who.** `shouldShowPasswordPrompt({ view, hasCredentialAccount, dismissedForUserId, userId })` (pure) is true when the view is in `PASSWORD_PROMPT_VIEWS`, there is no credential account, and the dismissal cookie does not name this user. `hasCredentialAccount({ userId })` (`src/server/services/auth-accounts/`) is an `EXISTS` over `account` where `providerId = 'credential'`. That covers guests (no rows) and GitHub-only users alike.

**Copy.** "Set a password so you can sign back in with **{user.email}** if you lose this session. Optional." The email shown is `user.email`, the address sign-in actually uses. After an alias transfer (`06`) that is not the invited address.

**Set.** `SetPasswordPrompt` (client) holds a password `Input` with a show toggle and Save. It validates with `setPasswordSchema` on the client, then calls `setAccountPassword`:

```ts
/** Add a password to an account that signs in only by link or GitHub. */
export const setAccountPassword = createAuthenticatedAction({
  schema: setPasswordSchema,
  handler: async ({ input }): Promise<void> => {
    await translateSetPasswordError(async () => {
      await auth.api.setPassword({
        body: { newPassword: input.newPassword },
        headers: await headers(),
      });
    });
  },
});
```

An inline action, because `headers()` is a Next API and Better Auth resolves the session from it (the `org/actions.ts` pattern). `setPasswordSchema = z.object({ newPassword: z.string().min(AUTH_PASSWORD_MIN_LENGTH).max(AUTH_PASSWORD_MAX_LENGTH) })`, with the constants at 8 / 128 to match Better Auth's defaults. `signUpSchema` switches to the same constants so the two can't drift. `translateSetPasswordError` (`src/server/services/auth-accounts/helpers.ts`) maps an `APIError` whose message is "user already has a password" to `PasswordAlreadySetError`, and any other `APIError` to `PasswordRejectedError(message)`. On `ok`, or on `PASSWORD_ALREADY_SET`, the card calls `router.refresh()` and disappears.

**Dismiss.** An X button calls `dismissPasswordPrompt` (`argumentlessActionSchema`). It sets the cookie `PASSWORD_PROMPT_DISMISSED_COOKIE = user.id` (httpOnly, `sameSite: lax`, `maxAge: PASSWORD_PROMPT_DISMISSED_MAX_AGE_SECONDS`), then `router.refresh()`. The value is the user id, so another person on the same browser still sees their own prompt. The panel reads the cookie with `cookies()`, so there is no flash on load. Dismissal can be undone by setting a password later. A future account-settings page is out of scope.

Setting a password writes a `credential` account. `account.create.after` fires and returns early (`providerId !== github`), so no ingestion is enqueued.

---

## State handling

| Write / state-dependent UI | Guards | Transaction | After commit | Idempotency |
|---|---|---|---|---|
| Link GitHub (Better Auth callback) | Session; `account_already_linked_to_different_user` refuses a foreign GitHub account | Better Auth's | `account.create/update.after` enqueues ingest (day-keyed id) | Relink updates tokens only; same-day event deduped |
| Retry import (`retryGithubImport`) | Signed in; readiness `importing` **and** stalled, re-derived on the server (the UI's button is not the guard); `not_connected` throws | None (one send, no DB write) | — | Windowed event id; `singleton: skip` on the function; `ready` / not stalled are no-ops |
| Accept (`02`'s, **unchanged by `05`**) | `02`/`04` guards, judged at `requestedAt` (`requestedAt < expiresAt`), plus `github_account` row for the locked assessment's profile, inside the `FOR UPDATE` transaction | `02`'s: writes, then one in-transaction send, last before `COMMIT`, composing the deadline freeze and deadline expiry jobs and `07`'s deadline reminder job; a failed send rolls Accept back | `invitation.closed` (best effort); provision event (existing) | `02`'s |
| Pre-accept views | Derived per request from facts read **outside** Accept's transaction | — | — | A stale `ready_to_accept` cannot regress (the row is never deleted short of a cascade). A stale `github_importing` fixes itself on the next refresh |
| Importing refresh timer | Mounted only in `github_importing` | — | — | Read-only; bounded by interval and max duration |
| Set password | Session (`sensitiveSessionMiddleware`); no existing credential account (Better Auth); Zod length | None: Better Auth does `findAccounts` then `linkAccount` | — | Second call → `PasswordAlreadySetError`, treated as success. Two truly concurrent calls can both insert (no unique `(userId, providerId)`); the Save button disables while pending (Open questions) |
| Dismiss prompt | Signed in | — (cookie) | — | Overwrites the same cookie |

**Invariants.** Invariant 5 and the Accept guard are **unchanged**. `05` edits neither `acceptAssessment` nor any time guard. `retryGithubImport`, `setAccountPassword` and `dismissPasswordPrompt` act on the account or profile, not on an assessment, so invariant 5's clock refusal does not apply to them; their buttons render only in views the clock still allows. The readiness views are reachable only after `02`'s open-invitation check, so a closed invitation never shows the checklist. Invariant 9 is untouched: `verify_email` still wins over every readiness view. `05` writes no assessment, invitation or link state, so invariants 1–4, 6–8 and 10–15 do not apply.

**Unit tests** (`tests/unit/`):

- `github/resolve-github-readiness.test.ts`: the three rows, plus `github_account` without an `account` → `ready`.
- `github/is-github-import-stalled.test.ts`: null link → false; `now − t` one ms under the threshold → false; exactly equal → true (the `≥` rule).
- `assessments/resolve-candidate-assessment-view.test.ts` (`02`'s, extended). Precedence matrix for `invited`:
  - unverified `email_user` with an open invitation and each readiness → `verify_email`;
  - expired invitation with each readiness, verified or not → `invitation_closed`;
  - open invitation × three readiness values → the three views;
  - legacy (no invitation) × three readiness values;
  - a non-`invited` status with each readiness → unchanged from `02`;
  - `in_progress` past an enforced `dueAt` with a live submit claim × each readiness → `submission_pending`.
- `assessments/acceptance-checklist-steps.test.ts`: every `CandidateAssessmentView` value maps to the row in the checklist table, or to no checklist.
- `auth/should-show-password-prompt.test.ts`: view in/out of the set (including `submission_pending` → out); credential present; cookie for this user vs another user vs absent.
- `auth/set-password-schema.test.ts`: lengths 7, 8, 128, 129.

---

## Progress: the candidate checklist here, the company timeline in `08`

Per the README's "Progress view split", the **candidate's checklist is this PR's page view**: connect GitHub → accept → submit, with the due time. It is rendered from `resolveCandidateAssessmentView` and the readiness facts; there is no second stage derivation for the candidate. `08` builds the **company timeline only** and adds nothing to the candidate page.

For `08`'s "GitHub connected" stage, no new column is needed. It reads the earliest GitHub `account.createdAt` for the candidate's user; `updatedAt` moves on every sign-in, so it can't serve. If that time is earlier than the invitation was sent, `08` still shows the stage done, with that real `account.createdAt` timestamp and no special label. `github_account.createdAt` (which `upsertGithubAccount`'s conflict branch leaves alone) is available if `08` ever wants "import ready", but the README's stage list does not include it.

After a `06` transfer both rows belong to the destination account, so the stage reads that account's history. That is correct: it is the account now holding the assessment.

---

## Schema changes

None. `GithubReadiness` is TS-only. Dismissal is a cookie. The credential account is Better Auth's existing `account` table. **There is no migration for this PR.**

---

## UI

In `src/app/dashboard/(shell)/assessments/[assessmentId]/components/`:

```text
components/
├── assessment-acceptance.tsx            brief, disclosure, checklist, ack, Accept/Decline; props union on view
├── acceptance-checklist.tsx             connect → accept → submit + due time; also mounted in assessment-progress.tsx
├── github-connect-step.tsx              GithubAuthButton (Link) + GithubConnectErrorNotice
├── github-connect-error-notice.tsx      routes ?error= to the conflict notice or the generic alert
├── github-account-conflict-notice.tsx   explanatory message; 06 adds the transfer action here
├── github-importing-step.tsx            refresh timer, stall copy, Try again, Reconnect, Check again
└── set-password-prompt.tsx              optional password card with dismiss
```

`AssessmentAcceptance`'s props become a discriminated union on `view`: `ConnectGithub` carries `callbackErrorParam`, `GithubImporting` carries `isStalled`, `ReadyToAccept` carries `githubLogin`. Each variant declares only what it renders. Icons are Phosphor (`GithubLogo`, `CheckCircle`, `Circle`, `CircleNotch` with `motion-safe:animate-spin`, `ArrowClockwise`, `Warning`, `Key`, `X`, `Eye`/`EyeSlash`). Semantic tokens only, `cursor-pointer` on every clickable. No new shadcn installs: `alert`, `button`, `card`, `input`, `label` exist.

The "Link GitHub" `Link` to `/dashboard/github` is removed from the acceptance screen; connecting happens in place. `/dashboard/github` itself is unchanged.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/lib/enums/github.ts` | `GithubReadiness` (TS-only) |
| `src/lib/types/github.ts` | `GithubReadinessFacts`, `IsGithubImportStalledInput` |
| `src/lib/types/auth.ts` | `ShouldShowPasswordPromptInput` |
| `src/lib/types/assessments.ts` | `AssessmentCandidateDetail`: `hasLinkedGithub` → `githubReadiness`, `githubLinkRefreshedAt`, `githubLogin`, `isStalled`; `CandidateAssessmentViewInput` (`02`'s) gains `githubReadiness`, `isStalled`; `AcceptanceChecklistSteps` |
| `src/lib/constants/github.ts` | `GITHUB_IMPORT_STALLED_AFTER_MS`, `GITHUB_IMPORT_RETRY_WINDOW_MS`, `GITHUB_IMPORT_REFRESH_INTERVAL_MS`, `GITHUB_IMPORT_REFRESH_MAX_DURATION_MS` |
| `src/lib/constants/auth.ts` | `AUTH_PASSWORD_MIN_LENGTH`, `AUTH_PASSWORD_MAX_LENGTH`, `PASSWORD_PROMPT_DISMISSED_COOKIE`, `PASSWORD_PROMPT_DISMISSED_MAX_AGE_SECONDS`, `PASSWORD_PROMPT_VIEWS` |
| `src/lib/errors/auth.ts` | changed (`03` creates it, for `SignInLinkRateLimitError`): adds `PasswordAlreadySetError`, `PasswordRejectedError` |
| `src/lib/schemas.ts` | `setPasswordSchema`; `signUpSchema` uses the password constants |
| `src/lib/helpers/github/resolve-github-readiness.ts`, `is-github-import-stalled.ts` | **new**: pure, tested |
| `src/lib/helpers/auth/should-show-password-prompt.ts` | **new**: pure, tested |
| `src/lib/helpers/assessments/resolve-candidate-assessment-view.ts` (`02`'s) | three pre-accept values from `githubReadiness` |
| `src/lib/helpers/assessments/resolve-acceptance-checklist-steps.ts` | **new**: pure, tested; view → checklist steps |
| `src/lib/enums/assessments.ts` (`02`'s `CandidateAssessmentView`) | `ConnectGithub`, `GithubImporting`, `ReadyToAccept` replace `AwaitingAcceptance` |
| `src/lib/helpers/routes/build-candidate-assessment-route.ts` | **new** (neither `03` nor `04` adds it) |
| `src/shared-components/github-auth-button.tsx` | URL props accept a built path (Open questions) |
| `src/server/services/github/find-github-readiness-facts.ts`, `retry-github-import.ts` | **new** |
| `src/server/services/auth-accounts/has-credential-account.ts`, `helpers.ts` | **new**: `hasCredentialAccount`; `translateSetPasswordError` |
| `src/server/services/assessments/load-assessment.ts` | `loadCandidateAssessment` reads facts, derives readiness and `isStalled` with the view's `now`, passes them into `resolveCandidateAssessmentView`, and returns them in place of `hasLinkedGithub` |
| `src/app/dashboard/actions.ts` | `retryGithubImport`, `setAccountPassword`, `dismissPasswordPrompt` |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/page.tsx` | pass `searchParams.error` |
| `…/[assessmentId]/components/candidate-assessment-panel.tsx` | render per `detail.view` (no resolving); the checklist views; keep `02`'s `RefreshAtInstant`; load `hasCredentialAccount` and the cookie; mount `SetPasswordPrompt` |
| `…/[assessmentId]/components/*` | **new** components listed under UI; `assessment-acceptance.tsx` rewritten, keeping `02`'s expiry and due lines and handling `AssessmentInvitationExpiredError` |
| `…/[assessmentId]/components/assessment-progress.tsx` | mount `AcceptanceChecklist` for `provisioning`, `in_progress`, `submission_pending`, `submitted` and `completed` |
| `tests/unit/github/`, `tests/unit/auth/`, `tests/unit/assessments/` | tests listed under State handling |

---

## Key decisions

**`ready` means the Accept guard holds.** Readiness is derived from the same row Accept checks, so the checklist and the service can't disagree. Import completeness (`syncStatus`) is irrelevant to Accept and left out.

**The stall is a timed sub-state, not a status.** No failure is recorded for a `start-sync` that never succeeds, and the README fixes three readiness values. Elapsed time since the GitHub account was last written is the one honest signal, and it gives the candidate a way out.

**Retry is a windowed event, not a relaxed daily id.** Reconnecting enqueues nothing on the same day, so the retry sends its own bounded id and leaves the day-keyed profile resync alone.

**Connect in place.** Link mode returns to the assessment page with `?error=` on failure, instead of stranding the candidate on `/dashboard/github`.

**Refresh through the server.** `router.refresh()` re-runs the loader and the resolver, so the page never builds a second client-side view of readiness. The timer is bounded, and it dies with the step.

**One conflict component.** `06` extends `GithubAccountConflictNotice` rather than adding a branch elsewhere.

**Password prompt on the assessment page, below the work.** It sits where guests actually are, and never between them and an action. Dismissal is a per-user cookie: a nudge doesn't earn a column.

**`setPassword` from an inline action.** The endpoint has no HTTP path and needs the request's session headers. Better Auth stays the only writer of `account`.

---

## Rejected alternatives

- **`ready` only after `syncStatus = synced`.** A full import can take many minutes under throttling, and provisioning needs only the login.
- **A `failed` readiness or a stored import-failure column.** It contradicts the README's three values or adds schema. The existing `onFailure` has no row to mark anyway.
- **Having `onFailure` insert a failed `github_account` row.** The row's identity columns are not null and come from the viewer query that failed. A row without them would also pass Accept with no login.
- **Dropping the day-keyed ingest id so reconnects always retry.** It reopens repeated full re-ingests on every GitHub sign-in, which the id exists to stop.
- **Polling a Hono endpoint or SSE for readiness.** The web app never fetches Hono, and a refresh reuses the page's own loader.
- **Auto-accepting when readiness turns `ready`.** Rejected by the decision log: Accept records disclosure consent and starts the deadline.
- **Password prompt in the dashboard shell or on the profile page.** It repeats on every tab, or appears where guests never go.
- **Calling `setPassword` from the browser client.** It has no route.
- **Storing dismissal in the database.** A schema change for a dismissible nudge.

---

## Verification

1. `bun run check` passes. `db:generate` emits nothing.
2. Unit tests above pass, including the resolver precedence matrix.
3. Ask the user to start the stack. As a guest (from `04`'s invitation email), open the assessment: `connect_github` shows, Accept is disabled, Decline works, and the password card is at the bottom.
4. Connect a fresh GitHub account: the OAuth round trip returns to the same assessment page. `github_importing` shows and refreshes, then turns `ready_to_accept` within seconds with `@login`. A box ticked while importing is still ticked.
5. Accept: the assessment goes `accepted` then `in_progress` as before. Accept via a crafted action call with no `github_account` row still throws `AssessmentGithubNotLinkedError`.
6. Connect a GitHub account already linked to another user: the page returns with `?error=account_already_linked_to_different_user` and shows the conflict notice. Cancel on GitHub instead: the generic `access_denied` message shows.
7. Simulate a stalled import (pause the Inngest dev server, or revoke the OAuth token before linking): after `GITHUB_IMPORT_STALLED_AFTER_MS` the stall copy appears. **Try again** sends one event per window (check the Inngest dashboard; repeated clicks add none). After restoring, the view turns ready. After `GITHUB_IMPORT_REFRESH_MAX_DURATION_MS` refreshing stops and **Check again** restarts it.
8. Set a password (7 characters refused on the client; 8 accepted): the card disappears, and a `credential` account row exists with no new ingest event. Sign out, then sign in with `user.email` and the password; the candidate lands back where `03` sends them.
9. Call `setAccountPassword` again: the card treats `PASSWORD_ALREADY_SET` as done.
10. As another guest, dismiss the card: it stays gone across reloads for that user, and reappears for a different user in the same browser.
11. A GitHub-signed-up candidate with an existing `github_account` opens an invitation and sees `ready_to_accept` immediately, plus the password card (no credential).
12. **Expiry while the checklist is open.** Following `02`'s Verification, Manual deadline tests, set a test invitation's `expires_at` to a whole-second instant a minute ahead and run `bun run ops:send-deadline-jobs --assessment=<id>` (hand edits orphan the pending job). With `ready_to_accept` open and the importing timer not running, the page turns `invitation_closed` within a second of `expires_at` without a reload. Repeat, but click Accept from a second tab that hasn't refreshed yet: the button shows the invitation-expired message and the page refreshes to `invitation_closed`.
13. **Checklist after the deadline.** On an `in_progress` test assessment with a live submit claim past `due_at` (`02`'s scenario S2), the checklist shows Submit current with the received time and the finish-by time, and the password card is hidden.

---

## Open questions

- **`GithubAuthButton` URL props.** The Link variant's are typed `AppRoute`, which can't spell `/dashboard/assessments/[id]`; `03` widens only the SignIn variant's to `string`. Proposed: `05` widens the Link variant's the same way and only ever passes route-helper output.
- **Timings.** Proposed defaults:
  - `GITHUB_IMPORT_STALLED_AFTER_MS` = 3 min;
  - `GITHUB_IMPORT_RETRY_WINDOW_MS` = 10 min;
  - `GITHUB_IMPORT_REFRESH_INTERVAL_MS` = 5 s;
  - `GITHUB_IMPORT_REFRESH_MAX_DURATION_MS` = 10 min.

  Throttled ingestion under load can exceed 3 min; the copy says "taking longer", so a false stall costs one harmless click.
- **Permanent `start-sync` failures.** Examples: another profile already holds the `github_user_database_id` (possible after that user unlinked GitHub), or a token GitHub keeps rejecting. No retry fixes these, and nothing records them. Proposed: accept the stall copy's fallback advice in this series. A recorded failure is a separate change to the ingest workflow.
- **Concurrent `setPassword`.** Better Auth's find-then-link is not atomic, and `account` has no unique `(userId, providerId)`, so two simultaneous saves can create two credential rows. Proposed: accept it, with the button disabled while pending. A unique index belongs to Better Auth's schema, not ours.
- **Password prompt views.** Proposed: `connect_github`, `github_importing`, `ready_to_accept`, `provisioning`, `in_progress`. Excluded: `verify_email` (the inbox isn't proven yet), `submission_pending` (at most 15 minutes, spent finishing the submit; GitHub sign-in already works for a candidate who reached `in_progress`) and closed or terminal views (nothing to come back for).
- **Dismissal lifetime.** Proposed: `PASSWORD_PROMPT_DISMISSED_MAX_AGE_SECONDS` = 30 days, after which the card returns once.
