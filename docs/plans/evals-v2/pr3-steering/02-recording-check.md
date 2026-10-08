# PR 3 · 02 — Recording check

Part of [PR 3](README.md). The design is [eval-chain 06](../../eval-chain/06-targeted-recording-check.md). Gemini watches only the minutes around each incident, and answers a fixed set of categorical questions with clip-time moments. This doc also adds the direct-call budget the judge's calls ([03](03-judge.md)) reuse.

## Corrections to eval-chain 06

1. **The finalize handshake already happened.**
   - The session-record build waits for the recording stamp (`awaitRecordingEvalStamp`, `workers/workflows/session-record/build.ts`) before it freezes. By the time Steering has a record id, the stamp is in it.
   - Eligibility is one call: `checkRecordingObservationFootage({ sessionRecordId })` (`src/server/services/capture-annotations/check-recording-observation-footage.ts:22`). It returns the attempt's settle reason, or null. It's the same check the L3 recording observations use, so the two agree on what was watchable.
   - No second wait, and no `evaluate-observed-workflow.ts` to move: it's gone.
2. **Take-homes come back as `NoRecording`.** `readRecordingEvalStamp` returns it when `screenRecordingRequired` is false. The take-home rule keys off `record.meta.format`, not the reason, so a take-home gets `TakeHome` and a timed attempt with no recording keeps `NoRecording`. `TakeHome` is a new `AssessmentEvalSettleReason` member, TS-only.
3. **The windowing helpers are gone or fixed-size.**
   - `list-recording-observation-moments.ts` and `render-window-context.ts` no longer exist.
   - `buildObservationWindows` cuts the whole session into fixed `W<n>` windows. Nothing maps an arbitrary `[start, end]` onto clips.
   - What's reusable as-is:
     - `withUploadedWindowClips({ segments }, observe)`, which uploads and always deletes;
     - `buildWindowVideoParts({ contextText, clips, fps? })`;
     - `createVideoCompletion`, at most `GEMINI_MAX_VIDEOS_PER_REQUEST` (10) clips per call;
     - `toClipTimeLabel`.
   - `toWallClockMs` is private in `normalize-window-observation.ts:75`. It moves to `src/lib/helpers/recording-observations/to-wall-clock-ms.ts` so both callers share it.
4. **Clips are whole ~60 s segments.** There's no trimming. A 2-minute window that starts mid-segment uploads 3 segments. That's fine: the context text names the window, and moments outside it are rejected (below).
5. **`ReviewDepth` must be recreated.** It went with decision points. It's TS-only, in `src/lib/enums/recording-observations.ts`: `none`, `glance`, `read`, `verified`. `ObservedApp`, `ObservedActivity` and `ObservationVisibility` are still there.
6. **Moment keys aren't `O:X3:01`.**
   - `O:` is a capture key holding an L3 observation's uuid, and `parseCaptureKey` (`src/lib/helpers/capture-query/capture-evidence-key.ts`) requires one. Two shapes under one prefix makes every parser guess.
   - Incident moments get their own prefix, `M:X3:01` (incident key plus a 1-based index), in a new `src/lib/helpers/eval-incidents/eval-incident-evidence-key.ts`. Incident keys are `X3` in the same file.
7. **Clips run in turn, not 4 at a time.** L3 runs 4 windows in parallel (`RECORDING_OBSERVATION_PARALLEL_WINDOWS`). Steering checks its budget before each call, and a parallel batch would overshoot by up to 4 calls. A session has ~5–10 clips, so one at a time costs a few minutes on a run that already waits ~15 for the record.
8. **Unrecorded counts are metrics, not coverage columns.** Migration 0102 dropped them from `assessment_recording_coverage`. They're `UnrecordedPromptCount` and `UnrecordedEditCount` for the whole attempt, read with `loadRecordMetrics`. `inUnrecordedStretch` is per incident, from `record.mediaCoverage`.
9. **L3 observations aren't passed to the clip call.** 05 says they're "available as context". They're left out on purpose: the categorical answers are what [09](../09-validation.md) measures against hand labels, and priming them with another model's summary would measure the pair. The report links to them through the recording sheet as it does today.

## Scope

### 1. Enums, constants and schemas

**Enums,** TS-only:

| Enum | Where | Values |
|---|---|---|
| `ReviewDepth` | `enums/recording-observations.ts` | `none`, `glance`, `read`, `verified` (Correction 5) |
| `IncidentRecordingStatus` | `enums/eval-incidents.ts` | `observed`, `unrecorded`, `unavailable`, `failed`, `skipped_cost_cap` |
| `HowNoticed` | `enums/eval-incidents.ts` | `read_diff`, `ran_code`, `saw_error`, `already_knew`, `unclear` |
| `FailureResponse` | `enums/eval-incidents.ts` | `investigated`, `reprompted`, `ignored`, `unclear` |
| `TriState` | `enums/eval-incidents.ts` | `yes`, `no`, `unclear` |
| `AssessmentEvalSettleReason.TakeHome` | `enums/assessment-evals.ts` | new member |

**Constants,** in `src/lib/constants/eval-incidents.ts`:

- `EVAL_INCIDENT_RECORDING_WINDOW_MAX_MS` (5 min) and `EVAL_INCIDENT_RECORDING_TAIL_MS` (3 min, the "+3 min if no next prompt").
- `EVAL_INCIDENT_RECORDING_MIN_COVERAGE` (0.5).
- `EVAL_INCIDENT_SPOKEN_QUOTES_MAX` (2).
- `INCIDENT_RECORDING_PROMPT_VERSION` (1), in `constants/assessment-evals.ts` beside `STEERING_PROMPT_VERSION`.

**Schemas,** in `src/lib/schemas.ts`:

- `incidentClipAnswerSchema`: what Gemini returns for one clip. It's an array of per-incident answers, keyed by incident key, plus up to 2 `spokenAloud` quotes, each with a clip time. Every non-`unclear` field carries a `clipTime` string in `toClipTimeLabel`'s format.
- `storedIncidentRecordingSchema`: what's written to `assessment_eval_incident.recording`. It's a discriminated union on `status`:
  - `observed`, with the answers and moments as `{ key: "M:X3:01", at: ISO }`;
  - `unavailable`, with a `reason`;
  - `unrecorded`, `failed` and `skipped_cost_cap`, bare.
  - Every variant also holds `inUnrecordedStretch` and `windowCapped`.

Per-kind fields follow eval-chain 06's table:

| Kind | Fields |
|---|---|
| all | `visibility` (`ObservationVisibility`), `onScreen` (`ObservedApp[]`, in order) |
| `shipped_issue`, `large_change` | `reviewDepth`, `ranCode` (`TriState` + moment) |
| `caught_mistake` | `howNoticed` + moment |
| `agent_failure`, `false_success` | `sawFailure` (`TriState` + moment), `response` (`FailureResponse`) |
| `test_tampering` | `reviewDepth` |

### 2. Incident windows

`src/lib/helpers/eval-incidents/to-incident-window.ts`: pure, eval-chain 06's table.

| Kind | Window |
|---|---|
| `shipped_issue` | The authoring turn's end → the next prompt, or + `TAIL_MS` |
| `caught_mistake` | The agent change landing → the corrective change or prompt |
| `agent_failure`, `false_success` | The failing span's end → the next prompt, or + `TAIL_MS` |
| `test_tampering` | The change landing → the next prompt |
| `large_change` | The turn's end → the next prompt or commit, whichever is first |

Every window is capped at `WINDOW_MAX_MS` from its start, and `windowCapped` records it.

`src/lib/helpers/eval-incidents/merge-incident-windows.ts`:

- merges overlapping windows into clips `K1…Kn`, in time order, each listing its incident keys;
- a merged clip can exceed 5 min. It's split at segment boundaries into ≤ 10-segment calls, and each incident is answered by the call holding its window's start.

`src/lib/helpers/eval-incidents/select-clip-segments.ts`:

- takes a clip's `[start, end]`, the record's `mediaCoverage` and the attempt's segments (`loadRecordingRows`), and returns the segments overlapping it on the screen stream, in order;
- also returns the clip's coverage share: covered ms over window ms, from `mediaCoverage`.

### 3. No footage

In this order, per incident (eval-chain 06's rules, against Corrections 1–2):

1. **A take-home** (`meta.format`): `unavailable`, reason `TakeHome`. No call.
2. **An ineligible attempt** (`checkRecordingObservationFootage` returned a reason): `unavailable`, with that reason. No call.
3. **The clip's coverage share < `MIN_COVERAGE`:** `unrecorded`. No call for that clip.
4. **The call failed after retries:** `failed`. The run goes on.
5. **The budget was spent before the call:** `skipped_cost_cap`.

**`inUnrecordedStretch`** is true when the window overlaps an uncovered `mediaCoverage` stretch **and** the attempt's `UnrecordedPromptCount` or `UnrecordedEditCount` is non-zero. The report shows it, and the level rule ignores it.

[03](03-judge.md#3-incident-outcomes) treats every status but `observed` as unknown wherever a row needs the recording.

### 4. The clip call

`src/server/services/eval-incidents/observe-incident-clip.ts`: `({ runId, attempt, clipKey }) → void`.

1. **Load:** the clip's incidents, the record, and the segments.
2. **Budget:** `readEvalRunBudget` ([below](#5-the-direct-call-budget)). If it's spent, write `skipped_cost_cap` on the clip's incidents and return.
3. **Upload:** `withUploadedWindowClips({ segments }, …)`.
4. **Context text:** `src/lib/helpers/eval-incidents/build-incident-clip-context.ts`.
   - The clip's wall-clock start and each segment's offset.
   - Per incident: its key, kind, window in clip time, and a few plain lines from `evidence` ("the agent ran `bun test`; it failed"; the prompt excerpt).
   - No outcome words and no dimension names, so the answers aren't primed toward a grade.
5. **The call:** `createVideoCompletion` on `MODEL_RECORDING_OBSERVATION`, with `incidentClipAnswerSchema`. The system turn is a new `INCIDENT_RECORDING_SYSTEM_PROMPT` in `src/lib/constants/eval-incidents.ts`, the questions per kind from §1.
6. **Bill:** add `usage.costNanoUsd` to the run ([below](#5-the-direct-call-budget)). On a `GeminiCompletionError`, add the usage it carries, then rethrow, so a retry is billed too.
7. **Normalise:** `src/lib/helpers/eval-incidents/normalize-incident-clip-answer.ts`.
   - Each clip time goes through `toWallClockMs` (Correction 3).
   - An answer whose moment lands outside its incident's window by more than one segment becomes `unclear`, with no moment.
   - An unknown incident key is dropped. An incident the answer missed becomes all `unclear`.
   - Moments are numbered per incident: `M:X3:01`, `M:X3:02`, …
8. **Write:** `setIncidentRecording` per incident, each `observed`.

**Retries:** the step uses Inngest's retries. After the last one, the run's step catches `GeminiCompletionError` and `GeminiFileProcessingError`, writes `failed`, and moves on. One bad clip doesn't fail the run.

### 5. The direct-call budget

PR 1 Correction 7 deferred this to the first direct caller.

- **`src/server/services/assessment-evals/add-eval-run-cost.ts`:**
  - `({ runId, attempt, costNanoUsd, modelId, providerSlug })` → void;
  - one guarded update that adds to `cost_nano_usd` and stamps `model_id` and `provider_slug`, only while `running` on that attempt;
  - **it doesn't call `recordLlmUsage`.** `createVideoCompletion` and `createStructuredCompletion` already ledger every call, and `recordEvalRunModelUsage` would ledger it twice.
  - `recordEvalRunModelUsage` keeps its ledger call for the proxy and reuses this for the update, so there's one writer of the column.
- **`src/server/services/assessment-evals/read-eval-run-budget.ts`:**
  - `({ runId, attempt })` → `{ spentNanoUsd, remainingNanoUsd }`, against `ASSESSMENT_EVAL_MAX_COST_NANO_USD[eval]` (`constants/assessment-evals.ts:125`).
- **The text-call reserve.** The clip loop stops when `remaining < STEERING_TEXT_CALL_RESERVE_NANO_USD` (25¢), not at zero.
  - The answers and the narrative still have room, so a run that hit the cap on video still gets a level from what it saw.
  - The two text calls check `remaining > 0`. Overshoot is at most one call, the proxy's tolerance (01 → Cost caps).
- **`createStructuredCompletion` returns only the last attempt's usage** (`structured-completion.ts:163-170`), but ledgers every attempt (`:145`). It gains an optional `onAttemptUsage(usage, servingModel, servingProvider)` callback, called beside the ledger write, so the run bills schema retries too. No other caller passes it.

## Tests

- **`to-incident-window.test.ts`:** each kind; no next prompt (the tail); the 5-minute cap sets `windowCapped`.
- **`merge-incident-windows.test.ts`:** overlap merges; touching windows don't; a merged clip over 10 segments splits; each incident is answered by one call.
- **`select-clip-segments.test.ts`:** segment overlap at the edges; coverage share with a gap; a camera-only stretch counts as uncovered.
- **`normalize-incident-clip-answer.test.ts`:**
  - clip time to wall clock across segments;
  - a moment outside the window becomes `unclear`;
  - a missed incident is all `unclear`;
  - moment numbering;
  - spoken quotes are capped at 2.
- **`build-incident-clip-context.test.ts`:** no outcome or dimension words; every incident listed with its window.
- **`observe-incident-clip.test.ts`,** with the Gemini client mocked:
  - writes `observed` with moments;
  - bills the run without a second ledger row;
  - `skipped_cost_cap` when the budget is spent, with no upload;
  - a `GeminiCompletionError` bills its usage, then rethrows.
- **`add-eval-run-cost.test.ts` and `read-eval-run-budget.test.ts`:** add only while running; remaining against the per-eval cap.
- **`structured-completion.test.ts`:** `onAttemptUsage` fires once per attempt, including a schema retry.
- **No-footage rules:** take-home, an ineligible attempt, < 50% coverage, and `inUnrecordedStretch` true only with non-zero counts.

## Done when

- A dev assessment with incidents makes one Gemini call per merged clip, and none for a clip in a recording gap.
- Every non-`unclear` answer's moment, opened from the report ([04](04-report-ui.md#4-the-recording)), lands inside the incident's window.
- A take-home makes no Gemini call, and every incident reads `unavailable` with `TakeHome`.
- Each Steering model call adds its cost to `cost_nano_usd` once, and writes one `llm_usage` row, never two.
- A run whose cap is set to 1¢ on dev writes `skipped_cost_cap` on every clip, and still completes.
