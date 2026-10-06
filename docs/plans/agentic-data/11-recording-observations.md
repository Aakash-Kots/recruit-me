# 11 — Recording observations (L3)

Part of [README](README.md). Reads the L2 session record ([04](04-session-record.md)) and the recording external input ([02](02-raw-capture.md#external-inputs)). Writes L3 rows of a second model kind ([05](05-annotations.md)). Read by Approach ([eval-chain 11](../eval-chain/11-approach.md)), the query API ([07](07-query-api.md)) and the copilot.

A **recording observation** is a neutral, time-ranged fact about what was on the candidate's screen: which app, what kind of activity, any AI use telemetry didn't capture, and anything said aloud. Gemini watches **every recorded minute** of an attempt once, after the session record is built, and the facts are kept as `capture_annotation` rows beside the L1 rows they overlap.

Ships as [PR 4b](pr-plan.md#pr-4b--recording-observations).

## Why

Telemetry only sees what the harness and the editor report. Reading the docs, searching the web, asking ChatGPT in a browser, clicking through the running app, or reading the brief leave no L1 rows. Every analysis of how someone worked then reads those minutes as **idle**:

- Approach's work units cut at idle gaps and leave them out of active time, so the phase strip under-reports exactly the work only the video shows ([eval-chain 11](../eval-chain/11-approach.md)).
- The copilot can't answer "what were they doing between 10:05 and 10:20?" when no prompt was sent.
- AI use outside the harness is invisible, even though it's on screen.

Since `observed_workflow` was retired ([eval-chain 01](../eval-chain/01-eval-catalog-changes.md)), nothing reads the footage at all. [Eval-chain 06](../eval-chain/06-targeted-recording-check.md) only watches the minutes around each incident and asks questions picked by incident kind, so its answers are L4 and can't be reused.

[05](05-annotations.md) postponed a `recording_observation` kind "until there is a video question that doesn't depend on an incident". **How did they get to their submission?** is that question.

## What's different from `observed_workflow`

[Recording-analysis 03 and 04](../recording-analysis/README.md) watched every window too, then rolled the windows up into an LLM phase timeline and a score. Eval-chain dropped that for two reasons: the roll-up was a summary of a summary, and two scores for one question disagreed. Both stay dropped:

- **No roll-up.** Each window's facts are stored as they are. Structure over them (phases, time split) is computed by rule in the consumer ([eval-chain 11](../eval-chain/11-approach.md#work-units)).
- **No score, no grading terms.** The schema has no review depth and no decisions; those are incident questions ([eval-chain 06](../eval-chain/06-targeted-recording-check.md#questions-per-kind)). Nothing grades on this kind until [eval-chain 09](../eval-chain/09-validation.md) validates it ([05](05-annotations.md#rules-every-model-kind-follows)).

## The run

A `recording_observation` run is a `capture_annotation_run` ([05](05-annotations.md#capture_annotation_run)): one per `(session_record_id, kind, version)`, `running` → `completed` or `failed`, retried in place.

### Trigger

The same function and triggers as every model kind ([05](05-annotations.md#how-a-labelling-run-works)):

- **Eager:** the record build sends `capture/annotation.requested` for every kind in `CAPTURE_EAGER_ANNOTATION_KINDS`, which now holds `prompt_intent` and `recording_observation`. Eager, so the copilot can read observations without waiting on video.
- **On demand:** a consumer `step.invoke`s `capture-annotation-label` with the record id and kind, and gets the run id back.

The concurrency key is `(session_record_id, kind)`, so a record's `prompt_intent` and `recording_observation` runs go side by side.

### Eligibility

Before claiming a run, the function calls `readRecordingEvalStamp` (`src/server/services/assessment-evals/read-recording-eval-stamp.ts`). It returns a settle reason for: no recording required (take-homes), consent before V2, footage deleted, and coverage under `RECORDING_OBSERVATION_MIN_COVERAGE` (0.3). With a settle reason, or with no stamp written:

- **no run is created**, and the invoke returns `{ kind: "unavailable", reason }`;
- consumers render "couldn't see" from that, never "watched, nothing happened" ([05](05-annotations.md#seen-nothing-vs-couldnt-see)).

The record build already waits for the stamp ([04](04-session-record.md#the-function), step 3). If that wait timed out, the record says the recording isn't finalized and this run is `unavailable` too. This is [eval-chain 06](../eval-chain/06-targeted-recording-check.md#no-footage)'s rule.

### Windows

The run watches **every covered minute** of the screen stream, cut into windows:

- `buildObservationWindows({ mediaCoverage, segments })` in `src/lib/helpers/recording-observations/build-observation-windows.ts`. It's pure: the record's covered screen `mediaCoverage` rows, plus the uploaded screen segments loaded for that range from `assessment_recording_segment`.
- A window is up to `RECORDING_OBSERVATION_WINDOW_SEGMENTS` (5) consecutive uploaded segments, so about 5 minutes (segments are 60 s). A gap ends the window.
- The window key is `W<ordinal>`, numbered from 1 in time order. That's deterministic for the record, so a retried run rebuilds the same windows.
- Camera segments are never sent; `withUploadedWindowClips` already refuses them.

**Steps.** `check-footage`, `read-or-claim`, then `list-windows` (keys only), then `observe-<windowKey>` steps, up to `RECORDING_OBSERVATION_PARALLEL_WINDOWS` (4) at a time, then `write`. Each observe step loads its window's context and clips, uploads them, calls the model, normalises, and returns the window's rows. `write` inserts every row and completes the run in one transaction, so a run is either complete or has no rows ([pr4b](pr4b-recording-observations.md#corrections-to-11-07-and-the-pr-plan)). A retried step re-observes its own window and nothing else.

Recording-analysis ran windows strictly in turn because of the free tier's request quota. A paid key ([Model](#model-and-cost)) lifts that limit. The parallel cap keeps one run from starving the others.

### Context per window

The model sees the window's telemetry so it can connect the screen to what the agent was doing:

- the brief, capped at `RECORDING_OBSERVATION_BRIEF_CHARS`;
- the record's L1 rows overlapping the window, from `getWindow` with a time range ([07](07-query-api.md#getwindow)), rendered by `renderCaptureRows` within `RECORDING_OBSERVATION_CONTEXT_CHARS`. Both, and the record view they read, ship in this PR rather than PR 5 ([pr-plan](pr-plan.md#pr-4b--recording-observations)). Every line carries its `E:`, `D:` or `C:` key and a clip-relative time (`toClipTimeLabel`).

This replaces `render-window-context.ts`'s feed of old events, code edits and commits. The prompt names no grading dimension.

## Schema

`recordingObservationSchema` in `src/lib/schemas.ts`: the neutral parts of today's `recordingWindowObservationSchema`.

| Field | Holds | Cap |
|---|---|---|
| `visibility` | `ObservationVisibility`: `clear`, `partly_unreadable`, `unreadable` | |
| `steps[]` | `{ clip, start, end, app, activity, description, turnKey }`. `app` is an `ObservedApp`, `activity` an `ObservedActivity` (both existing, `src/lib/enums/recording-observations.ts`). `description` ≤ 140 chars, what's visible, not a judgement. `turnKey` is optional: the `E:` key of the agent turn the step relates to, chosen from the context | `RECORDING_OBSERVATION_MAX_STEPS` (12) |
| `unhookedAgentMoments[]` | `{ clip, at, tool, description }`: AI use on screen that the context doesn't show (a chat assistant in the browser, an uncaptured editor agent) | `RECORDING_OBSERVATION_MAX_UNHOOKED_MOMENTS` (5) |
| `saidAloud[]` | `{ clip, at, quote }`: verbatim speech | `RECORDING_OBSERVATION_MAX_SAID_ALOUD` (3) |

Dropped from today's schema:

- `decisions` with `reviewDepth`: they're incident questions ([eval-chain 06](../eval-chain/06-targeted-recording-check.md)).
- `notable`: free text the model picks is a summary, not a fact.

`buildWindowObservationRequest`'s `<questions>` block of decision points goes with them. The prompt version is `RECORDING_OBSERVATION_PROMPT_VERSION = 2`, and the run's `version` is that value.

## Verification

Video has no text to quote-check, so [05](05-annotations.md#rules-every-model-kind-follows)'s quote rule becomes these checks, all in `normalizeWindowObservation` (extended):

- A `clip`/time that doesn't parse, or falls outside its clip, drops the item (today's `toWallClockMs`).
- A step is clamped to the window and trimmed so steps don't overlap (today's rule).
- A `turnKey` must be an `E:` turn key present in the window's context. Otherwise it's set to null and the step is kept.
- An `unreadable` window writes no item rows, only its window row (below).

**Trust comes from calibration.** #181 deleted the old runner, so PR 4b rebuilds it: `bun run eval:recording` observes each hand-labelled fixture's windows in memory and `score-recording-calibration.ts` scores them against `recordingCalibrationFixtureSchema`. It measures active-vs-idle and per-activity agreement per minute (with a confusion matrix), unhooked-AI recall and false positives, said-aloud recall, cost per 90 minutes and wall time ([pr4b, Checkpoint 3](pr4b-recording-observations.md#checkpoint-3--calibration)). The decision scoring moves to [eval-chain 06](../eval-chain/06-targeted-recording-check.md#done-when)'s calibration. Approach doesn't read the kind until the [targets](pr4b-recording-observations.md#targets) are met.

## Storage

Rows in `capture_annotation` with `kind = recording_observation`, `producer = model`, `run_id` and `session_record_id` set. [05](05-annotations.md#capture_annotation) gains:

| Column | Type | Notes |
|---|---|---|
| `range_start`, `range_end` | timestamp, nullable | Server clock. Set on every `recording_observation` row and no other (the writer; the check only pairs them, [05](05-annotations.md#capture_annotation)). Point items (a quote, an unhooked moment) have `range_start = range_end` |
| `item_key` | text, nullable | Identity within a run for items that aren't L1 rows: `W3` for a window row, `W3.2` for its second item. Null for every other kind |

`model` rows lose their `(run_id, subject_key)` unique for two partial unique indexes: `(run_id, item_key) where item_key is not null` for observation rows, and `(run_id, subject_key) where run_id is not null and item_key is null`, which keeps `prompt_intent`'s key as it is. A single `NULLS NOT DISTINCT` key over all three columns would collide every rule row ([pr4b](pr4b-recording-observations.md#corrections-to-11-07-and-the-pr-plan)).

One row per item:

| `value.item` | `subject_key` | `value` | `quote` |
|---|---|---|---|
| `window` | null | `{ item, outcome, visibility, segmentCount }`. `outcome` is `RecordingObservationWindowOutcome`: `observed`, `unreadable`, `failed` | null |
| `step` | the step's `turnKey`, else null | `{ item, app, activity, description }` | null |
| `unhooked_agent` | null | `{ item, tool, description }` | null |
| `said_aloud` | null | `{ item }` | the verbatim speech |

`value` is `RecordingObservationValue`, a discriminated union on `item`, in `src/lib/types/capture.ts`. It joins `CaptureAnnotationValue`. `RecordingObservationItem` is a TS-only enum in `src/lib/enums/capture.ts`.

**The window row is what makes "nothing" honest.** A stretch inside an `observed` window with no step rows was watched and nothing happened; a stretch with no window row, or a `failed` one, wasn't watched. Consumers render the two differently.

`capture_annotation_run.item_count` counts item rows; `unclear_count` counts `unreadable` and `failed` windows.

### Evidence keys

An observation is cited as **`O:<capture_annotation.id>`**. Model rows are never rewritten, so the key is stable for as long as the run exists.

- [Eval-chain 06](../eval-chain/06-targeted-recording-check.md)'s incident moments keep `O:<incident key>:<n>` (`O:X3:01`). `parseEvidenceKey` tells the two apart by shape: two segments after `O:` is an incident moment, one is an annotation row.
- `resolveEvidence` ([07](07-query-api.md#resolveevidence)) resolves annotation `O:` keys from `capture_annotation`. Each resolves to its range, its label and a "Watch" link into the Recording sheet (`recording-moment-jump-button.tsx`). The link is hidden once footage is purged.
- Approach's old `O:OP:<n>` opening keys are gone: the opening is read from these rows ([eval-chain 11](../eval-chain/11-approach.md#the-first-minutes)).

## Model and cost

- **Model:** `MODEL_RECORDING_OBSERVATION` goes back to **`gemini-3.8-flash`**, on a paid Gemini key. It was moved to `gemini-3.5-flash-lite` on 2026-09-30 only because the free tier returned 503s and capped requests at 20 a day. That was a quota workaround, not a quality choice. If calibration shows flash misreading activity, the next step is `gemini-3.1-pro-preview`, not more frames.
- **Tuning:** `DEFAULT_RECORDING_OBSERVATION_TUNING`: 1 fps, low media resolution. Medium resolution is the first knob if small text (diffs, terminal output) is misread.
- **Cost:** about 100 tokens per second of footage at low resolution (frames plus audio), so roughly 540k input tokens for a 90-minute attempt. At `GEMINI_MODEL_PRICES`' 3.8-flash input price, that's about **$0.40 per attempt at low resolution and $1.20 at medium**, plus a few cents of context and output. Measured on the dev stack: about **$0.0084 per footage minute, so about $0.75 per 90 minutes** at low resolution, context and output included ([pr4b, Verified](pr4b-recording-observations.md#verified)). Calibration confirms it across the fixtures. Usage is ledgered per call by `createVideoCompletion`, as today.
- **Time:** about 18 windows for 90 minutes, 4 at a time. A window measured about 4.5–5 minutes, since `RECORDING_OBSERVATION_TIMEOUT_MS` covers only the model call, not downloading the clips and uploading them to the Files API. So expect **20–25 minutes** after the record is built.

Calls go to Google's API directly, not through OpenRouter, as recording-analysis 01 set up. The consent the candidate gave (V2+) covers analysing the recording, including its audio, with Gemini (`src/lib/constants/assessment-recordings.ts`).

## Retention

Footage is purged after `ASSESSMENT_RECORDING_RETENTION_DAYS` (default 180) by `purgeAssessmentRecordingFootage`. Observation rows aren't. They live as long as the scope, like every L3 row, so Approach and the copilot keep working after the footage is gone. Only the Watch links stop working.

A run requested after the purge is `unavailable` (`FootageDeleted`), so a projector bump that builds a new record for an old scope has no observations. Consumers show that limit. Re-observing purged footage is impossible by design.

## With eval-chain 06

The incident check stays as [eval-chain 06](../eval-chain/06-targeted-recording-check.md) designs it: its own clips, kind-specific categorical questions, answers on the incident (L4). Nothing in this doc changes its level rule.

Two optional reuses, not required for either to ship:

- An incident clip's context can include the observation steps that overlap it, so Gemini knows what came just before.
- The Recording sheet can show observation steps as a lane under the existing commit and prompt markers ([eval-chain 08](../eval-chain/08-incident-report-ui.md)).

## Not in this cut

- **Camera footage.** Simulations and follow-ups record a camera stream. Nothing observes it.
- **Simulation attempts.** A simulation's screen is observed if it has one, but nothing reads observations for simulations until the simulation report exists.
- **Follow-up scopes.** Their records aren't built in this cut ([04](04-session-record.md#out-of-scope)).
- **A per-window LLM summary or session roll-up.** Consumers compute structure by rule and write their own cited words ([eval-chain 11](../eval-chain/11-approach.md#the-narrative)).

## Files

| File | Change |
|---|---|
| `src/server/db/schema.ts` | `recording_observation` on `capture_annotation_kind`; `capture_annotation.range_start`, `range_end`, `item_key`; the range check; the model-row unique widened |
| `src/lib/enums/capture.ts` | `CaptureAnnotationKind.RecordingObservation`; `RecordingObservationItem` (TS-only) |
| `src/lib/types/capture.ts` | `RecordingObservationValue` in `CaptureAnnotationValue`; range and item key on `CaptureAnnotationRow` |
| `src/lib/schemas.ts` | `recordingObservationSchema`; `recordingWindowObservationSchema` deleted; calibration fixture schema without decisions |
| `src/lib/constants/capture.ts` | `CAPTURE_EAGER_ANNOTATION_KINDS` gains the kind |
| `src/lib/constants/recording-observations.ts` | `RECORDING_OBSERVATION_PROMPT_VERSION = 2`, `RECORDING_OBSERVATION_PARALLEL_WINDOWS`; `RECORDING_OBSERVATION_MAX_NOTABLE` deleted |
| `src/lib/constants/models.ts` | `MODEL_RECORDING_OBSERVATION = "gemini-3.8-flash"` |
| `src/lib/enums/recording-observations.ts` | `DecisionPointSource`, `DecisionPointOutcome`, `ObservedDecisionOutcome` move to eval-chain 06's incident check, or are deleted if it hasn't landed |
| `src/lib/helpers/recording-observations/build-observation-windows.ts` | **new**, pure |
| `src/lib/helpers/recording-observations/build-window-observation-request.ts`, `normalize-window-observation.ts` | New schema; no decision points; `turnKey` check |
| `src/lib/helpers/recording-observations/render-window-context.ts` | Deleted; `renderCaptureRows` replaces it |
| `src/lib/helpers/recording-observations/list-recording-observation-moments.ts` | Deleted; PR 5's `resolveEvidence` labels `O:` rows itself |
| `src/lib/helpers/recording-observations/score-recording-calibration.ts` | Activity agreement, unhooked-AI and said-aloud matching; no decisions |
| `src/server/services/recording-observations/observe-recording-window.ts` | Takes a window and rendered context; no decision points |
| `src/server/services/capture-annotations/list-observation-windows.ts`, `observe-recording-observation-window.ts` | **new**: list a record's windows; build one window's context and observe it |
| `workers/workflows/capture-annotations/label.ts` | The `recording_observation` branch: eligibility, window steps, parallel cap |
| `src/server/services/capture-query/resolve-evidence.ts` | Annotation `O:` keys ([07](07-query-api.md#resolveevidence)) |
| `tests/unit/recording-observations/*` | Windows, normalisation, keys |

## Done when

- A timed attempt with footage gets a completed run right after its record is built, with one `window` row per window and every row inside a window's range.
- A take-home, a pre-V2 consent and a purged recording get no run, and invoking the kind returns `unavailable` with the right reason.
- An `unreadable` window has a window row and no item rows; a `failed` window has a window row with outcome `failed`, and the run still completes.
- Retrying one window's step re-observes that window only; the run's rows are written once, at completion.
- A step that cites an `E:` key not in its context keeps the step with a null `turnKey`.
- An `O:<id>` key resolves to its range and label, and its Watch link lands inside the range in the Recording sheet.
- On the calibration fixtures, per-minute activity agreement meets the target set in the calibration run, and the measured cost per 90 minutes is written into [Model and cost](#model-and-cost).
- `getWindow` over a stretch with no prompts returns the observation steps for it ([07](07-query-api.md#getwindow)); the copilot's `get_window` shows them from PR 5.

## Open questions

1. **Cost ceiling.** Whole-session coverage costs about $0.40–$1.20 per 90 minutes. Is there a per-attempt ceiling above which windows are sampled (the opening, telemetry-dark stretches, the last 10 minutes) instead of watched in full? Recommendation: no ceiling until calibration measures real cost.
2. **Run before the record?** Footage is final about 10 minutes after submit; the record waits out the 15-minute telemetry grace. Observing could start earlier against live L1, at the cost of lineage (the context wouldn't be the frozen record). Recommendation: keep it after the record; the delay is a few minutes.
