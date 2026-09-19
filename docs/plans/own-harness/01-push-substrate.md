# 01 — Push substrate

## Goal

An assessment can be issued with `environment = own_harness`, accepted under disclosure V3, and receive telemetry pushed with a per-assessment token through `POST /api/harness/telemetry`. The metrics rollup, prompt scoring and reasoning snapshots run over the pushed rows unchanged, and the metrics they produce say "not observed" rather than "zero" for every signal a harness cannot see. After this PR the whole path is exercisable with `curl` and nothing else.

## Depends on

- Nothing in this series.
- Existing: the workbench telemetry substrate (`docs/plans/workbench/04-telemetry-ingest.md`), agent sessions (`06a-agent-sessions-persistence.md`), the metrics rollup (`09a-metrics-rollup.md`) and prompt scoring (`09b-prompt-scoring.md`), all merged.
- Existing anchors: `src/lib/helpers/workbench/workbench-access-token.ts`, `src/server/services/workbench/helpers.ts` (`deriveSandboxAccessSecret`), `src/server/services/workbench/authenticate-sandbox.ts`, `server/middleware/sandbox-auth.ts`, `server/routes/workbench-daemon.ts`, `src/server/services/workbench/record-session-events.ts`, `record-agent-transcript.ts`, `record-workbench-prompts.ts`, `send-metrics-rollup.ts`, `ensure-default-worktree.ts`, `src/lib/helpers/workbench/compute-workbench-metrics.ts`.

---

### 1. Environment and disclosure

`AssessmentEnvironment` in `src/lib/enums/assessments.ts` gains `OwnHarness = "own_harness"`, twin to a new value on the `assessment_environment` pgEnum in `src/server/db/schema.ts`. `AssessmentDisclosureVersion` gains `V3 = 3`, and `resolveEnvironmentDisclosureVersion` (`src/lib/helpers/assessments/resolve-environment-disclosure-version.ts`) maps `OwnHarness` to `V3`; its switch is exhaustive, so `tsc` refuses to compile until the case exists.

A V3 entry is appended to `ASSESSMENT_VISIBILITY_DISCLOSURES` in `src/lib/constants/assessments.ts`. The V1 and V2 entries are not edited: a change of policy is a new entry, and V2 promises we see nothing outside the workbench, which V3 deliberately breaks. Copy to start from:

- Seen: the prompts you send your coding agent and when you send them; the agent's replies and the tools it ran on your behalf, including file edits, commands and searches, with secrets removed before we store them; which agent sessions you started, resumed and ended; your commits and pushes to the assessment repository.
- Not seen: your keystrokes, editor, terminal, browser or anything your agent did not do; anything before you connect the hooks or after you submit; your Claude account, its billing, or any credential the agent uses.

Own-harness assessments accept the V3 copy at accept time exactly as V2 is accepted today; the stored `disclosureVersion` on the assessment is what every later gate reads. `ASSESSMENT_ENVIRONMENT_LABELS` gains `OwnHarness: "Their own machine, instrumented"`, and the brief editor's environment selector (`src/app/org/[orgSlug]/briefs/[briefId]/components/brief-editor.tsx`) lists the new value with one sentence of help text saying the candidate installs a hook and nothing runs on our side.

### 2. Two predicates replace the environment and version gates

Fifteen sites compare `=== AssessmentEnvironment.Workbench` at HEAD and a handful more compare `=== AssessmentDisclosureVersion.V2`. Each one is a decision about whether an own-harness assessment participates, and each has to be made on purpose. Two helpers carry the decision so it is made once:

- `src/lib/helpers/assessments/is-instrumented-environment.ts` — true for `Workbench` and `OwnHarness`. `INSTRUMENTED_ASSESSMENT_ENVIRONMENTS` in `src/lib/constants/assessments.ts` is the same set as an array for `inArray` in SQL.
- `src/lib/helpers/assessments/has-behavioral-disclosure.ts` — true for any version at or above V2.

Sites that switch to the predicates, because own-harness rows must flow through them:

| Site | Today | After |
|---|---|---|
| `record-session-events.ts` environment gate | `!== Workbench → AssessmentNotFoundError` | `!isInstrumentedEnvironment` |
| `workers/workflows/assessments/freeze-repository.ts` | late-grace sleep + final rollup + final reasoning snapshot only for Workbench | for any instrumented environment |
| `src/server/services/assessments/submit-assessment.ts` | prompt-scoring send spread only for Workbench | for any instrumented environment |
| `src/server/services/workbench/list-reasoning-snapshot-candidates.ts` | SQL `eq(environment, Workbench)` | `inArray(environment, INSTRUMENTED_ASSESSMENT_ENVIRONMENTS)`; the final-run clock already falls back to `submittedAt`/`closedAt` when there is no sandbox row |
| `src/server/services/workbench/helpers.ts` `findWorkbenchAssessmentForOrganization` | Workbench only | instrumented; this gates the business events page and transcript viewer |
| `src/server/services/assessment-activity/load-assessment-dashboard.ts` disclosure switch | V1 / V2 | V3 takes the V2 branch and calls `loadWorkbenchDisclosure` |
| `src/server/services/recruiter-chat/build-assessment-tools.ts` | workbench tools registered on V2 | `hasBehavioralDisclosure`; without this the recruiter chat silently loses its tools on V3 |
| `src/lib/types/assessments.ts` `AssessmentDashboard` union | V1 / V2 members | V3 shares the V2 member's shape; the discriminant widens |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-panel.tsx` | `WorkbenchSection` on V2; "Workbench events" link on Workbench | predicates; wording is doc 06's job |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress.tsx` | `CandidateWorkbenchSection` on V2; `isWorkbenchOpenable` | predicate for the section; the openable flag stays Workbench-only |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/candidate-assessment-panel.tsx` | `isWorkbench` boolean | a three-way branch on environment so own-harness shows the connect card (§7) instead of "Open workbench" |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/events/components/session-events-panel.tsx` | hard-coded `SOURCE_FILTER_ORDER` | includes `Harness` |

Sites that stay strictly `=== Workbench` on purpose, because an own-harness assessment must never open a sandbox: `create-agent-session.ts`, `open-workbench.ts`, the candidate `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/layout.tsx`, and the workbench actions in `src/app/dashboard/actions.ts`. The one exhaustive `switch (environment)` gains an `OwnHarness` case, and `tsc` lists it.

`load-workbench-disclosure.ts` reports `hasSandbox: sandboxRow.length > 0`, which `resolve-workbench-disclosure.ts` reads to choose `NoActivity` when there is no metrics row. An own-harness assessment never has a sandbox row, so the field becomes `hasActivity`: true when a metrics row, any session event, or any agent session exists for the assessment. Until the first rollup writes a metrics row, own-harness renders `NoActivity`, which is the truth.

### 3. Provenance-aware metrics ship here, not in 06

`computeWorkbenchMetrics` treats several signals as real zeros when their events are absent. `activeMs`, `idleMs`, `diffReviewMs`, `diffReviewCount` and `reviewAfterTurnRate` are driven by browser heartbeats and diff dwell events; `workbenchCommitShare` is pushed-through-the-workbench commits over counted commits, which is zero, not null, when commits exist but no `branch_pushed` events do. Without a change, this PR ships a recruiter view stating "0% of commits from the workbench, 0 minutes active" as fact about a candidate who never had a browser or a sandbox.

`ComputeWorkbenchMetricsInput` (`src/lib/types/workbench.ts`) gains `presentSources: readonly SessionEventSource[]`. The helper nulls browser-derived fields unless `Browser` is present and nulls `workbenchCommitShare` unless `Daemon` is present. `recompute-workbench-metrics.ts` supplies the list from a new `src/server/services/workbench/count-session-events-by-source.ts`, a `groupBy(source)` count for one assessment (the grouped count in `list-business-session-events.ts` is the pattern; that service keeps its own split-by-kind query for the events page). Workbench assessments always have both sources, so their numbers do not move; the recruiter panel already renders `null` as absent under the existing null-versus-zero policy in `compute-workbench-metrics.ts`. Doc 06 adds the reason text.

### 4. Harness source

`SessionEventSource` in `src/lib/enums/workbench.ts` gains `Harness = "harness"`, twin to the `session_event_source` pgEnum in `schema.ts`. `SESSION_EVENT_SOURCES_BY_KIND` in `src/lib/constants/workbench.ts` changes from `Record<Kind, SessionEventSource>` to `Record<Kind, readonly SessionEventSource[]>`, and the survivor filter in `record-session-events.ts` becomes `.includes(emitter.source)`. In this PR `Harness` is allowed on the agent kinds only: `AgentSessionStarted`, `AgentSessionClosed`, `PromptSubmitted`, `AgentTurnCompleted`, `AgentTurnInterrupted`, `AgentTurnFailed`, `AgentToolUsed`. Doc 04 widens it to the editor kinds when an extension can honestly emit them.

The `SessionEventEmitter` union in `record-session-events.ts` gains `{ source: SessionEventSource.Harness; assessmentId: string }`. `sandboxId` on the inserted row stays null; the column is already nullable and nothing downstream reads it. `toSessionEventSource` accepts the value, so the source facet on the events page and the new count service pick it up with no further change.

### 5. Push token

The HMAC core of `src/lib/helpers/workbench/workbench-access-token.ts` (Web Crypto HMAC-SHA256, `v1.<base64url payload>.<sig>`, constant-time compare, expiry check) is generalized into `src/lib/helpers/common/sign-hmac-token.ts` and `verify-hmac-token.ts` over a caller-supplied payload schema. The workbench mint and verify keep their policy (sandbox and user binding, `WORKBENCH_ACCESS_TOKEN_TTL_MS`) as thin policy layers over the shared core. Two new payload schemas in `src/lib/schemas.ts`, beside `workbenchAccessTokenPayloadSchema`:

```ts
harnessPushTokenPayloadSchema  = { assessmentId, purpose: HarnessTokenPurpose.Push,  expiresAt }
harnessSetupTokenPayloadSchema = { assessmentId, purpose: HarnessTokenPurpose.Setup, expiresAt }
```

`HarnessTokenPurpose` lives in `src/lib/enums/harness.ts`. The setup purpose is used by doc 02's one-line install; it is declared here so the payload shape never changes. `deriveAssessmentPushSecret(assessmentId)` sits beside `deriveSandboxAccessSecret` in `src/server/services/workbench/helpers.ts`: an HMAC of `WORKBENCH_DAEMON_SECRET` over `"harness:" + assessmentId`, so a sandbox secret and a push secret for the same id can never coincide. `HARNESS_PUSH_TOKEN_TTL_MS` (30 days) and `HARNESS_SETUP_TOKEN_TTL_MS` (10 minutes) live in `src/lib/constants/harness.ts`.

Revocation needs no table. `isTelemetryIngestOpen` (`src/lib/helpers/workbench/is-telemetry-ingest-open.ts`) already accepts events only while the assessment is in progress or within `WORKBENCH_TELEMETRY_LATE_GRACE_MS` of submit or close, so a token outlives nothing that matters. Minting again from the dashboard is idempotent: same secret, new expiry, old tokens keep working until they expire, which is the behavior a candidate reinstalling on a second machine expects.

### 6. Ingest edge

`server/middleware/harness-auth.ts` mirrors `sandbox-auth.ts`: parse the bearer, call `authenticateHarness`, set `c.set("harness", { assessmentId })`, or return 401 with code `HARNESS_NOT_AUTHENTICATED`. `HarnessAuthEnv` is declared once in that file. `src/server/services/harness/authenticate-harness.ts` verifies the signature with the assessment's derived secret, loads the assessment, requires `environment = own_harness`, `purpose = push` and an open ingest window, and throws `HarnessNotAuthenticatedError` from `src/lib/errors/harness.ts` otherwise. The error response helper is `server/lib/helpers/api/to-daemon-error-response.ts`'s pattern under a new `to-harness-error-response.ts`.

`server/routes/harness.ts` is mounted at `/api/harness` in `server/index.ts`. `POST /telemetry`:

- `bodyLimit` at 2 MiB, the daemon's `TELEMETRY_BODY_LIMIT_BYTES`.
- `RateLimiterMemory` keyed by assessment id. Every tool call is one request for a hook-based client, so the ceiling is `HARNESS_TELEMETRY_RATE_LIMIT_PER_MINUTE = 600` in `src/lib/constants/harness.ts`, not the daemon's 120.
- `zValidator("json", harnessTelemetryBatchSchema)`: the daemon batch (`sentAt`, `events` ≤ 200, `transcript` ≤ 200) plus `sessions: [{ providerSessionId, provider, worktreePath? }]` so the route can upsert agent sessions before rows reference them.
- The daemon route's transaction body (session events, then transcript, then prompt records, then rollup after commit) moves into `src/server/services/workbench/ingest-telemetry-batch.ts`, used by both routes. The daemon route keeps its own auth and its `sandboxAssessmentId` binding.
- The response is sent before `sendWorkbenchMetricsRollup` runs. The rollup send already swallows its own failures; the harness must never wait on Inngest.

`requestLogger` in `server/middleware/logger.ts` logs method, path and status on 4xx and 5xx only, never bodies. That is restated in the route file as a checked invariant because hook bodies contain prompt text.

### 7. Agent sessions and the worktree

`assessment_agent_session.worktree_id` is NOT NULL and `create-agent-session.ts` is candidate-only, so a pushed session needs its own path in. `src/server/services/harness/ensure-harness-agent-session.ts`, called inside the ingest transaction for each entry in `sessions`:

1. Take `pg_advisory_xact_lock(hashtext(assessmentId || ':' || providerSessionId))`. Two first hooks for one unknown session arrive within milliseconds of each other; without the lock both miss the select and both insert.
2. Ensure the worktree. Exactly one per assessment, from `ensure-default-worktree.ts` extended with optional `path` and `branchName` overrides on `EnsureDefaultWorktreeInput`: path is the harness's working directory from the first session seen, branch is the repository default. Never a worktree per working directory; the recruiter view keys on the worktree and a candidate who opens the same clone from two shells is one worktree.
3. Insert `{ assessmentId, worktreeId, provider, providerSessionId, status: Idle, title: WORKBENCH_DEFAULT_SESSION_TITLE }` with `onConflictDoNothing` on the new partial unique index, then reselect by `(assessmentId, providerSessionId)`.
4. Enforce `HARNESS_MAX_SESSIONS_PER_ASSESSMENT = 50` under the same lock. Over the cap the batch is still accepted with a `rejectedCount`, the same 200 shape the closed-window path returns, so a client never retries into the cap.
5. If the session is `closed` and the batch says it resumed, set it back to `idle` before rows land: `record-agent-transcript.ts` skips status and title rollups for closed sessions, so a resumed session would otherwise stay closed forever.

### 8. Prompt text must be byte-identical in two places

`pair-prompts-to-transcript.ts` pairs a `prompt_submitted` event with its `user_prompt` transcript row by text equality. The event schema caps `text` at `WORKBENCH_PROMPT_TEXT_MAX_CHARS`; the transcript schema does not. The ingest service therefore computes one string per prompt (redacted with `redactSecrets`, then truncated once, with `textTruncated` set when it was) and writes that identical string to both rows in the same transaction. Doc 02's mapper and doc 03's CLI both call the same helper, `src/lib/helpers/harness/to-stored-prompt-text.ts`.

### 9. Candidate connect surface, minimal

`mintHarnessPushToken` in `src/app/dashboard/actions.ts`, beside `openAssessmentWorkbench`, through `createAuthenticatedAction`: ownership, `environment = own_harness`, `status = in_progress`, and `WORKBENCH_API_PUBLIC_URL` defined, else `HarnessNotConnectableError` (mirror of `SandboxConfigurationError`). It returns the push token, the setup token, and the API origin. `OwnHarnessSection` in `assessment-progress.tsx` shows the token and origin, an "events received" count from `count-session-events-by-source` (the harness bucket) and `firstActivityAt` from the metrics row when present. Doc 02 replaces the raw token with the one-liner; doc 06 finishes the card.

### 10. Consent and privacy posture

Everything V3 says we see is exactly what this route stores, and nothing else. Redaction with `redactSecrets` runs on every text field at the edge before a row is written; the on-device posture from `docs/plans/workbench/04-telemetry-ingest.md` is restored by the CLI in doc 03, and the V3 copy says secrets are removed "before we store them" rather than "before they leave your machine" for that reason. The route never logs a body. Tokens are bound to one assessment and die with its ingest window. The candidate can stop capture at any time by deleting the hook file, and the recruiter sees the gap as a coverage note (doc 06) rather than as silence.

## Schema changes

```ts
// src/server/db/schema.ts
export const assessmentEnvironmentEnum = pgEnum("assessment_environment", [
  "local",
  "workbench",
  "own_harness",
]);

export const sessionEventSourceEnum = pgEnum("session_event_source", [
  "browser",
  "daemon",
  "server",
  "harness",
]);

// assessment_agent_session: one row per harness session id, but only when the
// harness reported one — workbench sessions keep a null provider session id.
uniqueIndex("assessment_agent_session_provider_session_idx")
  .on(table.assessmentId, table.providerSessionId)
  .where(sql`${table.providerSessionId} is not null`),
```

Twin TS enums in the same change: `AssessmentEnvironment.OwnHarness` in `src/lib/enums/assessments.ts` and `SessionEventSource.Harness` in `src/lib/enums/workbench.ts`, with identical string values.

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`. Never run them, and never edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts` | Two pgEnum values; partial unique index on `assessment_agent_session` |
| `src/lib/enums/assessments.ts` | `AssessmentEnvironment.OwnHarness`, `AssessmentDisclosureVersion.V3` |
| `src/lib/enums/workbench.ts` | `SessionEventSource.Harness` |
| `src/lib/enums/harness.ts` | **new** — `HarnessTokenPurpose` |
| `src/lib/constants/assessments.ts` | V3 disclosure entry, label, `INSTRUMENTED_ASSESSMENT_ENVIRONMENTS` |
| `src/lib/constants/harness.ts` | **new** — TTLs, rate limit, session cap |
| `src/lib/constants/workbench.ts` | `SESSION_EVENT_SOURCES_BY_KIND` becomes per-kind arrays |
| `src/lib/errors/harness.ts` | **new** — `HarnessNotAuthenticatedError`, `HarnessNotConnectableError` |
| `src/lib/schemas.ts` | Push and setup token payloads, `harnessTelemetryBatchSchema` |
| `src/lib/types/workbench.ts` | `presentSources` on `ComputeWorkbenchMetricsInput`; `hasActivity` replaces `hasSandbox` |
| `src/lib/types/assessments.ts` | V3 member of the dashboard union |
| `src/lib/helpers/assessments/is-instrumented-environment.ts` | **new** |
| `src/lib/helpers/assessments/has-behavioral-disclosure.ts` | **new** |
| `src/lib/helpers/assessments/resolve-environment-disclosure-version.ts` | `OwnHarness → V3` |
| `src/lib/helpers/common/sign-hmac-token.ts`, `verify-hmac-token.ts` | **new** — extracted from the workbench token helper |
| `src/lib/helpers/workbench/workbench-access-token.ts` | Policy layer over the shared core |
| `src/lib/helpers/workbench/compute-workbench-metrics.ts` | Null browser-derived and push-derived fields by present sources |
| `src/lib/helpers/harness/to-stored-prompt-text.ts` | **new** — one redacted, truncated string for both rows |
| `src/server/services/workbench/helpers.ts` | `deriveAssessmentPushSecret`; `findWorkbenchAssessmentForOrganization` widens |
| `src/server/services/workbench/record-session-events.ts` | Harness emitter; predicate gate; `.includes` survivor filter |
| `src/server/services/workbench/recompute-workbench-metrics.ts` | Supplies `presentSources` |
| `src/server/services/workbench/count-session-events-by-source.ts` | **new** |
| `src/server/services/workbench/ingest-telemetry-batch.ts` | **new** — shared transaction body |
| `src/server/services/workbench/ensure-default-worktree.ts` | Optional `path` / `branchName` overrides |
| `src/server/services/workbench/load-workbench-disclosure.ts`, `resolve-workbench-disclosure.ts` | `hasActivity` |
| `src/server/services/workbench/list-reasoning-snapshot-candidates.ts` | `inArray` on instrumented environments |
| `src/server/services/harness/authenticate-harness.ts`, `mint-harness-tokens.ts`, `ensure-harness-agent-session.ts` | **new** |
| `src/server/services/assessments/submit-assessment.ts` | Prompt-scoring send for instrumented environments |
| `src/server/services/assessment-activity/load-assessment-dashboard.ts` | V3 branch |
| `src/server/services/recruiter-chat/build-assessment-tools.ts` | `hasBehavioralDisclosure` gate |
| `workers/workflows/assessments/freeze-repository.ts` | Grace and final rollup for instrumented environments |
| `server/middleware/harness-auth.ts` | **new** |
| `server/routes/harness.ts` | **new** — `POST /telemetry` |
| `server/lib/helpers/api/to-harness-error-response.ts` | **new** |
| `server/routes/workbench-daemon.ts` | Calls `ingestTelemetryBatch` |
| `server/index.ts` | Mounts `/api/harness` |
| `src/app/dashboard/actions.ts` | `mintHarnessPushToken` |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress.tsx`, `candidate-assessment-panel.tsx` | `OwnHarnessSection`; three-way environment branch |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-panel.tsx` | Predicate gates |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/events/components/session-events-panel.tsx` | Harness in the source facet |
| `src/app/org/[orgSlug]/briefs/[briefId]/components/brief-editor.tsx` | Environment option |
| `.env.example` | Note that `WORKBENCH_API_PUBLIC_URL` is also the harness ingest origin |
| `tests/unit/harness/*.test.ts` | **new** |

## Key decisions

- A third environment value, not a flag. Every exhaustive switch and every gate has to decide about own-harness on purpose, and the compiler enforces it.
- V3 is a new disclosure entry; V2 is never edited.
- The token is stateless and revoked by the ingest window. No token table, no revocation endpoint.
- One worktree per assessment for pushed sessions, keyed on the first working directory seen.
- Provenance-aware nulls ship in this PR so no recruiter ever sees a self-reported zero.
- The ingest transaction body is shared with the daemon route rather than copied.

## Rejected alternatives

- Posting as `daemon` with a fake sandbox id: hides provenance from every recruiter surface and would need a sandbox row to satisfy `authenticateSandbox`.
- A `harness_push_token` table: adds a write path and a revocation UI for a credential the status gate already kills.
- A worktree per working directory: the recruiter view keys on the worktree, and a candidate's shells are not separate worktrees.
- Rejecting batches over the session cap with 4xx: a retrying client would hammer the cap forever.
- Putting the metrics nulling in doc 06: it is a correctness fix, not presentation, and 01 is a shippable unit on its own.

## Verification

1. `bun run check` passes.
2. Vitest, `tests/unit/harness/`:
   - Token round-trip; expired; tampered payload; wrong assessment secret; version mismatch; setup token rejected by the push verifier and vice versa.
   - `authenticateHarness`: in progress accepted; submitted plus 14 minutes accepted; submitted plus 16 minutes rejected; `local` and `workbench` environments rejected.
   - `SESSION_EVENT_SOURCES_BY_KIND`: harness accepted on `prompt_submitted`, rejected on `workbench_heartbeat`.
   - `isInstrumentedEnvironment`, `hasBehavioralDisclosure`, `resolveEnvironmentDisclosureVersion(OwnHarness) === V3`.
   - `computeWorkbenchMetrics` nulls browser-derived fields when `Browser` is absent, nulls `workbenchCommitShare` when `Daemon` is absent, and is byte-for-byte unchanged on an existing workbench fixture when both are present.
   - `resolveWorkbenchDisclosure` with `hasActivity` true and false.
   - `toStoredPromptText` yields the same string for the event and transcript paths.
3. Manual, with the user's running stack (ask them to start it): issue a brief with the new environment, accept it and confirm the V3 copy renders, mint a token, `curl` one batch carrying `agent_session_started`, `prompt_submitted`, its `user_prompt` transcript row and `agent_turn_completed`. Confirm a metrics row with null active and commit-share fields, a pending `assessment_prompt`, and the recruiter panel rendering. Replay the same batch and confirm `duplicateCount`. Submit and confirm the freeze workflow sleeps the grace and runs the final rollup.

## Open questions

- Should the push token TTL be the brief's deadline rather than a fixed 30 days? The status gate makes the difference cosmetic.
- Whether `count-session-events-by-source` should replace the grouped count inside `list-business-session-events.ts` or sit beside it; the doc leaves it beside.
