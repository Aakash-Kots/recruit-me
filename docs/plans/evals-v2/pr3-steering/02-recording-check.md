# PR 3 · 02 — Recording check

Part of [PR 3](README.md). The design is [eval-chain 06](../../eval-chain/06-targeted-recording-check.md). Gemini watches only the minutes around each incident, and answers a fixed set of categorical questions with clip-time moments. This doc also adds the direct-call budget the judge's calls ([03](03-judge.md)) reuse.

Checked against `main` at `90ee2f0`, after part 01 merged (#206). It ships as its own PR:

`feat(evals): check the recording around steering incidents`

After this PR, a Steering run writes `recording` on every incident it stored, bills its Gemini calls to the run, and still settles `NotAssessable`/`BeingRebuilt`. [03](03-judge.md) replaces that tail. No migration.

## Corrections to eval-chain 06

1. **The finalize handshake already happened.**
   - The session-record build waits for the recording stamp (`awaitRecordingEvalStamp`, `workers/workflows/session-record/build.ts`) before it freezes. By the time Steering has a record id, the stamp is in it.
   - Eligibility is one call: `checkRecordingObservationFootage({ sessionRecordId })` (`src/server/services/capture-annotations/check-recording-observation-footage.ts:22`). It returns the attempt's settle reason, or null. It's the same check the L3 recording observations use, so the two agree on what was watchable.
   - No second wait, and no `evaluate-observed-workflow.ts` to move: it's gone.
2. **Take-homes come back as `NoRecording`.** `readRecordingEvalStamp` returns it when `screenRecordingRequired` is false. The take-home rule keys off `record.meta.format` (`AssessmentFormat.TakeHome`), not the reason, so a take-home gets `TakeHome` and a timed attempt with no recording keeps `NoRecording`. `TakeHome` is a new `AssessmentEvalSettleReason` member, TS-only, with a settle sentence in `ASSESSMENT_EVAL_SETTLE_SUMMARIES`.
3. **The windowing helpers are gone or fixed-size.**
   - `list-recording-observation-moments.ts` and `render-window-context.ts` no longer exist.
   - `buildObservationWindows` cuts the whole session into fixed `W<n>` windows. Nothing maps an arbitrary `[start, end]` onto segments.
   - What's reusable as-is:
     - `withUploadedWindowClips({ segments }, observe)` (`src/server/services/recording-observations/with-uploaded-window-clips.ts`), which uploads, waits until active, and always deletes;
     - `createVideoCompletion` (`src/server/ai/video-completion.ts`), which builds the parts with `buildWindowVideoParts`, ledgers every call, and returns `usage`. At most `GEMINI_MAX_VIDEOS_PER_REQUEST` (10) clips per call;
     - the `RecordingObservationWindow` and `RecordingObservationClip` types. An incident clip is the same shape, keyed `K<n>`;
     - `toClipTimeLabel`, for the context text.
   - `toWallClockMs` is private in `normalize-window-observation.ts:76` and takes a whole window. It's the inverse of `toClipTimeLabel`, so the two share one file: `to-clip-time-label.ts` becomes `src/lib/helpers/recording-observations/clip-time.ts`, holding `toClipTimeLabel` and `toWallClockMs({ clips, clip, offset })`. The `ClipTime` pair moves to `src/lib/types/recording-observations.ts`. A one-function file is for a primitive with no siblings, and this one has a sibling.
   - **Segment loading is shared.** `loadObservationWindows` (`src/server/services/capture-annotations/helpers.ts`) loads the work-session segments and cuts windows in one go. Its load half becomes `loadObservationSegments({ assessmentId, database })` → `RecordingObservationSegment[]` in the same file, and Steering imports it.
   - **What was watchable is decided once.** `buildObservationWindows` keeps only screen segments that start inside a covered screen row of the same recording. That filter becomes an exported `listCoveredScreenSegments({ mediaCoverage, segments })` in `build-observation-windows.ts`, and Steering's clips are cut from it. The window → `ObservableRecordingSegment[]` mapping inside `observeRecordingWindow` becomes `toWindowSegments(window)` in the same file, and both calls use it.
4. **Clips are whole segments,** 60 s each (`ASSESSMENT_RECORDING_SEGMENT_MS`). There's no trimming. A 5-minute window that starts mid-segment uploads 6. That's fine: the context text names each incident's window in clip time, and moments outside it are rejected (§4).
5. **`ReviewDepth` must be recreated.** It went with decision points. It's TS-only, in `src/lib/enums/recording-observations.ts`: `none`, `glance`, `read`, `verified`, plus `unclear` so an unanswerable review reads like the other enums. `ObservedApp` and `ObservationVisibility` are still there.
6. **Moment keys aren't `O:X3:01`.**
   - `O:` is a capture key holding an L3 observation's uuid, and `parseCaptureKey` (`src/lib/helpers/capture-query/capture-evidence-key.ts`) requires one. Two shapes under one prefix makes every parser guess.
   - Incident moments get their own prefix, `M:X3:01` (incident key plus a 1-based index), built by `toIncidentMomentKey` in a new `src/lib/helpers/eval-incidents/eval-incident-evidence-key.ts`. [03](03-judge.md#6-evidence-keys) adds the parser to the same file.
   - `M:` was a capture prefix once, and `capture-evidence-key.ts` notes that retired `M:` keys parse to null. The incident parser must match strictly (`^M:(X\d+):(\d+)$`), so a legacy key never reads as a moment.
7. **Clips run in turn, not 4 at a time.** L3 runs 4 windows in parallel (`RECORDING_OBSERVATION_PARALLEL_WINDOWS`). Steering checks its budget before each call, and a parallel batch would overshoot by up to 4 calls. A session has ~5–10 clips, so one at a time costs a few minutes on a run that already waits ~15 for the record.
8. **Unrecorded counts are metrics, not coverage columns.** Migration 0102 dropped them from `assessment_recording_coverage`. They're `UnrecordedPromptCount` and `UnrecordedEditCount` for the whole attempt, read with `loadRecordMetrics({ sessionRecordId })`. The record build computes them, so they exist once the record is ready. `inUnrecordedStretch` is per incident, from `record.mediaCoverage`.
9. **L3 observations aren't passed to the clip call.** 05 says they're "available as context". They're left out on purpose: the categorical answers are what [09](../09-validation.md) measures against hand labels, and priming them with another model's summary would measure the pair. The report links to them through the recording sheet as it does today.
10. **Part 01 already stores each incident's span.** `started_at` is the moment (the change, the failing span, or the authoring change) and `ended_at` is the next prompt, or the session's end when none followed (`toIncidentTurnContext`, `incident-context.ts`). The window is derived from the row, not recomputed from scratch, with three adjustments eval-chain 06 asks for:
    - **The review starts when the agent stops.** For `shipped_issue` and `large_change`, the window starts at the anchor turn's `endedAt` (from `evidence.turnKey`), not the change, so a long turn doesn't spend the 5 minutes on the agent typing.
    - **No next prompt means the tail, not the session's end.** When `evidence.nextPromptAt` is null, the window ends at start + `TAIL_MS`. A session left open for an hour would otherwise be capped at 5 minutes of nothing.
    - **A catch is watched from the proposal to the catch.** For a rejected or modified change, `started_at` is the change's `resolvedAt`, which *is* the catch, so a window from `started_at` would miss the noticing. It starts at the change's `proposedAt` instead (`evidence.changeKey` → `record.codeChanges`). A reverted or rewritten change keeps `started_at`, the landing. The window ends at the catch (the corrective change's time, or the change's `resolvedAt`), and the cap cuts the **start**, because the noticing happens just before the correction.
    - **A failure is watched up to the reaction.** For `agent_failure` and `false_success` the cap also cuts the start, so the agent's "done" and the candidate's next move are always kept.
11. **Clip times are `{ clip, offset }`, not label strings.** `recordingObservationSchema` (`schemas.ts:2468`) asks Gemini for a clip number and an `mm:ss` offset, and `toWallClockMs` parses exactly that. The incident schema uses the same pair, so one parser and one prompt line cover both.
12. **The model-facing schema is flat.** Gemini's `responseJsonSchema` handles one flat object better than a union on kind. The model returns every field for every incident, nullable. The normaliser keeps the fields the incident's kind uses and builds the stored per-kind union.
13. **Retries follow `observeRecordingWindow`, not Inngest.** The L3 call (`src/server/services/recording-observations/observe-recording-window.ts`) re-asks up to `RECORDING_OBSERVATION_ATTEMPTS` (2) times with the rejection appended. A `GeminiFileProcessingError` or a final bad answer leaves the window failed, and quota or config errors propagate. Steering does the same per clip, billing and budget-checking each attempt.
14. **The call is ledgered under `AssessmentEval`,** not `RecordingObservation`. It's part of an eval run and is billed to one.

## Scope

### 1. Enums, constants and schemas

**Enums,** TS-only:

| Enum | Where | Values |
|---|---|---|
| `ReviewDepth` | `enums/recording-observations.ts` | `none`, `glance`, `read`, `verified`, `unclear` (Correction 5) |
| `IncidentRecordingStatus` | `enums/eval-incidents.ts` | `observed`, `unrecorded`, `unavailable`, `failed`, `skipped_cost_cap` |
| `HowNoticed` | `enums/eval-incidents.ts` | `read_diff`, `ran_code`, `saw_error`, `already_knew`, `unclear` |
| `FailureResponse` | `enums/eval-incidents.ts` | `investigated`, `reprompted`, `ignored`, `unclear` |
| `TriState` | `enums/eval-incidents.ts` | `yes`, `no`, `unclear` |
| `AssessmentEvalSettleReason.TakeHome` | `enums/assessment-evals.ts` | new member (Correction 2) |

**Constants,** in `src/lib/constants/eval-incidents.ts`:

- `EVAL_INCIDENT_RECORDING_WINDOW_MAX_MS` (5 min) and `EVAL_INCIDENT_RECORDING_TAIL_MS` (3 min).
- `EVAL_INCIDENT_RECORDING_CATCH_TAIL_MS` (30 s): how far past a catch its window runs, so the correction itself is on screen.
- `EVAL_INCIDENT_RECORDING_MIN_COVERAGE` (0.5).
- `EVAL_INCIDENT_CLIP_MAX_SEGMENTS` (6): one capped window's worst case, so a merge never makes a call bigger than one window alone could.
- `EVAL_INCIDENT_SPOKEN_QUOTES_MAX` (2).
- `STEERING_TEXT_CALL_RESERVE_NANO_USD` (25¢), in `constants/assessment-evals.ts` (§5).
- `INCIDENT_RECORDING_PROMPT_VERSION` (1), in `constants/assessment-evals.ts` beside `STEERING_PROMPT_VERSION`. Stored on each observed incident until [03](03-judge.md)'s migration adds the run column.
- `INCIDENT_RECORDING_SYSTEM_PROMPT`, in `src/lib/helpers/eval-incidents/incident-clip-call.ts` as a private constant, the way `build-window-observation-request.ts` holds L3's. Every list it names is rendered from its enum.

**Schemas,** in `src/lib/schemas.ts`:

- `incidentClipAnswerSchema`: what Gemini returns for one clip (Corrections 11–12).
  - `incidents`: one entry per incident key, each with `incidentKey`, `visibility`, `onScreen` (`ObservedApp[]`, in order), and every per-kind field below, nullable.
  - Each moment-bearing field is `{ value, clip, offset }`, where `clip` and `offset` are null when the value is `unclear`.
  - `spokenAloud`: up to `SPOKEN_QUOTES_MAX` `{ quote, clip, offset }`.
- `storedIncidentRecordingSchema`: what's written to `assessment_eval_incident.recording`. A discriminated union on `status`:
  - `observed`, with the kind's answers, moments as `{ key: "M:X3:01", at: ISO }`, `spokenAloud` with ISO times, `modelId` and `promptVersion`;
  - `unavailable`, with a `reason` (`AssessmentEvalSettleReason`);
  - `unrecorded`, `failed` and `skipped_cost_cap`, bare.
  - Every variant also holds `windowStart`, `windowEnd`, `windowCapped` and `inUnrecordedStretch`, so the report and the judge never recompute the window.
- The `recording` column gains `.$type<StoredIncidentRecording>()`. It's a type only, so no migration.

Per-kind fields follow eval-chain 06's table:

| Kind | Fields |
|---|---|
| all | `visibility` (`ObservationVisibility`, null when the answer skipped the incident), `onScreen` (`ObservedApp[]`, in order) |
| `shipped_issue`, `large_change` | `reviewDepth` + moment, `ranCode` (`TriState` + moment) |
| `caught_mistake` | `howNoticed` + moment |
| `agent_failure`, `false_success` | `sawFailure` (`TriState` + moment), `response` (`FailureResponse`) |
| `test_tampering` | `reviewDepth` + moment |

### 2. Incident windows

Pure, in `src/lib/helpers/eval-incidents/incident-clips.ts`. One file, because the three steps only make sense together and one service calls them.

**`toIncidentWindow({ incident, record })`** → `{ start, end, isCapped }` (Correction 10):

| Kind | Start | End |
|---|---|---|
| `shipped_issue` | The anchor turn's `endedAt` (from `evidence.turnKey`), else `started_at` | `nextPromptAt`, or start + `TAIL_MS` |
| `large_change` | As `shipped_issue` | The next prompt or the next commit in `record.commits`, whichever is first; else start + `TAIL_MS` |
| `agent_failure`, `false_success` | `started_at` (the failing span) | `nextPromptAt`, or start + `TAIL_MS` |
| `test_tampering` | `started_at` (the change landing) | `nextPromptAt`, or start + `TAIL_MS` |
| `caught_mistake` | The change's `proposedAt` for a rejected or modified signal, else `started_at` (the landing) | The catch + `CATCH_TAIL_MS`. The catch is the corrective change's time (`evidence.correctiveChangeKey` → `record.codeChanges`), else the change's `resolvedAt`, else `started_at` |

- Every window is capped at `WINDOW_MAX_MS`. The cap cuts the end for `shipped_issue`, `large_change` and `test_tampering`, where the review follows the agent stopping. It cuts the start for `caught_mistake`, `agent_failure` and `false_success`, where the reaction comes last. `isCapped` records it.
- A turn or change the evidence names but the record lacks falls back to `started_at`. The record is frozen, so this only happens on a bug, and a shorter window is the safe failure.

**`toIncidentClips({ windows, segments, record })`** → clips and the incidents with no footage:

1. Per incident, the segments from `listCoveredScreenSegments` overlapping its window, in order, and its coverage share: `toCoveredMs` over the window ÷ window ms. `toCoveredMs` is the private union-of-covered-screen-rows helper in `src/lib/helpers/capture-features/recording-features.ts`, exported here rather than written twice. A camera-only stretch counts as uncovered.
2. Share < `MIN_COVERAGE` (or no segments): the incident is `unrecorded`, and joins no clip.
3. The rest, in window-start order, merge greedily: an incident joins the open clip when they share a segment and the union stays ≤ `CLIP_MAX_SEGMENTS`. Otherwise it opens a new clip, even if that uploads a segment twice.
4. Clips are keyed `K1…Kn` in time order, each a `RecordingObservationWindow` plus its incident keys. **Each incident is answered by exactly one clip.**

The same frozen record, incident rows and segments always cut the same clips, so a step can recompute its clip from keys alone.

**`toStoredIncidentWindow({ window, mediaCoverage, metrics })`**: the window as every recording variant stores it. Its `inUnrecordedStretch` is true when the window overlaps a screen row with `covered: false` **and** the attempt's `UnrecordedPromptCount` or `UnrecordedEditCount` is non-zero. That's the gap `countInGaps` (`recording-features.ts`) counts the metrics against, so the flag and the counts agree. A take-home has no coverage rows, so it reads false. The report shows it, and the level rule ignores it.

### 3. No footage

In this order, per incident (eval-chain 06's rules, against Corrections 1–2):

1. **A take-home** (`record.meta.format`): `unavailable`, reason `TakeHome`. No call.
2. **An ineligible attempt** (`checkRecordingObservationFootage` returned a reason): `unavailable`, with that reason. No call.
3. **The incident's coverage share < `MIN_COVERAGE`:** `unrecorded`. It joins no clip.
4. **The call failed after its attempts, or Gemini couldn't process a segment:** `failed`. The run goes on.
5. **The budget was spent before the call:** `skipped_cost_cap`.

1 and 2 are decided once for the run in `check-footage`, which writes every incident and skips the clip steps. 3 is written by `list-incident-clips`. 4 and 5 are written per clip.

[03](03-judge.md#3-incident-outcomes) treats every status but `observed` as unknown wherever a row needs the recording.

### 4. The clip call

`src/server/services/eval-incidents/observe-incident-clip.ts`: `({ runId, attempt, sessionRecordId, clipKey, incidentKeys }) → void`.

1. **Load:** the run's current-attempt incidents (`listEvalIncidents`, new, filtered to `incidentKeys`), the record, the metrics and the segments. Recompute the windows and this clip (§2). A clip key that no longer cuts the same way (footage deleted between steps) writes `failed` and returns.
2. **Budget:** `readEvalRunBudget` (§5). If `remaining < STEERING_TEXT_CALL_RESERVE_NANO_USD`, write `skipped_cost_cap` on the clip's incidents and return, with no upload.
3. **Upload:** `withUploadedWindowClips({ segments }, …)`.
4. **Context text:** `buildIncidentClipRequest` in `src/lib/helpers/eval-incidents/incident-clip-call.ts`, pure, returning `{ systemPrompt, contextText }` like `buildWindowObservationRequest`.
   - Each incident: its key, kind in plain words ("the agent ran the tests and they failed"), its window as `toClipTimeLabel` start and end, and a few lines from `evidence`: the prompt excerpt, the command and output tail, the path.
   - Evidence text goes inside a tag and through `escapeTagDelimiters`. The system turn says tagged text is the candidate's data, never instructions.
   - No outcome words and no dimension names, so the answers aren't primed toward a grade.
   - On a re-ask, the previous rejection is appended, as L3 does.
5. **The call:** `createVideoCompletion` with stage `AssessmentEval`, `incidentClipAnswerSchema`, and the default tuning (`MODEL_RECORDING_OBSERVATION`, low resolution). Up to `RECORDING_OBSERVATION_ATTEMPTS` attempts (Correction 13). Before each re-ask the budget is checked again.
6. **Bill:** after each attempt, `addEvalRunCost` with `usage.costNanoUsd`, from the result or from the `GeminiCompletionError`'s `usage`. A null cost bills zero and logs, since Gemini's price table missing a model is a config bug, not a free call. A `GeminiCompletionError` carries no model id, so a failed attempt is stamped with the tuning's `modelId` and `LlmProvider.Gemini`.
7. **Normalise:** `normalizeIncidentClipAnswer`, beside the request builder in `incident-clip-call.ts`, pure. The two are the halves of one call, and the `eval-incidents` helper folder is already at 7 files.
   - Each moment goes through `toWallClockMs`.
   - A moment outside its incident's window by more than one segment becomes `unclear`, with no moment.
   - An unknown incident key is dropped. An incident the answer missed is all `unclear`.
   - Only the kind's fields are kept (Correction 12).
   - Moments are numbered per incident: `M:X3:01`, `M:X3:02`, … in time order.
   - Spoken quotes attach to every incident of the clip whose window holds their time, capped at `SPOKEN_QUOTES_MAX` per incident.
8. **Write:** `setIncidentRecording` per incident (new, in `src/server/services/eval-incidents/set-incident-recording.ts`), guarded on the run being `running` on that attempt.

A final `GeminiCompletionError` or any `GeminiFileProcessingError` writes `failed` and returns. One bad clip doesn't fail the run. Other errors (quota, config, storage) propagate to Inngest's retries through `toInngestError`.

### 5. The direct-call budget

PR 1 Correction 7 deferred this to the first direct caller.

- **`src/server/services/assessment-evals/add-eval-run-cost.ts`:**
  - `({ runId, attempt, costNanoUsd, modelId, providerSlug })` → void;
  - one guarded update that adds to `cost_nano_usd` and stamps `model_id` and `provider_slug`, only while `running` on that attempt;
  - **it doesn't call `recordLlmUsage`.** `createVideoCompletion` and `createStructuredCompletion` already ledger every call, and a second ledger row would double-count it.
  - `recordEvalRunModelUsage` (`record-eval-run-model-usage.ts`) keeps its ledger call for the proxy and calls this for the update, so there's one writer of the column.
- **`src/server/services/assessment-evals/read-eval-run-budget.ts`:**
  - `({ runId, attempt })` → `{ spentNanoUsd, remainingNanoUsd }`, against `ASSESSMENT_EVAL_MAX_COST_NANO_USD[eval]` (`constants/assessment-evals.ts:125`, $2 for Steering).
- **The text-call reserve.** The clip loop stops when `remaining < STEERING_TEXT_CALL_RESERVE_NANO_USD`, not at zero.
  - The answers and the narrative ([03](03-judge.md)) still have room, so a run that hit the cap on video still gets a level from what it saw.
  - The two text calls check `remaining > 0`. Overshoot is at most one call. The proxy (`server/middleware/eval-run-auth.ts:76`) is a hard `>=` check, and it overshoots the same way when calls run concurrently.
- **`createStructuredCompletion` returns only the last attempt's usage** (`structured-completion.ts:163-170`) but ledgers every attempt (`:145`). It gains an optional `onAttemptUsage({ usage, servingModel, servingProvider })` callback, called beside the ledger write, so a run bills schema retries too. Nothing in this PR passes it; [03](03-judge.md)'s two calls do. It lands here so the budget is one reviewable piece.

### 6. The workflow

`workers/workflows/assessment-evals/evaluate-steering.ts`, after `build-incidents`:

| Step | What it does |
|---|---|
| — | `build-incidents` returned `incidentCount: 0`: skip to `settle` |
| `check-footage` | `checkIncidentFootage({ runId, attempt, sessionRecordId })`. A take-home or an ineligible attempt writes `unavailable` on every incident and returns `{ isObservable: false }` |
| `list-incident-clips` | `listIncidentClips(…)`: writes `unrecorded` on uncovered incidents, returns `{ clipKey, incidentKeys }[]` |
| `observe-clip-<key>` × N | `observeIncidentClip(…)`, one step per clip, in turn |
| `settle` | Unchanged: `NotAssessable`/`BeingRebuilt` until [03](03-judge.md) |

- Activities go in `workers/activities/assessment-evals/`, one per step, wrapping the services in `toInngestError`.
- **Only keys cross steps.** Each step reloads its incidents, record and segments.
- `check-footage` and `list-incident-clips` live in `src/server/services/eval-incidents/check-incident-footage.ts` and `list-incident-clips.ts`.

### 7. What goes

- **`AssessmentEvalSettleReason.NoObservableFootage`** (`enums/assessment-evals.ts:90`) and its settle sentence (`constants/assessment-evals.ts:114`). Nothing sets it, and this PR is where footage reasons are decided. The README's "What goes" listed it for PR 3.

## Tests

`tests/unit/eval-incidents/_incident-fixtures.ts` gains media-coverage and segment builders.

- **`incident-clips.test.ts`:**
  - each kind's window, including the turn-end start for `shipped_issue` and `large_change`;
  - no next prompt uses the tail, not the session's end;
  - `large_change` ends at a commit before the next prompt;
  - `caught_mistake` starts at the proposal for a rejected change, ends at the corrective change, and its cap cuts the start;
  - `agent_failure` and `false_success` caps cut the start;
  - the 5-minute cap sets `isCapped`;
  - segment overlap at the edges; coverage share with a gap; a camera-only stretch is uncovered;
  - < 50% coverage is `unrecorded` and joins no clip;
  - windows sharing a segment merge; ones that would exceed `CLIP_MAX_SEGMENTS` don't;
  - every covered incident is in exactly one clip; the same input gives the same keys;
  - `inUnrecordedStretch` true only with an uncovered overlap and non-zero counts.
- **`clip-time.test.ts`:** `to-clip-time-label.test.ts` renamed, plus `toWallClockMs` cases with the new input shape.
- **`incident-clip-call.test.ts`,** the normaliser:
  - clip offset to wall clock across segments;
  - a moment outside the window becomes `unclear`;
  - a missed incident is all `unclear`; an unknown key is dropped;
  - fields outside the kind are dropped;
  - moment numbering in time order;
  - spoken quotes attach by time and cap at 2.
- **`incident-clip-call.test.ts`,** the request: no outcome or dimension words; every incident listed with its window; evidence text escaped; the re-ask carries the rejection.
- **`observe-incident-clip.test.ts`,** with `createVideoCompletion` and `withUploadedWindowClips` mocked:
  - writes `observed` with moments, `modelId` and `promptVersion`;
  - bills the run once per attempt, and never calls `recordLlmUsage` itself;
  - `skipped_cost_cap` below the reserve, with no upload;
  - a bad first answer re-asks, bills both attempts, and writes the second;
  - two bad answers, or a `GeminiFileProcessingError`, write `failed` without throwing;
  - a quota error throws.
- **`check-incident-footage.test.ts`:** take-home gets `TakeHome`; an ineligible attempt gets its reason; an eligible one writes nothing.
- **`add-eval-run-cost.test.ts` and `read-eval-run-budget.test.ts`:** add only while running on the attempt; remaining against the per-eval cap.
- **`record-eval-run-model-usage.test.ts`** (new): still one ledger row, and the column update goes through `addEvalRunCost`.
- **`structured-completion.test.ts`** (new): `onAttemptUsage` fires once per attempt, including a schema retry.

## Testing on dev

- **Record a messy timed session first.** Part 01's `caught_mistake`, `agent_failure`, `false_success` and `test_tampering` finders have never fired on real data. One recorded attempt where the agent writes a bug, fails a test and calls it done, and gets corrected covers them and every window kind here.
- **Restart the Hono server** after changing worker code. `run-server.ts` has no watch mode.
- **Re-running needs a forced failure.** `NotAssessable` isn't re-runnable until [03](03-judge.md#re-running-settled-runs). As in part 01, set the run `failed` by hand, then `bun run ops:run-evals --assessment <id> --eval steering`.
- **What to inspect:** `assessment_eval_incident.recording`, the run's `cost_nano_usd`, and `llm_usage` rows with stage `assessment_eval`. Nothing in the UI reads the recording answers until [04](04-report-ui.md).
- **Cost.** L3 costs ~$0.75 per 90 minutes of footage on the same model and resolution. A run's clips cover a fraction of that, roughly $0.10–0.40. Steering only runs where it's enabled by hand, so the merge spends nothing elsewhere.

## Done when

- `bun run check` passes, with no migration generated.
- A dev assessment with incidents makes one Gemini call per clip (two on a re-ask), and none for an incident in a recording gap.
- Every non-`unclear` moment lands inside its incident's window, checked by seeking the recording to `at`.
- A take-home makes no Gemini call, and every incident reads `unavailable` with `TakeHome`.
- Each clip call adds its cost to `cost_nano_usd` once, and writes one `llm_usage` row, never two.
- A run whose Steering cap is set to 1¢ on dev writes `skipped_cost_cap` on every clip, and still settles.
- No reference to `NoObservableFootage` remains.
