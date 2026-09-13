# 08 — Assessment Progress

## Goal

Show the company where every candidate is. One pure stage builder turns the assessment, its invitation, and a few read-time facts into an ordered list of stages, rendered as a timeline on the org assessment detail page. Times are in the invitation's zone and the current stage is made obvious, so a candidate stuck at "Link opened" for three days is visible at a glance. This PR also tags every invitation-series email so Resend can report on it, and adds a Resend delivery webhook for the one fact the platform can't see for itself: the invitation email reached the inbox (`deliveredAt`).

The feature is called **assessment progress**. It is not the CRM "pipeline" and not the workbench "reasoning graph", in code or copy.

**Out of scope:** the candidate's checklist, which is their page view from `resolveCandidateAssessmentView` (`05`; README decision log, "Progress view split"). Also out: the per-brief summary of candidates by stage (deferred, README), company emails, and any new charting library. The timeline reuses the `<ol>` idiom of `assessment-milestones.tsx`.

## Depends on

`04-invite-by-email.md`: `assessment_invitation.firstSentAt` and `firstOpenedAt`; `InvitationEmailKind`; the send service `src/server/services/assessment-invitations/send-invitation-email.ts`, which `07` extends to every kind; `formatInvitationTime`; and the `assessment-invitations` service folder. Through `04`: `02` (`assessment_invitation` with `timeZone` and `expiresAt`; `assessment.submitRequestedAt`; `resolveAssessmentClock` and `isDeadlinePassed`, which hold the passed-time comparison and the `ASSESSMENT_DEADLINE_ENFORCED_FROM` rule that `resolveCandidateAssessmentView` uses; `ASSESSMENT_SUBMIT_CLAIM_TTL_MS` and `ASSESSMENT_LEGACY_TIME_ZONE`; `loadBusinessAssessment`'s invitation, `displayTimeZone`, `actions.canCancel` and `nextViewChangeAt`; `RefreshAtInstant` on `assessment-detail-panel.tsx`) and `01` (`sendEmail`, `SendEmailInput`, the Resend and console transports).

Reads, when present: `06-duplicate-account-transfer.md` (`assessment_invitation.accountTransferredAt`) and `07-reminders-and-closure-emails.md` (the reminder and closure kinds). Reminders are **not** stages.

This PR owns the Resend tags end to end:

| Where | What `08` does |
|---|---|
| `01`'s `sendEmail` | Adds an optional `tags: readonly EmailTag[]` to `SendEmailInput` and `OutboundEmail`. The Resend transport passes it to `resend.emails.send`; the console transport prints it on its header line. |
| `04`'s `send-invitation-email.ts` (with `07`'s kinds) | Every `sendEmail` call in the invitation series passes `assessment_invitation_id` = the invitation row id and `email_kind` = the `InvitationEmailKind` value, for all kinds and all of `07`'s link-mode branches (`InvitationLink`, `SignInLink`, `None`). Only kinds 1–3 count as delivery (below). |

**Merge order.** Whichever of `07` and `08` merges second adds the tags to the other's send paths. If `07` merges first, this PR tags its three branches in `sendInvitationEmail`; if `08` merges first, `07` passes the tags on its new branches.

Other seams:

| From | Seam |
|---|---|
| `02` | `resolveAssessmentClock` (the `now ≥ t` rule and the deadline-enforcement date) and `isDeadlinePassed` are exported, so the builder imports them rather than re-implementing either. `loadBusinessAssessment` already reads the invitation row, resolves `displayTimeZone`, `actions` and `nextViewChangeAt`, and the panel already mounts `RefreshAtInstant`; this PR builds on all four instead of adding its own. |
| `06` | If `06` merges after `08`, it adds `accountTransferredAt` to `AssessmentProgressFacts`, the `AccountLinked` row to the builder, and its test case. If before, this PR does. |

Existing code: `assessment-detail-panel.tsx`, `assessment-milestones.tsx`, `loadBusinessAssessment`, `isCountedCandidateCommit` (`commit-filters.ts`), `AuthProviderId.Github`, and the webhook ingress in `server/routes/github-webhooks.ts` + `server/lib/helpers/webhooks/log-delivery.ts`.

---

## The stage builder

`src/lib/helpers/assessments/build-assessment-progress.ts`, pure, no clock of its own:

```ts
/** Derive the ordered progress stages of one assessment from its stored facts. */
export function buildAssessmentProgress(input: BuildAssessmentProgressInput): AssessmentProgressView;
```

Types in `src/lib/types/assessments.ts`:

```ts
/** The read-time facts the builder needs beyond the assessment row. */
export type AssessmentProgressFacts = {
  invitation: AssessmentProgressInvitation | null;   // null for legacy assessments
  githubConnectedAt: Date | null;                    // earliest github `account.createdAt`
  hasCountedCommit: boolean;
  firstPullRequestOpenedAt: Date | null;             // min(assessment_pull_request.openedAt)
};

/** The invitation columns progress reads. */
export type AssessmentProgressInvitation = {
  expiresAt: Date;
  firstSentAt: Date | null;
  deliveredAt: Date | null;
  firstOpenedAt: Date | null;
  accountTransferredAt: Date | null;                 // 06; added by whichever of 06 and 08 merges second
};

/** Everything the builder reads, with the clock passed in. */
export type BuildAssessmentProgressInput = AssessmentProgressFacts & {
  status: AssessmentStatus;
  milestones: AssessmentMilestones;
  dueAt: Date | null;
  submitRequestedAt: Date | null;                    // 02's submit claim; a live one keeps the timeline open
  now: Date;                                         // the same now loadBusinessAssessment uses for actions
};

/** One stage as the timeline renders it. */
export type AssessmentProgressStage = {
  key: AssessmentProgressStageKey;
  state: AssessmentProgressStageState;
  at: Date | null;
};

/** The built progress of one assessment. */
export type AssessmentProgressView = {
  stages: readonly AssessmentProgressStage[];
  /** Null once closed or completed. */
  currentStageKey: AssessmentProgressStageKey | null;
  /** The last recorded time before the current stage: how long it has been waiting. */
  currentSince: Date | null;
  closedStageKey: AssessmentProgressStageKey | null;
  /** submitRequestedAt while a live submit claim holds past dueAt; null otherwise. */
  submissionReceivedAt: Date | null;
  /** invitation.expiresAt while invited; null otherwise. */
  acceptBy: Date | null;
  dueAt: Date | null;
};
```

Enums (TS-only, nothing stored) in `src/lib/enums/assessments.ts`:

```ts
/** One stage of assessment progress. */
export enum AssessmentProgressStageKey {
  InvitationSent = "invitation_sent",
  EmailDelivered = "email_delivered",
  LinkOpened = "link_opened",
  Invited = "invited",                  // legacy assessments only
  GithubConnected = "github_connected",
  AccountLinked = "account_linked",
  Accepted = "accepted",
  RepositoryReady = "repository_ready",
  FirstCommit = "first_commit",
  PullRequestOpened = "pull_request_opened",
  Submitted = "submitted",
  Completed = "completed",
  Declined = "declined",
  Cancelled = "cancelled",
  InvitationExpired = "invitation_expired",
  DeadlinePassed = "deadline_passed",
}

/** Where one stage stands. */
export enum AssessmentProgressStageState {
  Done = "done",
  Current = "current",
  Upcoming = "upcoming",
  Skipped = "skipped",   // a later stage happened but this fact was never recorded
  Closed = "closed",     // the closure stage itself
}
```

### Linear stages and their facts

| # | Key | Present when | Done when | `at` |
|---|---|---|---|---|
| 1 | `InvitationSent` | invitation row | `firstSentAt` set | `firstSentAt` |
| 2 | `EmailDelivered` | invitation row | `deliveredAt` set | `deliveredAt` |
| 3 | `LinkOpened` | invitation row | `firstOpenedAt` set | `firstOpenedAt` |
| 1′ | `Invited` | **no** invitation row (legacy) | always | `invitedAt` |
| 4 | `GithubConnected` | always | `githubConnectedAt` set | `githubConnectedAt` |
| 5 | `AccountLinked` | `accountTransferredAt` set | always | `accountTransferredAt` |
| 6 | `Accepted` | always | `acceptedAt` set | `acceptedAt` |
| 7 | `RepositoryReady` | always | `startedAt` set | `startedAt` |
| 8 | `FirstCommit` | always | `hasCountedCommit` | **always null** (disclosure, below) |
| 9 | `PullRequestOpened` | always | `firstPullRequestOpenedAt` set | `firstPullRequestOpenedAt` |
| 10 | `Submitted` | always | `submittedAt` set | `submittedAt` |
| 11 | `Completed` | always | `completedAt` set | `completedAt` |

- **Legacy assessments** (no invitation row) start `Invited → GithubConnected → Accepted → …`. There is no sent/delivered/opened to report, and no invitation zone.
- **`RepositoryReady` is `startedAt`**, which provisioning's last step writes with `accepted → in_progress`. It means "repository created and candidate invited", not "candidate pushed".
- **`FirstCommit` never carries a time.** Disclosure V1 tells the candidate the company will not see "when individual commits were made". The stage says *whether* counted work exists (`isCountedCandidateCommit`: candidate-authored, not baseline, not a merge), never *when*.
- **`GithubConnected` keeps the real timestamp**, even when it predates the invitation (an existing account, or the account `06` transferred to). The timeline is ordered by stage, not by time, and "connected in 2024" is honest.
- **`Submitted` shows the judged instant.** `submittedAt` is `submitRequestedAt`, the instant `02` judged the submit at (`02`, Submit: claim, verify, finalize), not the finalize commit. It can precede the commit by up to `ASSESSMENT_SUBMIT_CLAIM_TTL_MS`, and it can precede `PullRequestOpened`'s time: a claim at t1 with no pull request, a pull request opened at t2 before `dueAt`, and a retry after `dueAt` within the TTL submit at t1. The pull request itself still predates `dueAt`, because finalize refuses one opened after it. Stages keep their order; their times may not be monotonic.
- **Facts are monotonic.** Each is written once by a transition or ingest and never cleared, so a present fact implies the status got there. The builder doesn't cross-check facts against status, except for closure.

### States

Without a closure:

1. A stage whose fact is present is `Done`.
2. A stage with no fact, followed by a `Done` stage, is `Skipped`. Examples: no delivery webhook arrived but the link was opened; a PR row not yet ingested when the candidate submitted.
3. The first stage after the last `Done` stage is `Current`. Everything after it is `Upcoming`.
4. When `Completed` is done, nothing is current.

`currentSince` is the `at` of the nearest earlier stage that has one, falling back to `invitedAt`.

### Closed branches override

Closure is resolved first. The first matching row wins:

| Condition | Closure stage | `at` |
|---|---|---|
| `status = declined` | `Declined` | `closedAt` |
| `status = cancelled` | `Cancelled` | `closedAt` |
| `status = expired`, `acceptedAt IS NULL` | `InvitationExpired` | `invitation.expiresAt` |
| `status = expired`, `acceptedAt` set | `DeadlinePassed` | `dueAt` |
| `status = in_progress`, clock `DeadlinePassed`, live submit claim | **no closure** (below) | — |
| `status = invited`, clock `InvitationExpired` (before the invitation expiry job writes `expired`) | `InvitationExpired` | `invitation.expiresAt` |
| `status ∈ {accepted, in_progress}`, clock `DeadlinePassed` (before the deadline expiry job writes `expired`) | `DeadlinePassed` | `dueAt` |

With a closure, linear stages after the last `Done` one are dropped because they can no longer happen. Earlier `Skipped` stages stay. The closure stage is appended with state `Closed`, and `currentStageKey` is null.

- **Clock rows.** "Clock" is `02`'s `resolveAssessmentClock` on `{ assessment: { status, dueAt, acceptedAt, submitRequestedAt }, invitation, now }`, so the timeline flips at the same instant as the candidate's page view (`resolveCandidateAssessmentView`) and the guards. The expiry jobs write `expired` later, after the grace period (and any claim hold), and nothing on the timeline changes when they do.
- **Time-based closures show the deadline.** "Invitation expired" is dated `invitation.expiresAt` and "Deadline passed" `dueAt`, both before and after the job writes `expired`. `closedAt` for an expiry is the job's run time (deadline plus grace, plus a claim hold or delivery delay), which is not a fact the company can act on. An `expired` row always has what it needs: `expired` without `acceptedAt` comes only from the invitation expiry job, so the invitation row exists, and `expired` with `acceptedAt` comes only from the deadline expiry job, which is sent only for a non-null `dueAt`. `Declined` and `Cancelled` are actions, so they keep `closedAt`.
- **A live submit claim keeps the timeline open.** A claim is live when `submitRequestedAt` is set and `isDeadlinePassed({ deadline: submitRequestedAt + ASSESSMENT_SUBMIT_CLAIM_TTL_MS, now })` is false. That is the same condition as the candidate's `submission_pending` view. The builder appends no closure. `Submitted` is `Current`, `submissionReceivedAt = submitRequestedAt`, and the row reads "Received at …". When the claim ends, `02`'s `resolveNextViewChangeAt` returns the claim end, the company page's `RefreshAtInstant` re-renders, and the timeline shows either `Submitted` done (finalize won) or "Deadline passed" at `dueAt`.

### Unit tests

`tests/unit/assessments/build-assessment-progress.test.ts`, table-driven, one row per branch:

- invited, nothing sent → current `InvitationSent`
- sent → current `EmailDelivered`; delivered → current `LinkOpened`
- opened with no `deliveredAt` → `EmailDelivered` skipped, current `GithubConnected`
- GitHub connected → current `Accepted`; with `accountTransferredAt` → `AccountLinked` present and done
- GitHub account older than `firstSentAt` → done with its own timestamp
- accepted → current `RepositoryReady`; in progress → current `FirstCommit`
- counted commit → `FirstCommit` done with `at` null; PR opened → current `Submitted`
- submitted with no PR row → `PullRequestOpened` skipped, current `Completed`
- completed → all done, no current
- legacy invited / legacy in progress → `Invited` first, no invitation stages
- declined; cancelled from invited, accepted, in progress, submitted → unreached stages dropped, closure appended at `closedAt`
- expired with `acceptedAt` null → `InvitationExpired` at `expiresAt`, not `closedAt`; with `acceptedAt` → `DeadlinePassed` at `dueAt`, not `closedAt`
- invited past `expiresAt`, still `invited` → `InvitationExpired` at `expiresAt`; the same assessment after `expired` is written → identical stages and `at`
- accepted or in progress past an enforced `dueAt`, no claim → `DeadlinePassed` at `dueAt`; past an unenforced (pre-release) `dueAt` → no closure
- in progress past `dueAt` with a live claim → no closure, `Submitted` current, `submissionReceivedAt = submitRequestedAt`; 1 ms before the claim end → still open; exactly at it → `DeadlinePassed` at `dueAt`
- submitted with `submittedAt` earlier than `firstPullRequestOpenedAt` → both done, each with its own time, in stage order
- boundary `now = expiresAt` → closed (`≥`)
- `currentSince` falls back past `Skipped` stages and past `FirstCommit`'s null

---

## Loading the facts

`readAssessmentProgressFacts({ assessment, invitation, database })` in `src/server/services/assessments/helpers.ts` takes the invitation row `loadBusinessAssessment` already read with `02`'s `findAssessmentInvitation` (null → legacy), maps its `expiresAt`, `firstSentAt`, `deliveredAt`, `firstOpenedAt` and `accountTransferredAt` into `AssessmentProgressInvitation`, and makes three small reads for one assessment. The page reads the invitation row once, for `02`'s `invitation` view, `displayTimeZone` and progress alike.

1. `min(account.createdAt)` where `account.userId` is the candidate profile's user and `providerId = AuthProviderId.Github`. It takes the earliest because Better Auth allows several rows per provider, and the stage is about the first connection.
2. Whether a counted commit exists: `assessment_commit` joined to `assessment_repository` on `assessmentId`, filtered to `isCandidateAuthored AND NOT isBaseline AND NOT isMergeCommit`. This is the SQL form of `isCountedCandidateCommit`, and it selects `1 … LIMIT 1`, never a timestamp.
3. `min(assessment_pull_request.openedAt)` for the repository, drafts included.

`loadBusinessAssessment` takes one `now` and uses it for `02`'s `resolveCompanyAssessmentActions` and `resolveNextViewChangeAt` and for `buildAssessmentProgress({ ...facts, status, milestones, dueAt, submitRequestedAt, now })`, so within one render Cancel can't be offered beside a closed timeline, or hidden beside an open one. It returns `progress: AssessmentProgressView` on `AssessmentBusinessDetail`. The zone stays `02`'s `displayTimeZone` (the invitation's zone, or `ASSESSMENT_LEGACY_TIME_ZONE`); progress carries no zone of its own. The page never calls the builder itself. The candidate loader is unchanged: the candidate's progress is `05`'s page view.

---

## Tagging invitation-series emails

Resend echoes send-time tags back in `data.tags` on every webhook event, which is how a delivery finds its invitation without storing Resend's email id.

- `src/lib/types/email.ts` gains `EmailTag = { name: string; value: string }`. `SendEmailInput` and `OutboundEmail` gain an optional `tags: readonly EmailTag[]`.
- `send-email.ts` forwards `tags` to `transport.send`. `resend-email-transport.ts` passes them as `resend.emails.send({ …, tags })`. `console-email-transport.ts` appends `tags=name:value,…` to its `[email]` header line.
- `send-invitation-email.ts` builds both tags from `RESEND_TAG_ASSESSMENT_INVITATION_ID` and `RESEND_TAG_EMAIL_KIND` (`src/lib/constants/email.ts`) and passes them on every `sendEmail` call, whatever the kind or link mode. That covers `04`'s invitation path and, from `07`, the `InvitationLink`, `SignInLink` and `None` branches; whichever of `07` and `08` merges second tags the other's paths. Invitation row ids are UUIDs and kind values are snake_case, both inside Resend's tag alphabet (ASCII letters, digits, `_`, `-`).
- Tags are fixed per invitation and kind, so a retried send carries an identical payload. `07`'s Resend idempotency key on kinds 4 and 7 (`${kind}-${assessmentId}`) still matches across attempts.
- `03`'s sign-in-link send passes no tags. A delivery event without our tags is marked `ignored`.

---

## Resend delivery webhook

```text
Resend ──POST /api/webhooks/resend──► resend-webhooks.ts
          svix-id, svix-timestamp,       logWebhookDelivery (Svix scheme)
          svix-signature                   verify → parse → facts → webhook_delivery (provider resend)
                                         401 bad signature / 400 malformed / 200 duplicate
                                         inngest.send({ id: resend-webhook-<svix-id>, RESEND_WEBHOOK_PROCESS })
                                         202
Inngest: email-process-resend-webhook-delivery
  load-delivery        → event (payload.type)
  apply-email-delivered (only email.delivered)
                       → tags → invitation id + kind ∈ {1,2,3}
                       → UPDATE assessment_invitation SET delivered_at = event.created_at
                         WHERE id = :id AND delivered_at IS NULL
  mark-delivery        → processed (row updated) | ignored (anything else)
```

### Ingress

`server/routes/resend-webhooks.ts`, registered as `app.route("/api/webhooks/resend", resendWebhookRoutes)` in `server/index.ts`. It has the same shape as the GitHub route: `c.req.text()` for the raw body, no `authMiddleware`, no `zValidator`, and `logWebhookDelivery` before anything reads the payload.

**Signature.** Resend signs with Svix: HMAC-SHA256 over `` `${svix-id}.${svix-timestamp}.${rawBody}` ``, keyed by the base64 part of `whsec_…`. The result is base64, compared against each space-separated `v1,<sig>` entry of `svix-signature`. A timestamp more than `RESEND_WEBHOOK_TOLERANCE_SECONDS` (300) from now is rejected as a replay. The check goes in `server/lib/helpers/webhooks/verify-svix-signature.ts` with `node:crypto` and `timingSafeEqual`, and it returns a boolean like `verify-signature.ts` (a throw would be a 500, which Svix retries). No package is added (Key decisions).

**Config.** `WebhookIngressConfig` assumes one header plus a hex-digest prefix. Svix needs three headers and a different construction. The signature part of the config becomes a discriminated union on a new `WebhookSignatureScheme` (`server/lib/enums/webhooks.ts`):

```ts
/** How one provider signs its deliveries. */
export type WebhookSignatureConfig =
  | { scheme: WebhookSignatureScheme.HmacSha256Hex; header: string; prefix: string; secret: string }
  | { scheme: WebhookSignatureScheme.Svix; secret: string | null };
```

`logWebhookDelivery` switches on `scheme` before reading anything else. The GitHub config moves its three fields under `signature` unchanged. A null Svix secret verifies nothing, so the route answers 401.

**Facts.** `server/lib/helpers/resend-webhooks/extract-delivery-facts.ts`: `deliveryId` = `svix-id`, `event` = `payload.type` (read through `resendWebhookEnvelopeSchema`, a `looseObject({ type: z.string() })`), and `action`, `installationId`, `repositoryGithubId` all null. A missing `svix-id` or `type` means `Malformed` → 400.

**Queue.** The event id is `` `resend-webhook-${svix-id}` ``, and the data is `{ webhookDeliveryId }`. `Duplicate` → 200 `{ accepted: false }`. `DuplicatePending` falls through and re-sends, exactly as the GitHub route does.

### Processing

`workers/workflows/email/process-resend-webhook-delivery.ts`, `processResendWebhookDeliveryFunction`, id `email-process-resend-webhook-delivery`, trigger `INNGEST_EVENT_RESEND_WEBHOOK_PROCESS = "resend/webhook.process"`. Settings: `retries: RESEND_WEBHOOK_PROCESS_RETRIES`, a global concurrency limit and no key (writes commute), and the same guarded `onFailure` (`mark-failed`, `expectedCurrentStatus: Pending`).

Steps:

1. `load-delivery` → `executeLoadDeliveryActivity` (the existing, provider-agnostic activity).
2. `apply-email-delivered`, only when `event === ResendWebhookEvent.EmailDelivered` → `executeApplyEmailDeliveredWebhookActivity({ webhookDeliveryId })` in `workers/activities/email/`. It re-reads the row and parses `payload` with `resendEmailEventSchema` (`type`, `created_at` ISO datetime, `data.email_id`, `data.tags: record<string,string>` optional). It returns false when the tags are missing, the kind isn't `InvitationEmailKind.Invitation`, `InvitationResent`, or `InvitationReminder`, or `created_at` doesn't parse. Otherwise it calls `recordInvitationDelivered({ assessmentInvitationId, deliveredAt })` and returns its boolean.
3. `mark-delivery` → `processed` when applied, `ignored` otherwise.

`email.bounced`, `email.complained` and every other type are logged and marked `ignored`. v1 stores nothing new for them (see Open questions).

`src/server/services/assessment-invitations/record-invitation-delivered.ts` (beside `04`'s `record-invitation-opened.ts`) is one conditional `UPDATE … SET delivered_at = :at WHERE id = :id AND delivered_at IS NULL RETURNING id`. It returns whether a row changed and throws nothing for a missing row, since an assessment deleted by cascade is a normal miss.

---

## State handling

**Writes this PR introduces**

| Write | Guard | Idempotency | Retries / failure |
|---|---|---|---|
| Resend tags on outbound email | None; tags are inert metadata on a send that `04`/`07` already guard (eligibility under lock, then stamp `firstSentAt` / `invitationReminderSentAt` / `deadlineReminderSentAt` / `closureEmailSentAt`) | A retried send carries the same tags, so `07`'s idempotency key still matches; duplicate emails share an invitation id, and `deliveredAt` is still set once | Unchanged `sendEmail` error mapping; tags add no failure mode beyond Resend's own validation (`EmailSendRejectedError`) |
| `webhook_delivery` row (provider `resend`) | Svix signature valid and timestamp within 300 s, checked before any header or body is trusted | Unique `(provider, deliveryId)` on `svix-id`; a redelivery is `Duplicate` (200) or `DuplicatePending` (re-queued) | Svix retries any non-2xx with backoff; a DB error surfaces as 500 and is retried |
| Inngest event | Only after the row exists | `id: resend-webhook-<svix-id>` dedupes re-sends | A failed `send` → 500 → Svix redelivers → `DuplicatePending` → send again |
| `assessment_invitation.deliveredAt` | Tag kind ∈ invitation-link kinds; the row exists | `WHERE delivered_at IS NULL`: set once; replays, a second email's delivery, and resends are no-ops | Function retries; the update is safe to repeat; `onFailure` marks `failed` only from `pending` |
| `webhook_delivery.status` | `expectedCurrentStatus: pending` | A late run can't overwrite `processed` | As the GitHub processor |

`deliveredAt` never takes part in a transition, needs no assessment lock, and can't conflict with `transitionAssessment`: a delivery arriving after Accept or expiry still records a true fact. It is written regardless of status, and the builder decides what to show.

**Reads.** The builder is pure and reads no clock; the loader passes the one `now` it also uses for `actions` and `nextViewChangeAt`. Closure by time uses `02`'s `resolveAssessmentClock`, so the timeline flips to "Invitation expired" at the same instant the candidate's page view does, before the expiry job writes `expired` (at `expiresAt` / `dueAt` plus `ASSESSMENT_DEADLINE_GRACE_MS`, later with a claim hold). The job's write changes neither the stages nor their times. An open company tab re-renders at each boundary through `02`'s `RefreshAtInstant`: `expiresAt`, `dueAt`, and a live claim's end. No write reads the builder's output.

---

## Schema changes

```ts
export const webhookProviderEnum = pgEnum("webhook_provider", [
  "github",
  "cal_com",
  "resend",
]);

// assessment_invitation (02), gains:
    // First Resend `email.delivered` for an invitation-link email; set once.
    deliveredAt: timestamp("delivered_at"),
```

`WebhookProvider.Resend = "resend"` goes in `src/lib/enums/webhooks.ts` in the same change. No index: `deliveredAt` is only read with its row.

> After editing `schema.ts`, merge `origin/main`, then tell the user to run `bun run db:generate` and, when ready, `bun run db:migrate`.

---

## UI

**Company: `assessment-progress-timeline.tsx`** (org route `components/`) replaces `AssessmentMilestones` in the Timeline card of `assessment-detail-panel.tsx`. The card heading becomes "Assessment progress". `assessment-milestones.tsx` has no other caller and is deleted (the `AssessmentMilestones` *type* stays, because summaries use it).

```text
Assessment progress
 ✓ Invitation sent             Tue 8 Sep 2026, 2:00 PM PDT (21:00 UTC)
 ✓ Email delivered             Tue 8 Sep 2026, 2:01 PM PDT (21:01 UTC)
 ● Link opened                 Waiting since Tue 8 Sep 2026, 2:01 PM PDT (21:01 UTC)
 ○ GitHub connected
 ○ Accepted
 …
 Accept by Tue 15 Sep 2026, 5:00 PM PDT (00:00 UTC) · Times in America/Los_Angeles
```

- One `<ol>` row per stage, following the milestones idiom. The label comes from `ASSESSMENT_PROGRESS_STAGE_LABELS`, and the time from `04`'s `formatInvitationTime({ instant, timeZone: detail.displayTimeZone })` in `font-mono text-xs`, the same "zone with UTC beside" format the emails use.
- State icons (Phosphor, `/ssr`): `Done` `CheckCircle` `text-primary`; `Current` `ArrowCircleRight` on a `bg-muted` row with `font-medium`, showing "Waiting since …" from `currentSince`, or "Received at …" from `submissionReceivedAt` when it is set; `Upcoming` `Circle` `text-muted-foreground`; `Skipped` `MinusCircle` `text-muted-foreground` with "Not recorded"; `Closed` `XCircle` `text-destructive`.
- `FirstCommit` done shows no time, by design.
- The footer shows `acceptBy` or `dueAt` in `detail.displayTimeZone`, plus the zone name. It replaces both of `02`'s lines on the Timeline card, "Invitation expires …" and "Due …".
- The panel keeps what `02` put on it: `<RefreshAtInstant instant={detail.nextViewChangeAt} />`, so the timeline closes (or leaves "Received at …") without a reload, and the Cancel button on `isManager && detail.actions.canCancel`.
- Sub-components: `ProgressStageRow`, `ProgressFooter`. It is a server component with nothing clickable.

**Candidate:** no UI in this PR. The candidate's checklist (connect GitHub → accept → submit, with the due time) is their page view from `resolveCandidateAssessmentView` (`05`). Delivery and link-opened facts are company-facing only.

No shadcn installs. Semantic tokens only.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `assessment_invitation.deliveredAt`; `webhook_provider` gains `resend` |
| `src/lib/enums/webhooks.ts` | `WebhookProvider.Resend`; `ResendWebhookEvent` (`EmailDelivered`, `EmailBounced`, `EmailComplained`), TS-only |
| `src/lib/enums/assessments.ts` | `AssessmentProgressStageKey`, `AssessmentProgressStageState` |
| `src/lib/types/assessments.ts` | `AssessmentProgressFacts`, `AssessmentProgressInvitation`, `BuildAssessmentProgressInput` (with `submitRequestedAt`), `AssessmentProgressStage`, `AssessmentProgressView` (with `submissionReceivedAt`, no zone); `progress` on `AssessmentBusinessDetail` |
| `src/lib/constants/assessments.ts` | `ASSESSMENT_PROGRESS_STAGE_LABELS` (the zone fallback is `02`'s `ASSESSMENT_LEGACY_TIME_ZONE`) |
| `src/lib/types/email.ts` (`01`'s) | `EmailTag`; optional `tags` on `SendEmailInput` and `OutboundEmail` |
| `src/lib/constants/email.ts` (`01`'s) | `RESEND_TAG_ASSESSMENT_INVITATION_ID`, `RESEND_TAG_EMAIL_KIND`, `RESEND_WEBHOOK_PROCESS_RETRIES`, `RESEND_WEBHOOK_PROCESS_CONCURRENCY_LIMIT` |
| `src/server/services/email/send-email.ts` (`01`'s) | forward `tags` to the transport |
| `src/server/email/resend-email-transport.ts` (`01`'s) | pass `tags` to `resend.emails.send` |
| `src/server/email/console-email-transport.ts` (`01`'s) | print `tags` on the `[email]` header line |
| `src/server/services/assessment-invitations/send-invitation-email.ts` (`04`'s, with `07`'s kinds) | pass `assessment_invitation_id` and `email_kind` tags on every `sendEmail` call (`07`'s three link-mode branches if `07` merged first) |
| `src/lib/constants/inngest-events.ts` | `INNGEST_EVENT_RESEND_WEBHOOK_PROCESS` |
| `src/lib/schemas.ts` | `resendWebhookEnvelopeSchema`, `resendEmailEventSchema`, `resendWebhookProcessEventSchema` + inferred types |
| `src/lib/helpers/assessments/build-assessment-progress.ts` | **new**: pure builder |
| `src/server/services/assessments/helpers.ts` | `readAssessmentProgressFacts` (takes the already-read invitation row) |
| `src/server/services/assessments/load-assessment.ts` | `loadBusinessAssessment` builds and returns `progress` from the invitation row and the `now` it already uses for `actions` and `nextViewChangeAt` |
| `src/server/services/assessment-invitations/record-invitation-delivered.ts` | **new**: conditional `deliveredAt` write |
| `src/env.ts`, `.env.example` | `RESEND_WEBHOOK_SECRET` (server, optional, `whsec_` prefix) |
| `server/index.ts` | `app.route("/api/webhooks/resend", resendWebhookRoutes)` |
| `server/routes/resend-webhooks.ts` | **new**: ingress |
| `server/routes/github-webhooks.ts` | config's signature fields move under `signature` (HMAC scheme) |
| `server/lib/enums/webhooks.ts` | `WebhookSignatureScheme` |
| `server/lib/types/webhooks.ts` | `WebhookSignatureConfig`; `WebhookIngressConfig.signature` |
| `server/lib/constants/resend-webhooks.ts` | **new**: `svix-*` header names, `RESEND_WEBHOOK_TOLERANCE_SECONDS` |
| `server/lib/helpers/webhooks/log-delivery.ts` | switch on signature scheme |
| `server/lib/helpers/webhooks/verify-svix-signature.ts` | **new** |
| `server/lib/helpers/resend-webhooks/extract-delivery-facts.ts` | **new** |
| `workers/workflows/email/process-resend-webhook-delivery.ts` | **new**; registered in `workers/workflows/functions.ts` |
| `workers/workflows/inngest-client.ts` | event record gains the Resend process event |
| `workers/activities/email/apply-email-delivered-webhook.ts`, `to-inngest-error.ts` | **new** |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-progress-timeline.tsx` | **new** |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-panel.tsx` | render the timeline; fold `02`'s "Invitation expires …" and "Due …" lines into its footer; keep `RefreshAtInstant` and Cancel on `actions.canCancel` |
| `src/shared-components/assessment-milestones.tsx` | **deleted** (only caller replaced) |
| `tests/unit/assessments/build-assessment-progress.test.ts` | **new** |
| `tests/unit/github-app/verify-svix-signature.test.ts` | **new**: valid, tampered body, wrong secret, multiple `v1` entries, stale and future timestamps, missing headers |

---

## Key decisions

**One source of truth per audience.** The company timeline comes from `buildAssessmentProgress`; the candidate's checklist is their page view (`05`). Both read `02`'s time helpers, so they agree on every closure (README decision log, "Progress view split").

**`08` owns the tags.** The PR that reads the tags also writes them. `sendEmail` gains the parameter here, and the invitation send service sets the tags on every kind, so the send path and the webhook matcher can't drift across three PRs. Because `07` and `08` can merge in either order, whichever merges second adds the tags to the other's send paths.

**Stages are derived, not stored.** Apart from `deliveredAt` (and `firstOpenedAt` from `04`), every stage reads an existing fact. No stage table, no event log, nothing to backfill.

**`Skipped` is distinct from `Upcoming`.** A missing webhook or a lagging ingest must not make a candidate look stuck at a stage they are already past.

**Closure drops what can no longer happen.** A declined invitation shows how far the candidate got and then "Declined", not a column of unreachable circles.

**Time-based closure matches the candidate's page view.** The timeline shows "Invitation expired" before the expiry job writes `expired`, using the same helpers as `resolveCandidateAssessmentView`, so the company and candidate views never contradict each other. A live submit claim keeps both open: the candidate sees `submission_pending`, the company sees `Submitted` current with "Received at …".

**Time-based closures are dated at the deadline.** "Invitation expired" shows `expiresAt` and "Deadline passed" shows `dueAt`, before and after the job writes `expired`. `closedAt` for an expiry only records when the job ran, so using it would make the date jump by the grace period, a claim hold or an outage.

**`Submitted` is the judged instant.** It is the time `02` judged the submit at, which can be earlier than the finalize and than the pull request's opening. The timeline is ordered by stage, not time.

**`FirstCommit` is a fact without a time** (README, Progress stages). The disclosure the candidate accepted promises commit times stay private; the PR-opened date is disclosed and carries the time.

**Svix signatures verified with `node:crypto`.** No new package, and the Hono ingress stays independent of the email client that `01` builds only when a key exists.

**Match by tag, not by Resend `email_id`.** Tags come back in `data.tags` on every event, so no column stores the Resend id. The README schema adds only `deliveredAt`.

**Only invitation-link emails count as delivered.** A delivered "Invitation expired" email must not tick "Email delivered".

**The shared ingress gains a signature scheme instead of a bypass.** The Resend route could verify on its own and skip the helper, but then "verified before anything is read" would hold only by convention.

---

## Rejected alternatives

- **Extending `AssessmentMilestones` with more rows.** It filters out unreached rows and has no current, skipped or closed state, so a stuck candidate stays invisible.
- **A chart or Gantt timeline.** The README chose the milestones idiom; a new library would add a dependency for eight rows.
- **Storing a `progress_stage` column.** It is a second lifecycle column that drifts from `assessment.status`, which the state model forbids.
- **Recording delivery from the Resend send response.** A successful API call means accepted, not delivered, and a bounce would read as delivered.
- **Setting `deliveredAt` on every delivery (latest wins).** The stage is about the first time it reached the inbox; a conditional null-only write is idempotent without ordering logic.
- **Showing the first commit's time for workbench (V2) assessments.** V2 inherits V1's commit-time promise; one rule for every version is simpler.
- **A candidate checklist built from the stage builder.** It would be a second derivation of what `resolveCandidateAssessmentView` already decides for the candidate page.
- **Verifying with Resend's `webhooks.verify` or the `svix` package.** The first ties ingress to the email client; the second is a new dependency for about twenty lines of HMAC.
- **Tagging only kinds 1–3.** A per-kind tag decision at send time is a second copy of the delivery rule; tagging every kind and filtering at ingest keeps the rule in one place.

---

## Verification

1. `bun run check` passes; `db:generate` emits one column and one enum value.
2. `bun run test`: `build-assessment-progress` covers every row of the linear, state and closure tables above; `verify-svix-signature` passes its fixtures.
3. On the org detail page, a legacy `in_progress` assessment shows `Invited → GitHub connected → Accepted → Repository ready → First commit (current)` in UTC, and no invitation stages.
4. Ask the user to start the stack and point a Resend webhook at a tunnel to `/api/webhooks/resend`. Invite an address; confirm `Invitation sent` done and `Email delivered` current.
5. On delivery, confirm a `webhook_delivery` row with provider `resend` and status `processed`, `assessment_invitation.delivered_at` set, and the timeline advancing to `Link opened`, times in the invitation's zone.
6. Replay the delivery from the Resend dashboard; confirm the ingress answers 200 duplicate and `delivered_at` is unchanged. Resend the invitation; confirm the second `email.delivered` is marked `ignored` and `delivered_at` is unchanged.
7. POST with a tampered body, a wrong secret, and a 10-minute-old `svix-timestamp`; each gets 401 and no row.
8. Deliver to a bouncing address; confirm the delivery is logged `ignored` and the timeline stays at `Email delivered`.
9. As the candidate, open the link, connect GitHub, accept, open a PR and submit. After each step, confirm the company timeline advances, with `First commit` done and no time.
10. Following `02`'s Verification, Manual deadline tests, set a test invitation's `expires_at` to a whole-second instant a minute ahead, then run `bun run ops:send-deadline-jobs --assessment=<id>` (hand edits orphan the pending job, which would return `Stale`). With the company page open, confirm the timeline shows `Invitation expired` at `expiresAt` within a second of it, without a reload and before the invitation expiry job writes `expired` (at `expiresAt + 2 minutes`). After the job, reload and confirm the stages and the time are unchanged: still `expiresAt`, not `closedAt`. Repeat on an `in_progress` assessment with `due_at`: `Deadline passed` at `dueAt`, before and after the deadline expiry job.
11. **Live submit claim.** On an `in_progress` assessment, set `due_at` a minute ahead as in step 10 and submit before it, with the GitHub pull-request read failing transiently (`02`'s scenario S2). Past `due_at`, confirm the timeline is not closed, `Submitted` is current with "Received at {submitRequestedAt}", and Cancel is hidden. Retry the submit within the TTL: `Submitted` is done at `submitRequestedAt`. On a second assessment with no retry, confirm the company page refreshes at the claim end and shows `Deadline passed` at `dueAt`.
12. With `RESEND_API_KEY` unset, send an invitation; confirm the console transport's header line prints `tags=assessment_invitation_id:<id>,email_kind:invitation`. With a key, confirm the tags appear on the email in the Resend dashboard.
13. Decline one invitation and cancel an `in_progress` assessment; confirm the unreached stages are dropped and the closure is appended at `closedAt`.
14. Grep the diff: no "pipeline" or "reasoning graph" in progress code or copy.

---

## Open questions

- **Bounced and complained.** Proposed default for v1: log, mark `ignored`, store nothing. A `bouncedAt` column (a `Bounced` state on `EmailDelivered`, which makes a bad address obvious) is the natural next step, but it changes the README schema table.
- **`RESEND_WEBHOOK_SECRET` optional.** Proposed optional, mirroring `01`'s keyless console transport. Unset means every POST is 401 and `Email delivered` stays current until `Link opened` skips it.
- **Local webhook forwarding.** `bun run all` forwards GitHub through smee. Resend needs a public URL; a second smee channel (`RESEND_WEBHOOK_PROXY_URL`) is possible. Proposed default: none in this PR; test with a tunnel.
- **Out-of-order deliveries.** Two invitation emails delivered close together can arrive reversed, recording the later time. Proposed default: accept it (the brief's null-only rule); `LEAST(delivered_at, :at)` is the one-line alternative.
- **Invitations from the `02`→`04` window.** Rows written by `02`'s form before `04` sends email have no `firstSentAt`, so they show `Invitation sent` as current. That is true, since no email went out. Proposed default: no special case.
- **Delivery activities under `github-app/`.** `executeLoadDeliveryActivity` and `executeMarkDeliveryActivity` are provider-agnostic but live in `workers/activities/github-app/`. Proposed default: import them as-is; moving them to `workers/activities/webhooks/` is a separate refactor.
