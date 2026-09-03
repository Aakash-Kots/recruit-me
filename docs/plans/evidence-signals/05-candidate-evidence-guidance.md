# 05 — Candidate evidence guidance and manual resync

## Goal

Tell the candidate, in one place, what would let the platform check more of their claims — and let them trigger a resync after acting on it, instead of waiting for their next sign-in.

Every tip is derived from ingested data. Nothing on the card comes from anything the candidate types, so the card can never be a channel for stated evidence.

## Depends on

`01-contribution-activity.md` (reads `privateContributionsVisible`) and `02-organization-membership.md` (reads `github_organization`). It does **not** depend on `04`; the card can ship before the verdicts know about the new evidence, because the tips are about visibility, not verdicts.

---

## Scope

- **In:** a guidance card on the GitHub tab; a read model that derives tips; a manual resync action with rate limiting; a trigger discriminator on the ingestion request so sign-in and manual paths dedupe differently.
- **Out:** any change to what is ingested or adjudicated; the profile completeness meter (see "Rejected alternatives"); a resync cron (still the open question in `02-github-ingestion.md`).

---

## The guidance card

`EvidenceGuidanceCard` in `src/app/dashboard/github/components/evidence-guidance-card.tsx`, rendered by `github-panel.tsx` beneath `GithubLinkCard`, fed by `findEvidenceGuidance` in `src/server/services/verification/find-evidence-guidance.ts`.

The read model returns an `EvidenceGuidanceView`: a list of `EvidenceGuidanceTip` items, each `{ kind, href }`, plus the `unsupported` claim count. Copy lives in `EVIDENCE_GUIDANCE_TIP_COPY` in `src/lib/constants/verification.ts`, keyed by kind, so the card is a renderer and the service is a set of predicates:

| `EvidenceGuidanceTipKind` | Shown when | Link |
|---|---|---|
| `LinkGithub` | No `github_account` row. | `AppRoute.DashboardGithub` link flow (already on the page). |
| `SharePrivateContributions` | `privateRepositoryCount > 0` and `privateContributionsVisible = false`, or `privateContributionsVisible = false` and the resume lists an employer with no repositories in the window. | GitHub profile settings. Copy explains in one sentence that GitHub shares *counts only* — never repository names, code, or commit messages. |
| `MakeOrganizationMembershipPublic` | A resume employer matches no ingested organization. | The organization people page **only when** a matching organization login is already known from another candidate's ingestion; otherwise GitHub's general help page. The platform never guesses an organization URL from an employer name. |
| `ResyncAfterChanges` | Always, beneath the others, as the call to action for the button. | — |

The `unsupported` count renders with the sentence the fairness invariant implies: *these claims cost you nothing; they are what the steps above would let us check.* Wording is in the constants file, not the component.

`GithubLinkState` in `src/lib/enums/github.ts` already models linked vs unlinked; the card reads the same `GithubConnection` the link card does and adds one query for organizations and one for the `unsupported` count.

---

## Manual resync

### Trigger discriminator

`requestGithubAccountIngestion` in `src/server/services/github/request-account-ingestion.ts` today builds one idempotency id per profile per day. It gains a `trigger: GithubIngestTrigger` on its input:

```ts
export enum GithubIngestTrigger {
  SignIn = "sign_in",
  Manual = "manual",
}
```

- `SignIn` keeps the day key: `github-ingest-<profile>-<day>`.
- `Manual` uses an hour key: `github-ingest-<profile>-manual-<hourKey>`.

`auth-hooks.ts` passes `SignIn`. The function-level `singleton: { key: "event.data.candidateProfileId", mode: "skip" }` on `github-ingest-account` still bounds in-flight runs to one per profile regardless of trigger, so a manual request during a sign-in run is skipped by Inngest rather than queued.

### Action

`requestGithubResync` in `src/app/dashboard/actions.ts`, built with `createAuthenticatedAction`, no input schema beyond the session. It:

1. Consumes one point from a `RateLimiterRedis` keyed `github-resync:<userId>` with `GITHUB_MANUAL_RESYNC_LIMIT = 1` per `GITHUB_MANUAL_RESYNC_WINDOW_SECONDS = 3_600`, with the same `RateLimiterMemory` insurance the resume upload action uses. A `RateLimiterRes` rejection throws `GithubResyncRateLimitError`.
2. Loads the connection; throws `GithubAccountNotLinkedError` if there is none, `GithubSyncInProgressError` if `syncStatus === GithubSyncStatus.Syncing`.
3. Calls `requestGithubAccountIngestion({ userId, trigger: GithubIngestTrigger.Manual })`.

### Button

A "Resync now" button on `github-link-card.tsx` in the linked state, `cursor-pointer`, with optimistic UI: on click the sync status line shows *Queued* immediately, then reconciles to the real `syncStatus` on the next server render (the page already re-renders on navigation; a `router.refresh()` after the action resolves is enough). On error the line rolls back and the error message renders where `callbackErrorMessage` already does.

---

## Schema changes

None. The card reads columns `01` and `02` add; the resync writes nothing new.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/lib/enums/github.ts` | Add `GithubIngestTrigger`. |
| `src/lib/enums/verification.ts` | **new** — `EvidenceGuidanceTipKind`. |
| `src/lib/types/verification.ts` | **new** — `EvidenceGuidanceTip`, `EvidenceGuidanceView`. |
| `src/lib/constants/verification.ts` | Add `EVIDENCE_GUIDANCE_TIP_COPY`. |
| `src/lib/constants/github.ts` | Add `GITHUB_MANUAL_RESYNC_LIMIT`, `GITHUB_MANUAL_RESYNC_WINDOW_SECONDS`. |
| `src/lib/errors/github.ts` | Add `GithubSyncInProgressError`, `GithubResyncRateLimitError`. |
| `src/server/services/github/request-account-ingestion.ts` | Input gains `trigger`; id key depends on it. |
| `src/server/auth-hooks.ts` | Pass `GithubIngestTrigger.SignIn`. |
| `src/server/services/verification/find-evidence-guidance.ts` | **new** — read model. |
| `src/app/dashboard/actions.ts` | Add `requestGithubResync`. |
| `src/app/dashboard/github/components/evidence-guidance-card.tsx` | **new** |
| `src/app/dashboard/github/components/github-panel.tsx` | Render the card. |
| `src/app/dashboard/github/components/github-link-card.tsx` | Resync button and optimistic status. |
| `tests/unit/github/request-account-ingestion-key.test.ts` | **new** — if the key builder is extracted to a pure helper (`src/lib/helpers/github/build-ingest-idempotency-key.ts`), test day vs hour keys per trigger. |

---

## Key decisions

- **Tips are predicates over ingested data.** A tip that fires from something the candidate typed would be a stated-evidence channel with a friendlier name.
- **Hour-keyed manual dedupe plus a one-per-hour limiter.** The idempotency key stops a double-click from starting two runs; the limiter stops a candidate from spending the platform's GitHub budget in a loop. The limiter is the policy; the key is the safety net.
- **The button lives on the link card, not the guidance card.** The link card is where sync status is shown; a control that changes sync status belongs next to the thing it changes.
- **No cron in this PR.** Manual resync makes the "act, then resync" loop closable today. A scheduled resync is still wanted and still the open question in `02-github-ingestion.md`; it should reuse `GithubIngestTrigger` with a third value.

---

## Rejected alternatives

- **Adding these as steps to `computeProfileCompleteness`.** The completeness meter is about profile presence, and every step on it is completable by every candidate. A candidate with no private work would see an incomplete "share private contributions" step forever. Guidance is conditional; completeness is not.
- **A resync button that bypasses `singleton: skip`.** Cancelling an in-flight run to start another discards partially synced repositories for no benefit. The candidate sees *Syncing* and the button is disabled.
- **Guessing the organization URL from the employer name.** `github.com/orgs/acme/people` may be somebody else's organization; sending a candidate there to make a membership public they do not have is a confusing dead end. Only link when a matching login is already known.
- **A toast-only confirmation without status reconciliation.** The status line already exists; an optimistic transition on it is both simpler and truer.

---

## Verification

1. Unit test: `GithubIngestTrigger.SignIn` produces the existing day key unchanged (so sign-in dedupe behaviour is preserved), `Manual` produces the hour key.
2. Unit test for the guidance predicates with a fixture connection: no account → only `LinkGithub`; private repos and visibility off → `SharePrivateContributions`; employer with no matching org → `MakeOrganizationMembershipPublic` with `href` null when no login is known.
3. Clicking *Resync now* twice within an hour: the first returns and the status line shows *Queued* then *Syncing*; the second throws `GithubResyncRateLimitError` and the line rolls back.
4. Clicking during a `syncing` state throws `GithubSyncInProgressError` without consuming a rate-limit point (order the checks so the limiter is consumed last, or refund on the in-progress error — pick one and test it).
5. Signing in during a manual run does not start a second run (`singleton: skip`), visible in the Inngest dashboard.
6. `bun run check` passes.

---

## Open questions

- **Should the card also appear on the resume tab beside the verdicts?** That is where a candidate sees `unsupported` and asks why. A second placement, or a link from `claim-verdicts-card.tsx` to the GitHub tab, would both work; the read model supports either.
- **Does a manual resync need a visible "last requested" timestamp?** *Queued* reconciles to *Syncing* within seconds under normal load; under `GITHUB_INGEST_CONCURRENCY_LIMIT` pressure it may sit queued for minutes with nothing on screen explaining why.
- **Should the resync limiter be per profile rather than per user?** They are one-to-one today; the key should follow whichever one the ingestion singleton keys on, which is the profile.
