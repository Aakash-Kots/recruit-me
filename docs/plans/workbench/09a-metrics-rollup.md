# 09a — Metrics: Rollup, Disclosure & Metrics Panel

## Context

The first vertical slice of [`09-metrics-and-insights.md`](./09-metrics-and-insights.md). It ships the **behavioral rollup** — one recomputed `assessment_workbench_metrics` row per assessment — together with the **V2 disclosure branch** that every later workbench signal rides on, and the first two recruiter-visible components (the metrics panel and the coverage note) plus the candidate's after-submission mirror. There is no model call in this PR; every number is a count, a sum, a median or a ratio over rows the workbench already writes.

What it does **not** ship, deferring by sibling:

- `assessment_prompt`, prompt-row materialization, the prompt-quality judge, the Gemini route, the business transcript loader, the prompt timeline and the transcript viewer → [`09b`](./09b-prompt-scoring.md). `promptQualityMean` is declared here as a nullable column and stays `null` until 09b fills it.
- `assessment_reasoning_snapshot`, the cron-gated reasoning graph and the decision-flow view → [`09c`](./09c-reasoning-graph.md). 09c's final run is sent from the freeze step this PR adds, after the final rollup.
- Anything that talks to a recruiter → [`11`](./11-recruiter-assessment-chat.md).

`WorkbenchDisclosure.Available` is declared here with exactly two fields, `metrics` and `coverage`. 09b appends `prompts` and `sessions`; 09c appends `reasoning`. Each sibling adds its field to the same variant in its own PR — this doc names that seam so the siblings know what they own.

## Depends on

- `04-telemetry-ingest.md` (shipped as 04a/04b) — `assessment_session_event`, the event taxonomy and payload schemas, `recordSessionEvents`, the dwell machine's `startedAfter`, `branch_pushed.pushedShas`, `WORKBENCH_TELEMETRY_LATE_GRACE_MS`.
- `06-agent-sessions.md` (shipped as 06a/06b/06c) — `assessment_agent_session` / `assessment_agent_message`, `prompt_submitted` and the turn/tool events, `reportedCostNanoUsd`.
- `07-worktrees.md` — `assessment_worktree` rows (counted here, including deleted).
- `02-sandbox-platform.md` — `assessment.environment`, `AssessmentDisclosureVersion.V2`, `freeze-repository.ts`'s `terminate-sandbox` step, the `workbench-pause-idle-sandboxes` cron.
- Existing: `computeAssessmentMetrics` (`src/lib/helpers/assessments/compute-assessment-metrics.ts`), `loadBusinessAssessmentDashboard` / `loadCandidateAssessmentDashboard` (`src/server/services/assessment-activity/load-assessment-dashboard.ts`), `resolveDisclosureVersion`, `AssessmentMetricTiles` (`src/shared-components/assessment-metric-tiles.tsx`), the business detail components under `src/app/org/[orgSlug]/assessments/[assessmentId]/components/`.

## Reconciliation with what shipped (read before coding)

- **The daemon telemetry route is one transaction.** `server/routes/workbench-daemon.ts` `POST /telemetry` wraps `recordSessionEvents` and `recordAgentTranscript` in a single `db.transaction` and returns the ingest result. An `inngest.send` placed inside `recordSessionEvents` (where `04` reserved its "seam") would fire **before commit** — a rollup could start against rows that are then rolled back. The send moves to the two routes, after the write resolves (see **Trigger**). `04`'s "seam" wording should be read as "the route that calls the service", not the service body.
- **Server sandbox events never trigger a rollup.** Sandbox lifecycle transitions are written by `recordServerSessionEvent`, a separate service, so they do not pass through either route. Acceptable — they carry nothing metric-bearing — and stated so nobody adds a third send.
- **`numeric` is not imported in `schema.ts`.** `bigint`, `real`, `integer` are; the previous draft claimed `numeric` came in with `06`. Add the import here and verify `mode: "number"` against the pinned `drizzle-orm`.
- **`assessment_commit` is keyed by `assessment_repository_id`**, not `assessment_id`, and has no ingestion timestamp. The counted-commit read joins through `assessment_repository.assessment_id`. The counted filter (`isCandidateAuthored && !isBaseline && !isMergeCommit`) is the one `load-assessment-dashboard.ts` already applies; reuse it verbatim so the two coverage numbers can never disagree.
- **`toAssessmentDashboard`'s V2 branch falls through to V1's shape** today, there is no `audience` parameter, and `AssessmentDashboardV2` already exists in `src/lib/types/assessments.ts` carrying V1's fields. This PR gives V2 its own shape and adds the `audience` argument. `assessment-detail-panel.tsx` does not currently branch on `disclosureVersion`; it must.
- **Nobody in the repo uses Inngest `debounce`.** The established idiom is `inngest.send({ id })` dedup + `singleton: { key, mode: "skip" }`. The design below keeps `debounce`; verify it against the pinned `inngest ^3.54` and fall back as stated if it is missing.
- **`MetricTile` is a private sub-component** of `src/shared-components/assessment-metric-tiles.tsx`. Extract it before a second panel needs it.
- **Candidate paths use route groups.** The mirror renders in `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress.tsx`; `candidate-assessment-panel.tsx` in the same directory gates the loader on `ASSESSMENT_MIRRORED_STATUSES`.
- **`freeze-repository.ts`** runs `downgrade-collaborator` → `mark-frozen` → `terminate-sandbox` (the last is not env-guarded; the activity no-ops for a local assessment). The steps added here are guarded on `environment === workbench` because a 15-minute sleep on every local freeze is pointless.
- **`WORKBENCH_SANDBOX_CREATE_TIMEOUT_MS`** already exists in `src/lib/constants/workbench.ts` (used by the create path); the reaper hardening reuses it rather than adding a second constant.
- **No workbench event constants exist** in `src/lib/constants/inngest-events.ts`. The new event must also be added to the `InngestEvents` record in `workers/workflows/inngest-client.ts` and its payload schema to `src/lib/schemas.ts`.

---

## The rollup

### Trigger

Both ingest edges send the same event **after their write has committed**, when `acceptedCount > 0`:

```ts
await inngest.send({
  id: `workbench-metrics-rollup-${assessmentId}-${Math.floor(receivedAt.getTime() / 60_000)}`,
  name: INNGEST_EVENT_WORKBENCH_METRICS_ROLLUP,
  data: { assessmentId },
});
```

- `server/routes/workbench-daemon.ts` `POST /telemetry`: after `db.transaction` resolves, before the `c.json` response.
- `src/app/api/workbench/telemetry/route.ts`: after `recordSessionEvents` returns, before `NextResponse.json`.

The send is wrapped so a transient Inngest failure logs and does not fail the ingest response — a dropped rollup enqueue is recovered by the next batch or the final rollup; a failed daemon flush is a retry storm. A small helper `src/server/services/workbench/send-metrics-rollup.ts` (`sendWorkbenchMetricsRollup({ assessmentId, receivedAt })`) owns the id format and the swallow, so the two routes and 09b's score-success path build the id identically.

The minute-bucket `id` collapses the ~18 batches a minute a busy candidate produces (both edges) into at most one enqueue per minute — deduplication bounds *enqueues*, per the Inngest rule. The workflow's `debounce` then bounds *recompute*: a candidate mid-flow re-arms the timer with every batch, so the expensive full recompute runs once ~60 s after they pause, not once per batch.

### Workflow

`workers/workflows/workbench/rollup-metrics.ts`, `rollupWorkbenchMetricsFunction`, id `workbench-rollup-metrics`, registered in `workers/workflows/functions.ts`:

```ts
inngest.createFunction(
  {
    id: "workbench-rollup-metrics",
    retries: WORKBENCH_METRICS_ROLLUP_RETRIES,                                             // 3
    debounce: { key: "event.data.assessmentId", period: WORKBENCH_METRICS_ROLLUP_DEBOUNCE }, // "60s"
  },
  { event: INNGEST_EVENT_WORKBENCH_METRICS_ROLLUP },
  async ({ event, step }) => {
    await step.run("recompute", () =>
      executeRollupWorkbenchMetricsActivity({ assessmentId: event.data.assessmentId }),
    );
  },
);
```

`debounce` is a first-class Inngest v3 option; nothing in the repo uses it yet, so **verify against the pinned SDK** at implementation time. Fallback if it is unavailable: drop `debounce`, add `singleton: { key: "event.data.assessmentId", mode: "skip" }`, and accept at most one recompute per minute per assessment from the bucketed ids alone — the recompute is cheap enough that this is a cost note, not a correctness change. The activity returns `{ eventCount, computedThroughReceivedAt }`, never the rows.

### Activity and the pure computation

`workers/activities/workbench/rollup-workbench-metrics.ts` → `executeRollupWorkbenchMetricsActivity({ assessmentId })`:

1. Resolve the assessment; a `local` assessment or a missing row is a no-op returning zero counts (the trigger cannot fire for one, but the guard is cheap and honest).
2. Read, in one `Promise.all`: `assessment_session_event` for the assessment ordered by `occurredAt`; `assessment_agent_session` rows; `assessment_prompt` rows **if the table exists** — until 09b lands this read is absent and `prompts` is `[]`; `assessment_worktree` rows; and the counted candidate commits via `assessment_repository`.
3. Call the pure helper.
4. `upsertWorkbenchMetrics` (`src/server/services/workbench/upsert-workbench-metrics.ts`): `onConflictDoUpdate({ target: assessmentId })`, stamping `computedAt = now` and `computedThroughReceivedAt = max(receivedAt)` over the events read.

`src/lib/helpers/workbench/compute-workbench-metrics.ts`:

```ts
/** Recompute every behavioral metric for one assessment from its raw record. */
export function computeWorkbenchMetrics(input: ComputeWorkbenchMetricsInput): WorkbenchMetrics { … }
```

`ComputeWorkbenchMetricsInput` (`src/lib/types/workbench.ts`) carries `events: StoredSessionEvent[]` (the stored envelope + `occurredAt` + `receivedAt`), `sessions`, `prompts: ScoredPromptInput[]` (only `qualityScore`/`scoreStatus`; empty until 09b), `worktrees`, and `countedCommitShas: string[]`. `WorkbenchMetrics` is the row shape minus id/timestamps. The full recompute is deliberate: the rows are append-only and cheap to re-read (`(assessmentId, occurredAt)` and `(assessmentId, kind, occurredAt)` indexes from `04`), and a full recompute cannot drift the way an incremental counter can when a paused daemon flushes a late batch out of order.

### Every metric, defined

Counts are `0` when nothing matched; a rate or a mean is `null` when its denominator is empty — "did no reviewing" and "no turns to review" are different answers (`compute-assessment-metrics`'s rule).

| Column | Definition |
|---|---|
| `promptCount` | count of `prompt_submitted` events |
| `medianPromptGapMs` | median gap to the previous `prompt_submitted` **in the same `agentSessionId`**, by `occurredAt`; `null` with fewer than two prompts in any session |
| `medianPromptChars` | median of `prompt_submitted.charCount` |
| `activeMs` | present time minus idle time (below) |
| `idleMs` | Σ `idle_ended.idleMs` |
| `agentTurnCount` | count of turn-ending events (`agent_turn_completed` + `agent_turn_interrupted` + `agent_turn_failed`) — one per turn, matching `06`'s `turnCount` |
| `interruptCount` | count of `agent_turn_interrupted` |
| `failedTurnCount` | count of `agent_turn_failed` |
| `toolUseCount` | count of `agent_tool_used` events (interrupted tools emit none, per `06`) |
| `manualSaveCount` | count of `file_saved` events (editor saves through the daemon fs channel — hand edits, distinct from agent edits) |
| `manualLinesChanged` | Σ (`file_saved.linesAdded` + `linesRemoved`) |
| `terminalCommandCount` | count of `terminal_command_executed` events |
| `diffReviewMs` | Σ `diff_panel_dwell.ms` (the dwell machine already excludes background/collapsed/idle time) |
| `diffReviewCount` | count of `diff_panel_dwell` events (segments) |
| `reviewAfterTurnRate` | below; `null` when `completedTurnCount === 0` |
| `worktreeCount` | count of `assessment_worktree` rows (including deleted — they were real work) |
| `sessionCount` | count of `assessment_agent_session` rows (including closed) |
| `workbenchCommitShare` | below; `null` when there are no counted candidate commits |
| `promptQualityMean` | mean of `assessment_prompt.qualityScore` over `scoreStatus = scored`; `null` when none scored (always `null` until 09b) |
| `firstActivityAt`, `lastActivityAt` | min / max `occurredAt` across all events |
| `computedThroughReceivedAt` | max `receivedAt` of events in this recompute (the watermark) |
| `computedAt` | recompute time |

**`activeMs` (present minus idle).** Heartbeats fire every `WORKBENCH_HEARTBEAT_INTERVAL_MS` (15 s) while the document is visible (`04`), so each heartbeat vouches for a bounded slice of presence. Present time = Σ over consecutive heartbeats of `min(next.occurredAt − this.occurredAt, WORKBENCH_ACTIVE_HEARTBEAT_GAP_MS)` (30 s = 2× the interval); a larger gap (tab hidden, closed, paused) breaks the span rather than counting the absence. `activeMs = max(0, presentMs − idleMs)`. It is labelled as observed presence, not attested attendance; it cross-checks against `assessment_sandbox.lastActiveAt` (`04`'s integrity table) but this PR does not surface the mismatch (Open questions).

**`reviewAfterTurnRate`.** The dwell machine consumes one `startedAfter` per opened segment (`04`), so a `diff_panel_dwell` with `startedAfter = DiffRefreshReason.TurnCompleted` is, by construction, the first attentive read of the diff after a turn finished — no timestamp join required. Rate = (count of such dwells with `ms ≥ WORKBENCH_REVIEW_MIN_DWELL_MS`) ÷ (count of `agent_turn_completed`), capped at `1`.

**`workbenchCommitShare`.** Numerator = distinct SHAs that appear in some `branch_pushed.pushedShas` **and** are a counted candidate commit; denominator = counted candidate commits. This is the hybrid-coverage number the README promises: what share of the candidate's real commits came through the workbench, never penalizing the remainder. It is the one metric anchored to a source the candidate does not control — the SHA must be in `assessment_commit`, which comes from GitHub's webhooks — so an invented `pushedShas` entry raises the share of nothing.

Tests (`tests/unit/workbench/compute-workbench-metrics.test.ts`) drive the helper with hand-built fixtures: two sessions with interleaved prompts (median gap per session, not global); heartbeats with a hidden gap and an idle window (present time excludes the gap, minus idle); completed turns with and without a following qualifying dwell (rate numerator/denominator, the cap); pushed SHAs overlapping and disjoint with the commit set (share, and `null` with no commits); no scored prompts (`promptQualityMean` null); an empty assessment (all zeros and nulls, no throw).

### The final rollup

The two most valuable moments happen after Submit — the browser's `pagehide` beacon and the daemon's last flush before `terminate-sandbox` kills it, both inside `04`'s 15-minute late-grace window. `freeze-repository.ts` runs on submit and on cancel-while-in-progress (both terminal). After `terminate-sandbox`, guarded on `environment === workbench` (read once in a `load-assessment-environment` step, or reused from `mark-frozen`'s return if that activity returns it):

```text
step.sleep("await-late-telemetry", WORKBENCH_TELEMETRY_LATE_GRACE_MS)   // 15 min, existing constant
step.run("final-metrics-rollup") → executeRollupWorkbenchMetricsActivity({ assessmentId })
```

The sleep guarantees the last beacon and flush are in the table before the authoritative final recompute; because the recompute is idempotent, running it in addition to whatever the debounced path did is harmless. Sending from `submit-assessment.ts` instead is rejected because cancel needs it too and a bare send would not wait out the grace window. **09c appends one more step after `final-metrics-rollup`** (a `step.sendEvent` for the final reasoning snapshot); this PR leaves the tail open for it.

---

## Disclosure

`load-assessment-dashboard.ts` enforces visibility at the loader: `toAssessmentDashboard` switches on `resolveDisclosureVersion`, and its comment promises the switch stops compiling when a version is added until someone states what that version may carry. `02` added V2 with a V1-shaped branch; this PR replaces that branch.

```ts
export type AssessmentDashboard = AssessmentDashboardV1 | AssessmentDashboardV2;

export type AssessmentDashboardV2 = {
  disclosureVersion: AssessmentDisclosureVersion.V2;
  hasActivity: boolean;
  metrics: AssessmentMetrics;          // the code-shape metrics, unchanged
  workbench: WorkbenchDisclosure;      // the behavioral layer
};

export type WorkbenchDisclosure =
  | { kind: WorkbenchDisclosureKind.Available; metrics: WorkbenchMetricsView; coverage: WorkbenchCoverageView }
  | { kind: WorkbenchDisclosureKind.PendingSubmission }   // candidate, before submit
  | { kind: WorkbenchDisclosureKind.NoActivity };         // workbench never opened
```

`WorkbenchDisclosureKind` is a TS-only enum in `src/lib/enums/workbench.ts`. `WorkbenchMetricsView` maps the row into display types (nulls preserved for the dash rule). `WorkbenchCoverageView` carries `workbenchCommitShare` and the two counts behind it. V1 payloads are untouched: `AssessmentDashboardV1` never grows a `workbench` field, so a V1 component cannot render what it was never handed (the type-is-the-disclosure rule). **09b adds `prompts: WorkbenchPromptView[]` and `sessions: WorkbenchSessionSummary[]`; 09c adds `reasoning: ReasoningGraphView | null` — all on the `Available` variant.** `NoActivity` is resolved when the assessment has no `assessment_workbench_metrics` row and no `assessment_sandbox` row.

**The mirror, and its one deliberate break.** V1 established that the candidate sees exactly what the company sees, enforced by both loaders sharing `buildAssessmentDashboard`. For V2 the two loaders still share the builder, but the builder takes `audience: DashboardAudience` (TS-only enum in `src/lib/enums/assessments.ts`: `Business`, `Candidate`) and the V2 branch resolves `workbench` differently:

- **Business** (`loadBusinessAssessmentDashboard`): `Available` whenever there is workbench activity, at any status.
- **Candidate** (`loadCandidateAssessmentDashboard`): `Available` only once `status` is terminal (`submitted`/`completed`/`cancelled`); before that, `PendingSubmission`.

This resolves the README's open question toward **after-submission**: showing a candidate their own review-dwell metrics live would let them game the dwell timer and pad prompts mid-assessment. The break is a return-type rule, not a component flag: `PendingSubmission` is a distinct variant, so the candidate UI renders "available after you submit," never a peek. `NoActivity` renders neutrally (absence is neutral, README constraint 4), the same as V1's `hasActivity: false`. The V2 acceptance copy (`02`) already says "the company sees this during your assessment; you see your own copy after you submit."

---

## UI

Business side, in `src/app/org/[orgSlug]/assessments/[assessmentId]/components/`, rendered by `assessment-detail-panel.tsx` when `dashboard.disclosureVersion === V2 && dashboard.workbench.kind === Available` (today the panel does not branch on `disclosureVersion`; it must). The candidate mirror reuses the same components from `assessment-progress.tsx` once its payload is `Available` — no separate candidate components, the mirror is structural.

```text
components/
├── workbench-metrics-panel.tsx     behavioral tiles + the advisory label
└── workbench-coverage-note.tsx     workbenchCommitShare, hybrid-tolerant wording
```

**`workbench-metrics-panel.tsx`** reuses the `MetricTile` pattern (a `Card`/`CardContent`, `font-mono` value, an em dash for `null`). Since a second panel now needs it, the tile is extracted to `src/shared-components/metric-tile.tsx` and `assessment-metric-tiles.tsx` imports it from there (shared composed UI used by more than one page lives in `src/shared-components/`). Tiles: active time, prompts, median prompt gap, prompt-quality mean (renders the dash until 09b), agent turns (interrupts/fails as detail), tool uses, diff review time, review-after-turn rate, manual lines changed, terminal commands, worktrees, sessions. The fixed advisory label above the tiles: **"Workbench signals — advisory. Observed behavior, not a score; the human review decides."**

**`workbench-coverage-note.tsx`** renders `workbenchCommitShare` in neutral, hybrid-tolerant words: **"N% of counted commits were pushed from the workbench."** with a one-line explanation that local work still counts and is simply not observed here. `null` renders "No commits yet"; it never says "only" or frames the remainder as a gap.

Phosphor icons only; semantic tokens only; there is nothing clickable in this PR's components.

---

## Operations

**Reaper hardening.** `02`'s `workbench-pause-idle-sandboxes` cron already sweeps and terminates sandboxes for assessments in terminal statuses. This PR hardens `workers/activities/workbench/pause-idle-sandboxes.ts` to also: terminate a sandbox stuck in `creating` past the existing `WORKBENCH_SANDBOX_CREATE_TIMEOUT_MS`, setting `failureReason`; and reconcile a row the provider reports gone (`readRuntimeStatus`) to `terminated`. Cleanup, not new behavior; it keeps the idle-and-terminal invariant true so the final rollup runs against a settled sandbox. No new workflow.

**Raw-event retention.** Business-platform `09-operations.md` draws the line: platform-owned rows *not linked to a person* are purged on a daily cron; everything *about an identifiable person* cascades from `candidate_profile` and is deleted when the account is, never on a timer. `assessment_session_event` and `assessment_workbench_metrics` are candidate data, so: **no TTL; they live as long as the assessment.** Heartbeat compaction stays deferred with `04`; if ever added, a daily cron deleting `workbench_heartbeat` events older than N days *whose assessment has a final rollup*, never a blanket TTL.

---

## Schema changes

In `src/server/db/schema.ts`, beside `assessment_agent_session` (add `numeric` to the `drizzle-orm/pg-core` import):

```ts
// One row per assessment, full recompute on every rollup. Rates and means are
// nullable: an empty denominator is "no data", not "did it badly".
export const assessmentWorkbenchMetrics = pgTable("assessment_workbench_metrics", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  assessmentId: text("assessment_id").notNull().unique()
    .references(() => assessment.id, { onDelete: "cascade" }),
  promptCount: integer("prompt_count").notNull().default(0),
  medianPromptGapMs: bigint("median_prompt_gap_ms", { mode: "number" }),
  medianPromptChars: integer("median_prompt_chars"),
  activeMs: bigint("active_ms", { mode: "number" }).notNull().default(0),
  idleMs: bigint("idle_ms", { mode: "number" }).notNull().default(0),
  agentTurnCount: integer("agent_turn_count").notNull().default(0),
  interruptCount: integer("interrupt_count").notNull().default(0),
  failedTurnCount: integer("failed_turn_count").notNull().default(0),
  toolUseCount: integer("tool_use_count").notNull().default(0),
  manualSaveCount: integer("manual_save_count").notNull().default(0),
  manualLinesChanged: integer("manual_lines_changed").notNull().default(0),
  terminalCommandCount: integer("terminal_command_count").notNull().default(0),
  diffReviewMs: bigint("diff_review_ms", { mode: "number" }).notNull().default(0),
  diffReviewCount: integer("diff_review_count").notNull().default(0),
  reviewAfterTurnRate: numeric("review_after_turn_rate", { precision: 5, scale: 4, mode: "number" }),
  worktreeCount: integer("worktree_count").notNull().default(0),
  sessionCount: integer("session_count").notNull().default(0),
  workbenchCommitShare: numeric("workbench_commit_share", { precision: 5, scale: 4, mode: "number" }),
  promptQualityMean: numeric("prompt_quality_mean", { precision: 3, scale: 2, mode: "number" }),
  firstActivityAt: timestamp("first_activity_at"),
  lastActivityAt: timestamp("last_activity_at"),
  computedThroughReceivedAt: timestamp("computed_through_received_at"),
  computedAt: timestamp("computed_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
});
```

No `pgEnum` in this PR. `WorkbenchMetrics` and the row type `AssessmentWorkbenchMetrics` (`src/server/db/types.ts`) are named types.

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `assessment_workbench_metrics`; import `numeric` |
| `src/server/db/types.ts` | `AssessmentWorkbenchMetrics` |
| `src/lib/enums/workbench.ts` | TS-only `WorkbenchDisclosureKind` |
| `src/lib/enums/assessments.ts` | TS-only `DashboardAudience` |
| `src/lib/types/workbench.ts` | `WorkbenchMetrics`, `ComputeWorkbenchMetricsInput`, `StoredSessionEvent`, `ScoredPromptInput`, `WorkbenchDisclosure`, `WorkbenchMetricsView`, `WorkbenchCoverageView` |
| `src/lib/types/assessments.ts` | `AssessmentDashboardV2` gets its own shape; `AssessmentDashboard` is the union |
| `src/lib/schemas.ts` | `workbenchMetricsRollupEventSchema` (payload `{ assessmentId }`) |
| `src/lib/constants/workbench.ts` | `WORKBENCH_METRICS_ROLLUP_DEBOUNCE`, `WORKBENCH_METRICS_ROLLUP_RETRIES`, `WORKBENCH_ACTIVE_HEARTBEAT_GAP_MS`, `WORKBENCH_REVIEW_MIN_DWELL_MS` |
| `src/lib/constants/inngest-events.ts` | `INNGEST_EVENT_WORKBENCH_METRICS_ROLLUP = "workbench/metrics.rollup"` |
| `workers/workflows/inngest-client.ts` | the event in the `InngestEvents` record |
| `src/lib/helpers/workbench/compute-workbench-metrics.ts` | **new** — pure, full recompute |
| `src/server/services/workbench/send-metrics-rollup.ts` | **new** — id format + swallow |
| `src/server/services/workbench/upsert-workbench-metrics.ts` | **new** — the rollup upsert |
| `src/server/services/assessment-activity/load-assessment-dashboard.ts` | `audience`; the V2 branch and its workbench resolution |
| `server/routes/workbench-daemon.ts` | send after the transaction commits |
| `src/app/api/workbench/telemetry/route.ts` | send after `recordSessionEvents` returns |
| `workers/workflows/workbench/rollup-metrics.ts` | **new**; registered in `workers/workflows/functions.ts` |
| `workers/activities/workbench/rollup-workbench-metrics.ts` | **new** |
| `workers/workflows/assessments/freeze-repository.ts` | `await-late-telemetry` + `final-metrics-rollup`, guarded on `environment` |
| `workers/activities/workbench/pause-idle-sandboxes.ts` | reaper hardening |
| `src/shared-components/metric-tile.tsx` | **new** — extracted `MetricTile` |
| `src/shared-components/assessment-metric-tiles.tsx` | import `MetricTile` from the new file |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/components/workbench-metrics-panel.tsx`, `workbench-coverage-note.tsx` | **new** |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-panel.tsx` | branch on `disclosureVersion`; render the workbench section on V2 |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress.tsx` | the after-submission candidate mirror |
| `tests/unit/workbench/compute-workbench-metrics.test.ts` | **new** |

No new packages, no new env vars.

---

## Verification

1. `bun run check` passes; the unit test file passes. After the user runs `bun run db:generate` and `bun run db:migrate`: the migration creates `assessment_workbench_metrics` with the `assessmentId` unique.
2. `computeWorkbenchMetrics` fixtures: per-session median gaps; a heartbeat stream with a hidden gap and an idle window gives the expected `activeMs`; completed turns with/without a qualifying dwell give the right `reviewAfterTurnRate` (and the `1` cap); overlapping and disjoint pushed-SHA sets give the right `workbenchCommitShare` (and `null` with no commits); an empty assessment is all zeros/nulls with no throw.
3. Open a workbench, run a few prompts and turns, edit and save a file, review the diff, run a terminal command, push a branch; wait ~60 s idle: one metrics row appears whose counts match the events, `workbenchCommitShare` reflects the pushed SHAs once the webhook lands, and `computedThroughReceivedAt` is recent.
4. Keep working: the row is recomputed (not duplicated), `computedAt` advances, and re-sending the event by hand changes nothing.
5. Kill the daemon mid-batch so a transaction rolls back: no rollup event is sent for that batch (inspect the Inngest dev UI).
6. As a business member on a V2 assessment: the tiles and the coverage note render with the advisory label; the prompt-quality tile shows a dash. On a V1 assessment: no workbench section, and the payload carries no `workbench` field.
7. As the candidate on the same V2 assessment before submitting: "available after you submit." After submitting: the same tiles as the business side.
8. Submit: after ~15 minutes the final rollup has run against the terminated sandbox and the last beacon/flush events are included. Cancel-while-in-progress does the same. A local assessment's freeze does not sleep.
9. Reaper: a sandbox stuck `creating` past the timeout is terminated with a `failureReason`; a gone sandbox is reconciled to `terminated`.

## Open questions carried to 09b / 09c / ops

- **`reviewAfterTurnRate` threshold and denominator.** `WORKBENCH_REVIEW_MIN_DWELL_MS` and "completed turns" as the denominator are judgement calls; a turn that ends the assessment has no next prompt and still counts if a dwell followed. Calibrate against real sessions.
- **Surfacing integrity mismatches.** Computable here (heartbeats with no connected daemon, `pushedShas` GitHub never saw, `file_saved` lines larger than the diff); not surfaced. Follow-up, admin-only first.
- **`debounce` availability** in the pinned SDK — resolved at implementation time, fallback stated above.
- **Heartbeat compaction** — deferred with `04`.
- **Spend attribution** (`llm_usage` has no `assessmentId`) — affects 09b/09c/11, not this PR.
