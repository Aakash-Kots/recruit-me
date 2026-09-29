# 05 — The `observed_workflow` eval

Series: [README](README.md)

## Context

This doc wires 02–04 into the eval pipeline as a fifth `AssessmentEval`. It answers *"How do they actually work?"* and rates four dimensions from 1 to 5.

It reuses everything R1–R3 built:
- the run table and its lifecycle;
- `buildEvalJudgeOutputSchema`;
- `runEvidenceKeyJudge` with its shown-set and DB citation checks;
- `settleEvalRun`, `storeEvalRunResult` and `ops:run-evals`.

What's new is a video map step in front of it and a new evidence-key kind, `O:`.

## Depends on

- **R1:**
  - `INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED` and the per-eval workflow skeleton (retries, org and global concurrency, `singleton` on `runId`, `onFailure` → `executeFailEvalRunActivity`, claim first, store last);
  - `resolveEvalEligibility`;
  - `ASSESSMENT_EVAL_CATALOG`, `ASSESSMENT_EVALS_AVAILABLE` and `ASSESSMENT_EVAL_SETTLE_SUMMARIES`.
- **R3 / R2:**
  - `run-evidence-key-judge.ts`;
  - `verify-evidence-key-citations.ts`, `classify-evidence-key.ts` and `to-eval-evidence-key.ts` (`parseEvalEvidenceKey`);
  - `resolve-eval-evidence-keys.ts`;
  - `build-eval-system-turn.ts`;
  - the `evaluate-ai-collaboration.ts` workflow shape (map with per-step failure isolation, then reduce, then judge).
- **A7:** `workers/workflows/assessment-recordings/finalize.ts`, and the `assessment_recording_coverage` stamp.
- **02–04** of this series.

## Design

### Enum, catalog, registries

- **Enum:** `observed_workflow` goes into **both** `assessmentEvalEnum` (`schema.ts` ~L318) and `AssessmentEval`, with identical values.
- **`ASSESSMENT_EVAL_CATALOG`** gains:
  - label "Observed workflow";
  - question "How do they actually work?";
  - description "Agent oversight, verification in practice, research and orientation, and focus and recovery, judged from the screen recording with every claim tied to a moment you can jump to."
- **Registries:**
  - `ASSESSMENT_EVALS_AVAILABLE` gains it;
  - `OBSERVED_WORKFLOW_PROMPT_VERSION = 1` joins `ASSESSMENT_EVAL_PROMPT_VERSIONS`;
  - `OBSERVED_WORKFLOW_DIMENSIONS` joins `ASSESSMENT_EVAL_DIMENSIONS`.
- **Brief toggle:** in the assessment setup wizard, the toggle is shown only when `screenRecordingRequired` is on. Turning recording off drops it from `enabledEvals`.

### Dimensions

`ObservedWorkflowDimension` is TS-only, in `src/lib/enums/assessment-evals.ts`. Each dimension has `EvalDimensionDefinition` level descriptors, like the other three evals.

| Key | Question | Leans on |
|---|---|---|
| `agent_oversight` | Did they read what the agent proposed before accepting it, and push back when it was wrong? | Review depth per decision, `rubberStampRate`, approval latency, post-turn review rate, rejects and steers |
| `verification_in_practice` | Did they check that things actually work? | Tests or the app run after edits, `verifiedAfterEditRate`, manual fixes after agent output |
| `research_and_orientation` | How did they get their bearings and fill gaps? | Brief reading, code exploration, docs and web research vs. asking the agent, `researchShare` |
| `focus_and_recovery` | Did they stay on the problem, and get unstuck well? | Idle and off-task time, the longest idle stretch, what followed stuck stretches |

- **Overlap with R2:** R2's `verification_of_ai_output` judges verification from **telemetry**: diff views, commands, edit retention. `agent_oversight` and `verification_in_practice` judge it from **the screen**. Both evals may say the same thing; that's expected. Their scope lines (06) say which source each rests on. Merging the two is deferred (README).
- **Level 5 vs level 1 anchors** for `agent_oversight`:
  - Level 5: "reads every non-trivial proposal, rejects or steers when wrong, reviews the full change after auto-accepted turns".
  - Level 1: "approves within seconds while looking elsewhere, never opens the change, prompts again straight after turns".

### Eligibility

- **`EvalEligibilityInput`** gains `screenRecordingRequired` and `recordingConsentVersion`, read from the assessment row by `load-eval-orchestration-context.ts`.
- **At creation,** `resolveEvalEligibility` settles `not_assessable` for `observed_workflow` when:
  - `screenRecordingRequired` is false → `AssessmentEvalSettleReason.NoRecording`;
  - the consent predates analysis (07) → `RecordingConsentPredatesAnalysis`.
- **In the pipeline,** after the finalize wait, the run settles `not_assessable` when:
  - `footageDeletedAt` is set → `FootageDeleted`, which a re-run long after submit can hit;
  - `coverageRatio < RECORDING_OBSERVATION_MIN_COVERAGE` (start at 0.3) → `LowRecordingCoverage`;
  - no window was observed → `NoObservableFootage`.
- Each new reason gets an `ASSESSMENT_EVAL_SETTLE_SUMMARIES` sentence.

### Finalize handshake

The eval must not read segments until A7's finalize has closed the takes, dropped pending segments and stamped coverage.
- A new event `INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZED = "assessment-recording/recording.finalized"` `{ assessmentId }`. It is typed in `workers/workflows/inngest-client.ts`, with its schema in `src/lib/schemas.ts`.
- `finalize.ts` gains a `step.sendEvent("announce-finalized", …)` after the `finalize` step.
- The eval workflow:
  1. `read-recording-stamp` (`findRecordingCoverageStamp`). If a stamp exists, carry on; this is always the case on a re-run.
  2. Otherwise `step.waitForEvent("await-recording-finalized", { event, match: "data.assessmentId", timeout: RECORDING_OBSERVATION_FINALIZE_WAIT })`. Set the wait to the upload grace plus a margin, about 30 minutes.
  3. On timeout, read the stamp again. If it's still missing, fail the run with a clear error. The purge stamps late, so a manual re-run recovers.

### Workflow

`workers/workflows/assessment-evals/evaluate-observed-workflow.ts` is modelled on `evaluate-ai-collaboration.ts`. It is triggered by `if: event.data.eval == 'observed_workflow'` and registered in `workers/workflows/functions.ts`.

```text
claim (exit on null)
→ read-recording-stamp / await-recording-finalized
→ check-footage          (settle FootageDeleted / LowRecordingCoverage)
→ list-windows           (02; returns bounds + omittedWindowCount only)
→ observe-window-<key>   × N, in turn, each try/caught and counted (03)
→ settle NoObservableFootage if 0 observed
→ roll-up-timeline       (04; never fails the run)
→ judge
→ store
```

- **Sequential windows,** as in R2, so a run never holds many large video calls open. Gemini's rate limits are per key.
- **Concurrency:** a separate global limit, `RECORDING_OBSERVATION_GLOBAL_CONCURRENCY`, on top of `ASSESSMENT_EVAL_ORG_CONCURRENCY`, because each run is heavy.
- **Cost:** each window adds its tokens to the run's `costNanoUsd`.

### Judge

- **Services:** `load-observed-workflow-inputs.ts` and `judge-observed-workflow.ts` in `src/server/services/assessment-evals/`. The judge calls `runEvidenceKeyJudge` with `observedWorkflowJudgeOutputSchema`, built via `buildEvalJudgeOutputSchema` with the 4 dimensions.
- **Messages:** `src/lib/helpers/assessment-evals/build-observed-workflow-messages.ts` uses the shared `buildEvalSystemTurn`. The user turn holds:
  - `<brief>`
  - `<coverage>`: observed share, gaps with reasons, omitted and undigested windows. The judge is told to lower confidence and say so in the summary when coverage is partial.
  - `<metrics>` (04)
  - `<timeline>`: phases with their `O:` keys (04).
  - `<decisions>`: one line per observed decision with its `O:` key, source, latency, telemetry outcome, review depth and `onScreen`.
  - `<observations>`: every step, unhooked moment, said-aloud note and notable note, one line each with its `O:` key. Capped by `RECORDING_OBSERVATION_JUDGE_INPUT_CHARS`; past the cap, steps are dropped before decisions.
- **Rules** added to the system turn:
  - Cite `O:` keys only.
  - Base `agent_oversight` on decisions, not on narrative.
  - Unobserved decisions are unknown, not bad.
  - Don't penalise an assessment where the brief made agent use optional and none was used. Rate `agent_oversight` from what exists, and say "little agent use observed".
  - Never comment on appearance, voice, accent, background or anything personal visible on screen.

### `O:` citations

- **Kind:** `EvalEvidenceKind.RecordingMoment`, with the ref `{ kind, windowOrdinal, index }`.
  - `toEvalEvidenceKey` emits `O:<windowOrdinal>.<index>`.
  - `parseEvalEvidenceKey` accepts `/^O:[1-9]\d*\.[1-9]\d*$/`.
- **Resolution:** `resolveEvalEvidenceKeys` gains an optional `{ runId, attempt }` scope. `O:` keys resolve against that attempt's window rows. They are unresolved without a scope, or when the index is missing.
- **Display:** `EvalCitationKind.RecordingMoment` is added. The citation view resolves an `O:` key to `{ at, label }` by reading the run's stored observations (06).

## Schema changes

- `assessment_eval` pgEnum gains `observed_workflow`.
- Nothing else here; 03 adds the observation table.
- The user runs `db:generate` and `db:migrate`.

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts`, `src/lib/enums/assessment-evals.ts` | `observed_workflow`, `ObservedWorkflowDimension`, `EvalEvidenceKind.RecordingMoment`, `EvalCitationKind.RecordingMoment`, new settle reasons |
| `src/lib/constants/assessment-evals.ts` | Catalog, available list, prompt version, dimensions, settle summaries |
| `src/lib/types/assessment-evals.ts` | `EvalEligibilityInput` fields, the `O:` ref type, the orchestration context |
| `src/lib/helpers/assessment-evals/resolve-eval-eligibility.ts` | Two creation-time rules |
| `src/lib/helpers/assessment-evals/to-eval-evidence-key.ts` | `O:` emit and parse |
| `src/server/services/assessment-evals/resolve-eval-evidence-keys.ts` | `O:` resolution with run scope |
| `src/server/services/assessment-evals/load-eval-orchestration-context.ts` | Read the recording flag and consent version |
| `src/server/services/assessment-evals/{load-observed-workflow-inputs,judge-observed-workflow}.ts` | New |
| `src/lib/helpers/assessment-evals/build-observed-workflow-messages.ts` | New |
| `src/lib/schemas.ts` | `observedWorkflowJudgeOutputSchema`, finalized event schema |
| `src/lib/constants/inngest-events.ts`, `workers/workflows/inngest-client.ts` | `recording.finalized` |
| `workers/workflows/assessment-recordings/finalize.ts` | Send `recording.finalized` |
| `workers/workflows/assessment-evals/evaluate-observed-workflow.ts` | New workflow |
| `workers/activities/assessment-evals/*` | Activities for `read-recording-stamp`, `list-windows`, `roll-up-timeline`, `judge-observed-workflow` |
| `workers/workflows/functions.ts` | Register |
| Setup wizard eval toggles | Hide unless recording is required |

## Verification

- `bun run check`.
- Unit:
  - eligibility rules;
  - `O:` round trip and malformed keys;
  - the messages builder (keys shown equal keys rendered; the cap drops steps before decisions);
  - the judge schema requires all 4 dimensions.
- Manual:
  1. Submit a recorded assessment. `recording.finalized` arrives about 10 minutes later, and the eval proceeds.
  2. `bun run ops:run-evals --eval observed_workflow --assessment <id>` on a finalized one completes, with cited dimensions and a cost set.
  3. A re-run after a simulated purge settles `FootageDeleted`.

## Open questions

- Should `agent_oversight` be `not_assessable` on its own (a null dimension) when there were no decisions at all? The judge contract requires every dimension today, so for now it is rated with a stated caveat.
