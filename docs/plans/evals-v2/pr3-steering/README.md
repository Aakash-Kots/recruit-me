# PR 3 — Steering

Part of [evals-v2](../README.md). The build plan for the third PR of the series, checked against `main` at `e53e2f3`. It covers the design in [05](../05-steering.md), which adopts [eval-chain 05–08](../../eval-chain/README.md) under the new name.

Planned in four docs, and **shipped as one PR per doc**, in order. Each doc names its PR's title and what the run does once it merges.

| Part | PR | State |
|---|---|---|
| 01 | `feat(evals): steering incidents from the session record` | Merged as #206 (`afb0cac`), migration 0109 |
| 02 | `feat(evals): check the recording around steering incidents` | Merged as #208 (`9eecc34`), no migration |
| 03 | `feat(evals): judge Steering from incidents` | Merged as #211 (`266c4235`), migration 0110 |
| 04 | `feat(evals): steering report UI` | Planned, no migration |

After all four:

- a Steering run waits for the session record, finds **incidents** without a model, checks the recording around each one, asks the model narrow questions per incident, and computes `oversight`, `catching_mistakes` and `recovery` with a fixed rule;
- each dimension stores its rate ("caught 4 of 5") beside its level, and "Not enough evidence" when fewer than 2 incidents count;
- the result is stored but **ships "In calibration"**: the tile, report and cohort views show the incidents and rates, never the level;
- the report's Steering tab is an incident list, incidents are markers on the recording, and a Code issue says who wrote it;
- a run costs at most $2, checked before every direct model call;
- Steering offers "Re-run" when Code was re-run after it.

**Validation and release are the next PR**, not this one: hand-labelled fixtures, `eval:steering`, threshold tuning, and adding `steering` to `ASSESSMENT_EVALS_RELEASED` ([09](../09-validation.md)). It's blocked on recording fixtures by hand, and this PR is what makes them labellable.

## Docs

| # | Doc | Covers |
|---|---|---|
| 01 | [Incidents](01-incidents.md) | `loadCodeEvalIssues`, line attribution, the six finders, caps, the incident table, lineage pinning |
| 02 | [Recording check](02-recording-check.md) | Clip windows and merging, the Gemini call per clip, no-footage rules, the direct-call budget |
| 03 | [Judge and levels](03-judge.md) | Per-incident answers, the outcome table, the level rule and rates, the narrative, evidence keys, "In calibration", stale-upstream re-run |
| 04 | [Report UI](04-report-ui.md) | Tile rates, the incident list and evidence, recording jump and markers, Code's "who wrote it", re-run copy, calibration-only data, tour, skeletons |

Each part's tests pass on its own. Until 03 merges, the run still settles `NotAssessable`/`BeingRebuilt` after its last step.

## Corrections that cut across all four docs

eval-chain 05–08 were written on 2026-10-01, before the agentic data layer cut over and before PR 1 and PR 2. Each part doc has its own corrections. These apply everywhere:

1. **The session record is L1 rows, not the eval-chain 10 shape.**
   - `SessionRecord` (`src/lib/types/session-record.ts:81`) is `CaptureRowSet` plus `meta`, `sources` and `recording`. The rows are `sessions`, `turns`, `spans`, `codeChanges`, `commits`, `mediaCoverage` and `humanActions` (`src/lib/types/capture.ts:472`).
   - So read `edits` as `codeChanges`, `promptId` as `turnId`, and `occurredAt` as `resolvedAt ?? proposedAt`.
   - Text is never inline. Prompts, replies and patches are sha256 refs, loaded with `loadCaptureBodies({ scopeId, sha256s })` (`src/server/services/capture/load-capture-bodies.ts:26`), the way `label-prompt-intent-batch.ts:44` does it.
2. **There's no `step.invoke` in the repo yet.** The record build (`workers/workflows/session-record/build.ts`) is triggered by `assessment/evals.requested` and returns `{ sessionRecordId }`. Steering invokes it with the same data. It's idempotent (`read-or-claim`, one per assessment), so an invoke after the submit-time build has finished returns at once.
3. **The deleted judge plumbing needs a new home.**
   - `runEvidenceKeyJudge`, `resolve-eval-evidence-keys.ts` and `verify-evidence-key-citations.ts` went with Engineering process in #203.
   - Steering's two text calls use `createStructuredCompletion` (`src/server/ai/structured-completion.ts`) on `MODEL_ASSESSMENT_EVAL` (`src/lib/constants/models.ts:88`, unused today), with stage `LlmCallStage.AssessmentEval`. Key checking is new and Steering-only ([03](03-judge.md#6-evidence-keys)).
4. **The proxy doesn't see Steering's calls.** They're direct calls, so they bill the run themselves and check the budget first ([02](02-recording-check.md#5-the-direct-call-budget)). PR 1 Correction 7 deferred this to the first direct caller, which is this PR.
5. **"In calibration" and the stale-upstream re-run land here.** PR 1 Corrections 4 and 5 deferred both to "the first unreleased eval" and "the first downstream that reads its upstream". Steering is both now that Outcome is deferred ([05 → Release](../05-steering.md#release)).
6. **Outcome-fed incidents are out.** 05's "When Outcome lands" part waits for [03](../03-outcome.md). Until then incidents come from L1 and Code's issues only.

## The Steering run

`workers/workflows/assessment-evals/evaluate-steering.ts` today is `claim` → settle `NotAssessable`/`BeingRebuilt`. It becomes:

| Step | What it does | Doc |
|---|---|---|
| `claim` | Unchanged | — |
| `session-record` | `step.invoke(sessionRecordBuildFunction, { data: { assessmentId, headSha } })`, timeout `STEERING_RECORD_WAIT_TIMEOUT` (2 h). A null result means no capture scope: settle `NotAssessable`/`TooLittleAgentWork` | — |
| `pin-inputs` | Writes `session_record_id` and `upstream_attempts`, plus an `inputs_pinned` event | [01](01-incidents.md#8-lineage) |
| `build-incidents` | Loads the record, Code's issues and the baseline, then attributes, finds, caps and inserts. Returns keys and counts only | [01](01-incidents.md) |
| — | **Zero incidents:** score at once. Nothing is counted, so the run settles `TooLittleAgentWork` with no model call | [03](03-judge.md#overall) |
| `check-footage` | `checkRecordingObservationFootage({ sessionRecordId })`, plus the take-home rule. An unwatchable attempt writes `unavailable` on every incident and skips the clips | [02](02-recording-check.md#3-no-footage) |
| `list-incident-clips` | Writes `unrecorded` on incidents under 50% coverage, merges the rest into clips, and returns clip keys | [02](02-recording-check.md#2-incident-windows) |
| `observe-clip-<key>` × N | One Gemini call per clip, in turn, each one budget-checked. Writes `recording` onto its incidents | [02](02-recording-check.md) |
| `answer-incidents` | One structured call answers every incident. Writes `answers` | [03](03-judge.md#2-per-incident-answers) |
| `score` | Pure: outcomes, rates and levels from the rows | [03](03-judge.md#4-the-level-rule) |
| `narrate` | One structured call writes the summary, rationales, strengths and concerns around fixed levels | [03](03-judge.md#5-the-narrative) |
| `store` | `storeEvalRunResult`, then `announceEvalRunFinished` after commit | [03](03-judge.md#7-storing) |

- **Only keys and counts cross steps.** Incidents live in their table, and every step reloads what it needs, as the digest steps did.
- **The run's `onFailure` is unchanged** (`executeFailEvalRunActivity`).
- **Waiting doesn't hold a concurrency slot.** Inngest doesn't count a run parked on `step.invoke` toward the org and global limits.
- **Timing:** Code finishes well before the record's cutoff (~15 min after submit), so Steering mostly waits on the record. It then adds the clip calls: ~5–10 clips, ~30–60 s each, in turn.

## What goes

- **The old dimensions.** `SteeringDimension`'s four values and `STEERING_DIMENSIONS`' descriptors (`src/lib/constants/assessment-evals.ts:347-393`) are replaced ([03](03-judge.md#1-dimensions)).
- **`AssessmentEvalSettleReason.BeingRebuilt`** and its settle sentence (`constants/assessment-evals.ts:105`). Settled rows keep the sentence in `summary`, so nothing reads the value after this PR.
- **`NoObservableFootage`** (`enums/assessment-evals.ts:90`) and its settle sentence. Nothing sets it. [02](02-recording-check.md#7-what-goes) deletes it, and adds `TakeHome` in its place.
- **The catalog's Steering description** (`constants/assessment-evals.ts:36`) names the four old dimensions. It's rewritten for the three new ones.

## Migration

The agent edits `schema.ts` only. All of it is generated, with no hand fix. 01's share (the table, its pgEnum, the two lineage columns and `inputs_pinned`) shipped in 0109. 02 adds none. The rest comes with 03:

- on `assessment_eval_run`:
  - `recording_prompt_version` and `narrative_prompt_version`, integers, nullable ([03](03-judge.md#corrections-to-eval-chain-07));
  - `coverage`, jsonb, nullable ([03](03-judge.md#7-storing));
- the same three columns on `assessment_eval_run_attempt`, so a re-run's history keeps them.

You run `db:generate`, then `db:migrate`, for 03.

**Existing Steering runs** are all settled `NotAssessable`/`BeingRebuilt`. The re-run rule gains `NotAssessable` ([03](03-judge.md#re-running-settled-runs)), so after deploy `bun run ops:run-evals --assessment <id> --eval steering` judges an old submission. The UI doesn't offer it.

**No template rebuild.** Nothing here runs in the reviewer VM.

## Out of scope

- **Validation and release** (fixtures, `eval:steering`, threshold tuning, `steering` in `ASSESSMENT_EVALS_RELEASED`). They're the next PR ([09](../09-validation.md)).
- **Outcome-fed incidents** ([05 → When Outcome lands](../05-steering.md#when-outcome-lands-outcome-feeds-incidents)).
- **Ranking's reading of the rates** ([07](../07-ranking.md)). This PR stores them, and the tile shows them.
- **Showing every Code issue in the report** ([08](../08-candidate-report.md)). Code's report gains only the "who wrote it" line on its concerns ([04](04-report-ui.md#3-the-code-report)).
- **An `issues` column on `assessment_eval_run_attempt`** (PR 2 Correction 8).
- **Approach** ([eval-chain 11](../../eval-chain/11-approach.md)). It reads the same incidents later.
- **The E2B workbench.** Nothing here touches it.

## Deploy

- Run the migration before the server deploy. The new code reads `assessment_eval_incident`.
- No env changes. `GEMINI_API_KEY` and the OpenRouter key are already set for the recording observations and the copilot.
- Delete `IS_REPLAYED_EVERY_VISIT` before merging ([04](04-report-ui.md#7-tour)).

## Done when

Each part doc has its own list. Across the PR:

- `bun run check` passes.
- The migration applies with no hand fix.
- **On a dev submission** with a recorded timed attempt, a Code issue in agent-written lines, and a failed test the agent called done:
  - Steering completes with a `shipped_issue` and a `false_success` incident;
  - each incident has recording answers with moments that seek inside its clip;
  - the tile reads "In calibration" with rates and no level;
  - `cost_nano_usd` on the run rises once per model call, and `llm_usage` gains exactly one row per call, never two.
- A take-home submission completes with every incident's recording `unavailable`, and oversight reads "Not enough evidence" with the take-home note.
- A submission with almost no agent work settles `TooLittleAgentWork` with no model call.
- Re-running Code, then opening Steering, shows "Code changed since this ran" with a re-run button.
- No identifier from the old four dimensions remains in `src/`, `workers/` or `server/`.
