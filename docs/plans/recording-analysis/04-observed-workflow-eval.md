# 04 — The `observed_workflow` eval

Series: [README](README.md)

## Context

This doc wires 02–03 into the eval pipeline as a fifth `AssessmentEval`, and puts it in front of recruiters. It answers *"How do they actually work?"* and rates four dimensions from 1 to 5. It ships as one PR with four parts:
1. **Storage.** The observation table that persists 03's in-memory results per run attempt.
2. **The eval.** Enum, catalog, rubric, eligibility, the finalize handshake, the workflow, the judge and `O:` citations.
3. **Disclosure.** Recording consent V2. The eligibility rule settles every V1-consented assessment `not_assessable`, so without V2 in the same PR nothing could be tested end to end.
4. **Answer board UI.** The tile, the eval sheet's Timeline and Agent decisions sections, and Jump-to-moment. Adding `EvalCitationKind.RecordingMoment` forces `eval-citation-list.tsx` to render it anyway, and registering the eval makes it recruiter-visible.

It reuses everything R1–R3 built:
- the run table and its lifecycle;
- `buildEvalJudgeOutputSchema`;
- `runEvidenceKeyJudge` with its shown-set and DB citation checks;
- `settleEvalRun`, `storeEvalRunResult` and `ops:run-evals`.

What's new is a video map step in front of it and a new evidence-key kind, `O:`.

**Merge gate:** 03's calibration targets are met before this merges, because this PR makes the eval visible to recruiters.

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
  - the `evaluate-ai-collaboration.ts` workflow shape (map with per-step failure isolation, then reduce, then judge);
  - `store-ai-collaboration-digest.ts` and the `assessment_ai_collaboration_digest` table (`schema.ts` ~L2153), prior art for the observation table.
- **A1 eval UI** in `src/app/org/[orgSlug]/assessments/[assessmentId]/components/`:
  - `assessment-eval-band.tsx`, `assessment-eval-detail.tsx` (`listEvalScopeLines`);
  - `eval-citation-list.tsx`, `eval-dimension-chart.tsx`;
  - `assessment-section-sheet.tsx`, driven by the `section` search param, with `AssessmentDetailSection` in `src/lib/enums/assessments.ts`;
  - `assessment-detail-body.tsx`;
  - data from `src/server/services/assessment-evals/load-assessment-evals.ts` and `src/lib/helpers/assessment-evals/to-assessment-eval-run-view.ts`.
- **A6 recording UI:**
  - `assessment-recording-detail.tsx` and `src/shared-components/recording-player.tsx`;
  - `useRecordingSeek` (`src/hooks/use-recording-seek.ts`);
  - `src/lib/helpers/assessment-recordings/resolve-recording-seek.ts`.
- **A7:** `workers/workflows/assessment-recordings/finalize.ts`, and the `assessment_recording_coverage` stamp.
- **Recording consent:**
  - `ASSESSMENT_RECORDING_CONSENTS` and `ASSESSMENT_RECORDING_CONSENT_VERSION` in `src/lib/constants/assessment-recordings.ts`;
  - `AssessmentRecordingConsentVersion`;
  - `resolve-recording-consent.ts`;
  - `assessment.recording_consent_version`.
- **02–03** of this series.

## Design

### Storage

The new table `assessment_recording_observation` mirrors the R2 digest table:

| Column | Type | Notes |
|---|---|---|
| `id` | text pk | |
| `runId` | fk → `assessment_eval_run`, cascade | |
| `attempt` | integer | Re-runs never read an older attempt's rows |
| `assessmentId` | fk → `assessment`, cascade | |
| `scope` | pgEnum `recording_observation_scope`: `window`, `timeline` | |
| `windowKey` / `windowOrdinal` | text / integer, null on `timeline` | |
| `startedAt` / `endedAt` | timestamp | Wall clock of the window |
| `promptVersion`, `modelId`, `providerSlug` | | |
| `observation` | jsonb `StoredWindowObservation \| StoredTimeline` | |
| `inputTokens`, `outputTokens` | integer | Beside `llm_usage`, for a per-run cost read |
| `createdAt` | timestamp | |

- Unique `(runId, attempt, windowKey) where scope = 'window'` and `(runId, attempt) where scope = 'timeline'`, plus an index on `assessmentId`.
- The DB-backed enum `recording_observation_scope` needs a `pgEnum` **and** the TS `RecordingObservationScope`, with identical values.
- **Text outlives footage:** these rows are text, so they survive the retention purge, like `assessment_recording_coverage` does. They go when the assessment is deleted (cascade). They hold short descriptions only, and never frames.
- `src/server/services/recording-observations/store-recording-observation.ts` writes one window or timeline row.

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
- **Brief toggle:** in the assessment setup wizard, the toggle is shown only when `screenRecordingRequired` is on. Turning recording off drops it from `enabledEvals`. The toggle carries a one-line note that candidates are told their recording is analysed by Google Gemini.

### Dimensions

`ObservedWorkflowDimension` is TS-only, in `src/lib/enums/assessment-evals.ts`. Each dimension has `EvalDimensionDefinition` level descriptors, like the other three evals.

| Key | Question | Leans on |
|---|---|---|
| `agent_oversight` | Did they read what the agent proposed before accepting it, and push back when it was wrong? | Review depth per decision, `rubberStampRate`, approval latency, post-turn review rate, rejects and steers |
| `verification_in_practice` | Did they check that things actually work? | Tests or the app run after edits, `verifiedAfterEditRate`, manual fixes after agent output |
| `research_and_orientation` | How did they get their bearings and fill gaps? | Brief reading, code exploration, docs and web research vs. asking the agent, `researchShare` |
| `focus_and_recovery` | Did they stay on the problem, and get unstuck well? | Idle and off-task time, the longest idle stretch, what followed stuck stretches |

- **Overlap with R2:** R2's `verification_of_ai_output` judges verification from **telemetry**: diff views, commands, edit retention. `agent_oversight` and `verification_in_practice` judge it from **the screen**. Both evals may say the same thing; that's expected. Their scope lines (see Answer board UI) say which source each rests on. Merging the two is deferred (README).
- **Level 5 vs level 1 anchors** for `agent_oversight`:
  - Level 5: "reads every non-trivial proposal, rejects or steers when wrong, reviews the full change after auto-accepted turns".
  - Level 1: "approves within seconds while looking elsewhere, never opens the change, prompts again straight after turns".

### Eligibility

- **`EvalEligibilityInput`** gains `screenRecordingRequired` and `recordingConsentVersion`, read from the assessment row by `load-eval-orchestration-context.ts`.
- **At creation,** `resolveEvalEligibility` settles `not_assessable` for `observed_workflow` when:
  - `screenRecordingRequired` is false → `AssessmentEvalSettleReason.NoRecording`;
  - `recordingConsentVersion` is V1 or null → `RecordingConsentPredatesAnalysis` (see Disclosure).
- **In the pipeline,** after the finalize wait, the run settles `not_assessable` when:
  - `footageDeletedAt` is set → `FootageDeleted`, which a re-run long after submit can hit;
  - `coverageRatio < RECORDING_OBSERVATION_MIN_COVERAGE` (start at 0.3) → `LowRecordingCoverage`;
  - no window was observed → `NoObservableFootage`.
- Each new reason gets an `ASSESSMENT_EVAL_SETTLE_SUMMARIES` sentence.

### Disclosure: recording consent V2

Recording consent V1 says the screen and mic are recorded and that the hiring team sees it. It does not say an AI model analyses it, and it doesn't name a third-party processor.

- Add `AssessmentRecordingConsentVersion.V2` and a new `ASSESSMENT_RECORDING_CONSENTS` entry. **Never edit V1**, per the rule already written above that array. Keep V1's points and add:
  - "the recording, including its audio, is analysed by an AI model provided by Google (Gemini) to describe how you worked, and the result is shown to the hiring team"
  - "the files sent for analysis are deleted as soon as the analysis finishes; the written analysis is kept with your assessment"
- Point `ASSESSMENT_RECORDING_CONSENT_VERSION` at V2. New acceptances record V2; `resolve-recording-consent.ts` already handles "consented to an older version".
- `assessment.recording_consent_version` is an `integer` (`schema.ts` ~L1474), so V2 is a new TS enum value and a new consent entry only.
- Settling V1 as `not_assessable` is the proposed default, and the README lists it as an open question for the user.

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
→ list-windows           (02; returns bounds, omittedWindowCount and the recordedBefore watermark only)
→ observe-window-<key>   × N, in turn, each try/caught and counted (03, then store)
→ settle NoObservableFootage if 0 observed
→ roll-up-timeline       (03, then store; never fails the run)
→ judge
→ store
```

- **Step payloads:** only keys and counts cross the Inngest step boundary, the same discipline R2 follows for its window digests. Each step stores its own row and later steps read the rows back.
- **Observe activity:** `workers/activities/recording-observations/observe-recording-window.ts` calls 03's service, stores the window row, and adds `usage.costNanoUsd` to `assessment_eval_run.costNanoUsd` (see 01 As built for why not `recordEvalRunModelUsage`). It maps `GeminiQuotaError` to a retriable error and a schema or unreadable result to a non-retriable one, extending `to-inngest-error.ts`.
- **Sequential windows,** as in R2, so a run never holds many large video calls open. Gemini's rate limits are per key.
- **Concurrency:** a separate global limit, `RECORDING_OBSERVATION_GLOBAL_CONCURRENCY`, on top of `ASSESSMENT_EVAL_ORG_CONCURRENCY`, because each run is heavy.

### Judge

- **Services:** `load-observed-workflow-inputs.ts` and `judge-observed-workflow.ts` in `src/server/services/assessment-evals/`. The judge calls `runEvidenceKeyJudge` with `observedWorkflowJudgeOutputSchema`, built via `buildEvalJudgeOutputSchema` with the 4 dimensions.
- **Messages:** `src/lib/helpers/assessment-evals/build-observed-workflow-messages.ts` uses the shared `buildEvalSystemTurn`. The user turn holds:
  - `<brief>`
  - `<coverage>`: observed share, gaps with reasons, omitted and undigested windows. The judge is told to lower confidence and say so in the summary when coverage is partial.
  - `<metrics>` (03)
  - `<timeline>`: phases with their `O:` keys (03).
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
- **Display:** `EvalCitationKind.RecordingMoment` is added. It resolves to `{ at, label }` from the run's stored observations, and `eval-citation-list.tsx` renders it (see Answer board UI).

### Answer board UI

The recruiter sees `observed_workflow` in three places:
1. its tile in the eval band;
2. its eval sheet, which has the standard dimensions, strengths and concerns, plus two new sections, **Timeline** and **Agent decisions**;
3. the Recording sheet, which learns to open at a moment, so any `O:` citation or timeline row can **Jump** to the footage.

#### Tile

This needs no new component. The catalog entry gives the label and question, and the band renders the level and summary like the others.

Settled states show their summary sentence, e.g. "The screen recording covers too little of the session to judge." (`LowRecordingCoverage`).

#### Eval sheet additions

`assessment-eval-detail.tsx` adds a case for `AssessmentEval.ObservedWorkflow`, with the new sections decomposed into named sub-components in their own files.

- **Scope lines** (`listEvalScopeLines`):
  - "Watched N of M minutes of screen recording (K gaps)";
  - "N agent decisions observed";
  - "Model: Gemini 3.8 Flash for video; judged by <judge model>".
- **Oversight row:** `ObservedWorkflowOversightRow` shows up to four stat tiles:
  - rubber-stamp rate;
  - median approval latency;
  - post-turn review rate;
  - verified-after-edit rate.

  Tiles are null-safe: "—" with a tooltip when there are too few decisions. Semantic tokens only.
- **Timeline:** `ObservedWorkflowTimeline` shows the phases as rows (time span · title · summary).
  - Expanding a row lists its steps: an app icon (Phosphor), the activity label, the description and a Jump button.
  - Gaps render as inline muted rows with the gap reason label from `RECORDING_GAP_REASON_LABELS`.
- **Agent decisions:** `ObservedWorkflowDecisionList` is a compact table: time · what (edit path / tool / post-turn) · latency · review depth pill · outcome · what was on screen · Jump.
  - It is filterable by review depth, defaulting to all.
  - Unhooked agent moments sit in a separate, collapsed group, labelled as seen on screen only.
- **Citations:** `eval-citation-list.tsx` renders `RecordingMoment` citations as `mm:ss · <label>` with Jump.

#### Loading the extra data

- `load-assessment-evals.ts` loads, for an `observed_workflow` run's current attempt only:
  - the `timeline` row;
  - the window rows;
  - the metrics, recomputed with 03's `summarize-observed-workflow` from the rows. This is cheap and pure, and it avoids storing a derived copy.
- It returns a `ObservedWorkflowRunDetail` on the run view.
- `O:` citations resolve against the same rows.

#### Jump to a moment

- **Link:** Jump is a link to `?section=recording&at=<iso>`. It replaces the open eval sheet with the Recording sheet, a pattern already used between sections.
- **Seek:** `AssessmentRecordingDetail` reads `at` once on mount and seeks through `useRecordingSeek`, lead-in included. It uses `resolve-recording-seek.ts` (an instant in a gap snaps to the next segment) and `ASSESSMENT_RECORDING_GAP_JUMP_LEAD_MS`.
  - Inside the player it goes through the existing seek context, the same path the gap list's Jump uses.
- **After purge** (`footageDeletedAt` set): the timeline and decisions stay, because they're text. Jump buttons are disabled, and their tooltip reuses the `FootageDeletedNotice` wording.

#### Candidate-facing

Nothing beyond the consent screen. The candidate never sees this eval, consistent with the other evals.

### Calibration: `--judge`

03's `eval:recording` gains `--judge`. It runs the judge on the in-memory rollup and prints levels against each fixture's expected bands. The last calibration target: every fixture's `agent_oversight` level lands in its expected band.

## Schema changes

One migration:
- `assessment_eval` pgEnum gains `observed_workflow`;
- new pgEnum `recording_observation_scope`;
- new table `assessment_recording_observation`.

The user runs `db:generate` and `db:migrate`.

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts` | `observed_workflow`, `recording_observation_scope`, `assessment_recording_observation` |
| `src/lib/enums/assessment-evals.ts` | `observed_workflow`, `ObservedWorkflowDimension`, `EvalEvidenceKind.RecordingMoment`, `EvalCitationKind.RecordingMoment`, new settle reasons |
| `src/lib/enums/recording-observations.ts` | `RecordingObservationScope` |
| `src/lib/enums/assessment-recordings.ts` | `AssessmentRecordingConsentVersion.V2` |
| `src/lib/constants/assessment-evals.ts` | Catalog, available list, prompt version, dimensions, settle summaries |
| `src/lib/constants/assessment-recordings.ts` | V2 consent entry, current version |
| `src/lib/constants/recording-observations.ts` | Coverage floor, finalize wait, global concurrency, judge cap, `REVIEW_DEPTH_LABELS`, `OBSERVED_APP_ICONS` |
| `src/lib/types/assessment-evals.ts` | `EvalEligibilityInput` fields, the `O:` ref type, the orchestration context, `ObservedWorkflowRunDetail` |
| `src/lib/helpers/assessment-evals/resolve-eval-eligibility.ts` | Two creation-time rules |
| `src/lib/helpers/assessment-evals/to-eval-evidence-key.ts` | `O:` emit and parse |
| `src/lib/helpers/assessment-evals/build-observed-workflow-messages.ts` | New |
| `src/lib/helpers/assessment-evals/to-assessment-eval-run-view.ts` | Attach `ObservedWorkflowRunDetail` |
| `src/lib/schemas.ts` | `observedWorkflowJudgeOutputSchema`, finalized event schema |
| `src/lib/constants/inngest-events.ts`, `workers/workflows/inngest-client.ts` | `recording.finalized` |
| `src/server/services/recording-observations/store-recording-observation.ts` | New |
| `src/server/services/assessment-evals/resolve-eval-evidence-keys.ts` | `O:` resolution with run scope |
| `src/server/services/assessment-evals/load-eval-orchestration-context.ts` | Read the recording flag and consent version |
| `src/server/services/assessment-evals/{load-observed-workflow-inputs,judge-observed-workflow}.ts` | New |
| `src/server/services/assessment-evals/load-assessment-evals.ts` | Load observation rows for the run |
| `workers/workflows/assessment-recordings/finalize.ts` | Send `recording.finalized` |
| `workers/workflows/assessment-evals/evaluate-observed-workflow.ts` | New workflow |
| `workers/activities/recording-observations/observe-recording-window.ts` | New |
| `workers/activities/assessment-evals/*` | Activities for `read-recording-stamp`, `list-windows`, `roll-up-timeline`, `judge-observed-workflow` |
| `workers/workflows/functions.ts` | Register |
| `…/components/assessment-eval-detail.tsx` | `ObservedWorkflow` case and scope lines |
| `…/components/observed-workflow-oversight-row.tsx` | New |
| `…/components/observed-workflow-timeline.tsx` | New |
| `…/components/observed-workflow-decision-list.tsx` | New |
| `…/components/eval-citation-list.tsx` | `RecordingMoment` rendering and Jump |
| `…/components/assessment-recording-detail.tsx` | Read `at`, seek on mount |
| Setup wizard eval toggles | Hide unless recording is required; Gemini note |
| `scripts/eval/run-recording-observation-calibration.ts` | `--judge` |

## Verification

- `bun run check`.
- Unit:
  - eligibility rules, including V1 and null consent;
  - `O:` round trip and malformed keys;
  - the messages builder (keys shown equal keys rendered; the cap drops steps before decisions);
  - the judge schema requires all 4 dimensions;
  - the consent copy lists V2's points; `resolve-recording-consent` with a V1-consented assessment;
  - the run-view mapping for `observed_workflow` (timeline, decisions, citation resolution);
  - the `at` param parse (invalid → ignored).
- Calibration: `bun run eval:recording --judge` puts every fixture's `agent_oversight` in its expected band.
- Manual (the user runs the stack):
  1. The candidate consent screen shows the new points; accepting stamps V2.
  2. Submit a recorded assessment. `recording.finalized` arrives about 10 minutes later, and the eval proceeds.
  3. `bun run ops:run-evals --eval observed_workflow --assessment <id>` on a finalized one completes, with cited dimensions and a cost set.
  4. The tile renders; the sheet shows the timeline and decisions; Jump opens the Recording sheet at the right moment, including one inside a gap. Check both light and dark themes.
  5. A re-run after a simulated purge settles `FootageDeleted`, and the sheet shows text with Jump disabled.
- Every page already has its `loading.tsx`, and no new route is added.

## Open questions

- Should `agent_oversight` be `not_assessable` on its own (a null dimension) when there were no decisions at all? The judge contract requires every dimension today, so for now it is rated with a stated caveat.

## As built

Built 2026-09-29. Where this section and the design above disagree, this section wins.

**Decisions taken while planning:**
- **V1-consented assessments settle `not_assessable`** (`RecordingConsentPredatesAnalysis`), as does a null consent version. Only V2 or later is analysed.
- **The wizard hides the toggle; it never switches it off.** The `observed_workflow` switch only renders on a timed, recorded setup (`listConfigurableAssessmentEvals`). A company's stored choice survives turning recording off and back on. `issueAssessment` drops the eval from the pinned `evals` of any attempt that is not timed and recorded. Eligibility still backstops with `NoRecording`.
- **Default only, no backfill.** New role assessments and attempts get the eval by default. Existing rows keep their pinned lists.

**Where the code differed from the design:**
- **Gemini had no quota error.** SDK 429s surfaced as raw `ApiError`s. `src/server/ai/to-gemini-error.ts` maps a 429 to a new `GeminiQuotaError`. `createVideoCompletion` and the Files API calls rethrow through it. `toInngestError` turns it into `RetryAfterError(RECORDING_OBSERVATION_QUOTA_RETRY_MS)` (2 min). `GeminiNotConfiguredError`, `GeminiFileProcessingError` and `EvalNoRecordingObservationsError` fail fast.
- **Two concurrency limits, not three.** Inngest allows at most two, so the workflow keeps the org limit. `RECORDING_OBSERVATION_GLOBAL_CONCURRENCY` (2) replaces the eval-wide global limit rather than stacking on it.
- **`observeRecordingWindow` does not throw on unreadable footage.** It returns `Unreadable` with an observation, which is stored but excluded from metrics, the judge and key resolution. `loadStoredRecordingObservations` returns readable windows only, plus a `storedWindowCount`. `Failed` can still carry usage, which is added to the run's cost with no row (`addEvalRunCost`).
- **Two resolvers learned `O:`.** The judge's `resolveEvalEvidenceKeys` and display's `resolveAssessmentEvidence` both resolve `O:` keys. Display's resolver is also what the copilot and MCP call. Both go through `listRecordingObservationMoments`, the single source of which keys exist.
  - An `O:` key resolves against a given run's current attempt. When no run is given, it resolves against the latest `observed_workflow` run.
- **Take-homes store `screenRecordingRequired: true`**, so every gate checks `format === Timed` as well.
- **Calibration scoring lives in `src/lib/helpers/recording-observations/score-recording-calibration.ts`**, not `scripts/`.
- **Activities live in `workers/activities/assessment-evals/`.** These are `read-recording-eval-stamp`, `list-recording-observation-windows`, `record-window-observation`, `record-recording-timeline` and `judge-observed-workflow`. `read-recording-eval-stamp` returns the footage settle reason itself (deleted, or below `RECORDING_OBSERVATION_MIN_COVERAGE`), so the workflow holds no policy.
  - Each wraps a service of the same name. The two `record-*` services observe or roll up, store the row and add the cost.
- **`runEvidenceKeyJudge` takes an optional `findUnresolvedKeys`.** The calibration `--judge` path has no stored rows, so it resolves against the shown set only. `judgeObservedWorkflowInputs` (`judge-observed-workflow-inputs.ts`) is the pure-input half that the script calls. `judgeObservedWorkflow` loads the inputs, then calls it.
- **Migration 0082 uses `enum_range(null::assessment_eval)` for the two array defaults.** Postgres refuses to use an enum value in the same transaction that adds it (55P04), and drizzle emits one transaction. A literal array naming `observed_workflow` therefore failed. The generated default now means "every eval", including ones added later.
- **The running pill reads "Watching the recording"**, and the sheet shows `ASSESSMENT_EVAL_RECORDING_WAITING_NOTE` while the run waits for `recording.finalized` (up to `RECORDING_OBSERVATION_FINALIZE_WAIT`, 30 min).
- **`ObservedWorkflowRunDetail` carries `clockStartedAt` and `clockEndedAt`.** Citations and decision rows show `mm:ss` offsets into the clock (`formatRecordingOffset`). Minutes run past 59.
- **The sheet's window counts are the stored rows.** The run lists its windows in a step and never stores them, so display passes `omittedWindowCount: 0`. The rates only read decisions, so they are exact.
- **A null oversight rate reads "—" with its reason as the tile's detail line**, not as an `InfoTooltip`.
- **Jump is a button, not a link.** `showRecordingAt(at)` pushes `?section=recording&at=<ISO>` and clears `eval`. `SeekToRequestedMoment` seeks once per `at`, to `max(clock start, at − ASSESSMENT_RECORDING_GAP_JUMP_LEAD_MS)`. `buildHref` strips `at` from every other navigation.
- **The footage-deleted wording became `ASSESSMENT_RECORDING_FOOTAGE_DELETED_NOTE`.** The disabled Jump's tooltip reuses it. `FootageDeletedNotice` keeps its own sentence.
- **`OBSERVED_APP_ICONS` is file-local to the timeline component**, not a constant file, so `src/lib` stays free of React.
- **`--judge` cost is not counted** in the calibration script's total. It prints `agent_oversight in band X of Y`. A fixture with no band is skipped, and a citation failure counts as out of band.

**Merge gate:** 03's calibration targets (≥80% exact review depth, ≥95% none-vs-read), plus every banded fixture's `agent_oversight` in its band, from `bun run eval:recording --confirm --judge`. They must be recorded here before this merges.
