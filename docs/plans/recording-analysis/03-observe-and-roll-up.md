# 03 — Observe and roll up (map, reduce, calibration)

Series: [README](README.md)

## Context

This is the only place video meets a model, and the place its output is made whole-assessment. It ships as one PR with three parts:
1. **Observe (the map).** Each window of about 5 minutes becomes one Gemini call:
   - **Input:** the window's clips (video plus audio), the brief, the telemetry context and the decision points from 02.
   - **Output:** a small, strictly shaped observation.
2. **Roll up (the reduce).** Window observations are fine-grained and local. The judge and the recruiter-facing timeline both need a whole-assessment view:
   - **deterministic metrics**, computed in code, because counts never come from a model;
   - a **phase timeline**: one text-only model call that merges window steps into at most 12 phases, each citing the `O:` keys it rests on.
3. **Calibration.** A script that runs 1 and 2 against labelled fixture recordings, so the prompt and constants are tuned **before** 04 builds the judge on top of them.

Flash is asked to **describe**, never to **judge**. Grading happens later, in text, on a stronger model (04). Keeping the video prompt descriptive and enum-heavy is what makes Flash reliable here.

Everything here returns results **in memory**. Nothing is stored and no eval run is needed, so the calibration script can drive it on any recorded assessment. 04 adds the table, the workflow that persists these results, and the judge.

## Depends on

- [01](01-gemini-video-client.md): `withUploadedWindowClips`, `createVideoCompletion`, `build-window-video-parts.ts`, the model and constants.
- [02](02-windows-and-decision-points.md): `RecordingObservationWindow`, `list-recording-observation-windows.ts`, decision points, `render-window-context.ts`.
- `assessment_recording_coverage`: `coverageRatio`, `gaps`.
- `createStructuredCompletion` (`src/server/ai/structured-completion.ts`) on OpenRouter, the same path every other text stage uses.
- **Prior art:** `digest-ai-collaboration-window.ts` (R2's map step) and `scripts/eval/` (the existing eval scripts).

## Design

### Observe: prompt

`src/lib/helpers/recording-observations/build-window-observation-request.ts` returns the ordered parts from 01. The system turn says:
- You are watching a screen recording of a candidate doing a timed coding assessment, with their microphone audio.
- **Describe only what is visible or audible.** Never guess at intent you can't see. If the screen is static or unreadable, say so.
- Cite times as `Clip n @ mm:ss`. Clips are labelled; offsets are within that clip.
- Telemetry times are accurate to about ±2 s.
- **For every `D` key**, say what was on screen between the asked and answered times, and pick a review depth:
  - `none`: the proposal or diff was never on screen, or it was on screen with no reading, e.g. the approval came while looking elsewhere, or within a moment of appearing.
  - `glance`: it was visible briefly, with no scrolling and no focus on the changed lines.
  - `read`: they visibly read it (scrolled through, cursor or selection on it, the diff opened, lingered on changed lines).
  - `verified`: they read it **and** checked it, by running tests or the app, opening the file, or searching the code.
- Report agent interactions you see that are **not** in `<decision_points>` (another AI tool, a chat in the browser) as `unhookedAgentMoments`.
- Note things said aloud only when they explain a decision (≤ 3). Don't transcribe.
- **Ignore personal content** such as notifications and messages. Never describe it beyond "off-task" or "notification".

The `D` definitions and enums are rendered from constants, so the prompt and the schema can't drift. Bump `RECORDING_OBSERVATION_PROMPT_VERSION` on any change.

### Observe: output schema

The enums go in `src/lib/enums/recording-observations.ts`. They are TS-only, because they live in jsonb.
- **`ObservedApp`:** `editor`, `terminal`, `browser`, `agent_ui`, `docs`, `other`.
- **`ObservedActivity`:**
  - `reading_brief`
  - `exploring_code`
  - `researching_web`
  - `reading_docs`
  - `prompting_agent`
  - `reviewing_agent_output`
  - `editing_code`
  - `running_app`
  - `running_tests`
  - `debugging`
  - `git`
  - `idle`
  - `off_task`
  - `other`
- **`ReviewDepth`:** `none`, `glance`, `read`, `verified`.
- **`ObservedDecisionOutcome`:** `approved`, `rejected`, `steered`, `interrupted`, `unclear`.

The zod schema `recordingWindowObservationSchema` goes in `src/lib/schemas.ts`:

```ts
{
  steps: Array<{ clip: int, start: "mm:ss", end: "mm:ss", app: ObservedApp, activity: ObservedActivity, description: string /* ≤140 */ }>,  // ≤ RECORDING_OBSERVATION_MAX_STEPS
  decisions: Array<{ key: `D${n}`, reviewDepth: ReviewDepth, onScreen: string /* ≤140 */, outcome: ObservedDecisionOutcome }>,
  unhookedAgentMoments: Array<{ clip, at: "mm:ss", tool: string /* ≤40 */, reviewDepth: ReviewDepth, description: string }>,  // ≤ 5
  saidAloud: Array<{ clip, at, note: string /* ≤140 */ }>,  // ≤ 3
  notable: Array<{ clip, at, note: string /* ≤140 */ }>,    // ≤ 3
  visibility: "clear" | "partly_unreadable" | "unreadable",
}
```

- Steps are contiguous-ish and cover the window; gaps between steps are allowed.
- `RECORDING_OBSERVATION_MAX_STEPS` starts at 12 per 5-minute window.

### Observe: validation and normalisation

`src/lib/helpers/recording-observations/normalize-window-observation.ts` is pure. It takes the parsed output plus the window, and returns a `StoredWindowObservation` with **wall-clock** times.
- **Times:** parse `mm:ss`; reject clip indexes outside `1..n`; clamp offsets to `[0, clip duration]`; convert with `clip.startedAt + offset`. Drop a step with `end < start`.
- **Decisions:**
  - Keep only keys shown for this window, and drop duplicates.
  - A shown key the model skipped gets `reviewDepth: null` and `outcome: unclear`. It is counted as unobserved, never as `none`.
  - The telemetry outcome (02) wins over the model's `outcome` where they conflict. The model's outcome is kept only for `steered` / `interrupted`, which telemetry can't see.
- **Keys:** assign each kept step, decision, unhooked moment, said-aloud note and notable note an observation key `O:<windowOrdinal>.<n>`. These are the only citations the judge can use (04).
- **Failure handling:**
  - On a zod parse failure, re-ask once with the error appended.
  - If that fails too, the window is **undigested**: logged, counted against coverage, and never fatal to the run.

### Observe: service

`src/server/services/recording-observations/observe-recording-window.ts` is framework-agnostic and throws typed errors. It runs these steps:
1. Load the window's clips, decision points and context with `loadRecordingObservationWindow({ assessmentId, windowKey, recordedBefore })` (02), using the watermark the list step returned.
2. Upload the clips and call Gemini (01), inside `withUploadedWindowClips` so the files are released before it returns.
3. Normalise.
4. Return `{ outcome, observation, usage }`, where `outcome` is `RecordingObservationWindowOutcome.Observed | Unreadable | Failed`.

It writes nothing beyond the `llm_usage` row `createVideoCompletion` already ledgers. Storing the observation and adding `usage.costNanoUsd` to the eval run are 04's job, in the workflow activity that owns `runId`/`attempt`.

### Roll up: metrics

`src/lib/helpers/recording-observations/summarize-observed-workflow.ts` is pure. It takes all window observations for the run attempt, plus the coverage stamp, and returns `ObservedWorkflowMetrics`.

| Metric | Definition |
|---|---|
| `observedMs`, `coverageRatio`, `omittedWindowCount`, `undigestedWindowCount` | How much of the session the eval actually saw |
| `activityShare` | ms per `ObservedActivity`, summed from step spans, as a share of `observedMs` |
| `researchShare` | `researching_web + reading_docs` share |
| `idleMs`, `offTaskMs`, `longestIdleMs` | From steps. Cross-checked with `idle_started`/`idle_ended` when the extension is present |
| `decisionCount`, by source (edit / permission / post-turn review) | From 02, observed decisions only |
| `reviewDepthCounts` | `none / glance / read / verified / unobserved` |
| `rubberStampRate` | Approved decisions with depth `none` and latency < `RECORDING_OBSERVATION_RUBBER_STAMP_MS`, over all approved decisions. `null` when there are fewer than `RECORDING_OBSERVATION_MIN_DECISIONS` |
| `medianApprovalLatencyMs` | Over approved edit and permission decisions |
| `rejectOrSteerCount` | Telemetry `rejected` / `denied`, plus model `steered` / `interrupted` |
| `postTurnReviewRate` | Share of post-turn review decisions with depth ≥ `read` |
| `verifiedAfterEditRate` | Share of turns with applied edits followed, before the next prompt, by a `running_tests` / `running_app` step |
| `manualFixAfterAgentCount` | `editing_code` steps within `RECORDING_OBSERVATION_MANUAL_FIX_MS` after an applied agent edit, on the same path where telemetry has it |
| `unhookedAgentMomentCount` | Plus the depth counts for those moments, kept separate |

- **Thresholds** go in `src/lib/constants/recording-observations.ts` and are tuned by calibration (below).
- **Rendering:** `render-observed-workflow-metrics.ts` renders the metrics as a `<metrics>` block for the judge (04). The UI (04) uses the raw metrics.

### Roll up: phase timeline

- **Service:** `src/server/services/recording-observations/roll-up-recording-timeline.ts`. It returns the timeline; 04 stores it.
  - **Input:** every window's steps, rendered one per line with `O:` key, wall-clock span, app, activity and description, plus gaps as explicit lines (`— recording gap 14:31–14:33: screen share stopped —`). At about 12 steps × 18 windows that is roughly 20k characters, so one call is enough. If it exceeds `RECORDING_OBSERVATION_TIMELINE_INPUT_CHARS`, merge adjacent identical-activity steps deterministically first.
  - **Model:** `createStructuredCompletion` with `MODEL_ASSESSMENT_EVAL` and `LlmCallStage.RecordingObservation`. Video stays the only Gemini surface.
  - **Output:** `recordingTimelineSchema`:

    ```ts
    { phases: Array<{ title: string /* ≤60 */, startedAt: iso, endedAt: iso, summary: string /* ≤240 */, observationKeys: string[] /* ≥1 */ }> }  // ≤ 12
    ```

- **Verification** is pure (`verify-recording-timeline.ts`):
  - every cited key was shown;
  - phases are ordered and non-overlapping (±5 s);
  - each phase's span covers its cited steps;
  - there are no phases inside a gap.

  One retry names the failures. If that fails too, fall back to a deterministic timeline: consecutive steps grouped by activity, titled from `OBSERVED_ACTIVITY_LABELS`. The eval never fails because the timeline call failed.

No video is involved past this point.

### Calibration

The whole point is telling "read the diff, then approved" from "approved while looking at Slack", and Gemini 3.8 Flash at 1 fps, low resolution, is an untested bet. The window size, fps, resolution and thresholds in 01–03 are starting guesses. This is how they get tuned, and the targets below must be met before 04 merges, because 04 makes the eval visible to recruiters.

#### Labelled fixtures

The user records 4–6 short sessions of 10–15 minutes against a real brief, each acted to a script. A sidecar JSON of the true labels goes in the gitignored `.context/recording-fixtures/<name>.json`:

| Fixture | Script |
|---|---|
| `rubber-stamper` | Auto-accept or approve every prompt within ~2 s, never open diffs, prompt again right away |
| `careful-reviewer` | Read each proposal, reject one and steer one, run tests after each turn |
| `auto-accept-reviewer` | Auto-accept mode, but read the full diff after every turn before prompting |
| `researcher` | Heavy docs and web research, few agent prompts |
| `stuck-and-recover` | A 3–4 minute idle or flailing stretch, then a recovery |
| `unhooked-agent` | Use a browser chatbot or an unhooked editor agent for part of the work |

Each label file lists:
- the assessment id;
- the decision points we expect, keyed by approximate wall time, with their true `reviewDepth`;
- the expected dominant activity per minute;
- the expected level band per dimension (checked by 04's `--judge`).

#### Tuning loop

`scripts/eval/run-recording-observation-calibration.ts` is a new script, `bun run eval:recording`. For each fixture it:
1. Lists the windows (02), then observes each one and rolls up (this doc), all in memory, under the current constants. The constants can be overridden by CLI flags: `--fps`, `--resolution`, `--window-segments`, `--mode static|agentic`.
2. Prints, per decision:

   ```text
   expected depth | observed depth | latency | onScreen
   ```

   followed by the overall review-depth agreement, the activity agreement per minute, the metrics, the timeline, and the tokens and cost.

**Targets before 04 merges:**
- ≥ 80% exact agreement on review depth, and ≥ 95% agreement on `none` vs `read|verified`. That second number is the rubber-stamp call, which is what matters.
- No invented steps over static or idle footage (spot-checked).
- Median cost per 90-minute-equivalent run is under the ceiling the user sets (README open question).

04 adds the last target, every fixture's `agent_oversight` level landing in its expected band.

**Levers, in order:**
1. Prompt wording and the depth definitions (bump the prompt version).
2. Smaller windows.
3. A second high-fps, high-resolution micro-call around each decision point (02 open question).
4. High resolution everywhere.
5. Agentic mode on whole takes (01 open question).

**Results:** record the chosen constants and the agreement numbers in this doc's As built section.

## Schema changes

None. 04 adds the observation table.

## Files added / changed

| File | Change |
|---|---|
| `src/lib/enums/recording-observations.ts` | `ObservedApp`, `ObservedActivity`, `ReviewDepth`, `ObservedDecisionOutcome`, `RecordingObservationWindowOutcome` |
| `src/lib/schemas.ts` | `recordingWindowObservationSchema`, `recordingTimelineSchema` |
| `src/lib/types/recording-observations.ts` | `StoredWindowObservation`, `StoredTimeline`, `ObservedWorkflowMetrics` and friends |
| `src/lib/constants/recording-observations.ts` | Prompt version, max steps, thresholds, `OBSERVED_ACTIVITY_LABELS` |
| `src/lib/helpers/recording-observations/build-window-observation-request.ts` | New |
| `src/lib/helpers/recording-observations/normalize-window-observation.ts` | New, pure |
| `src/lib/helpers/recording-observations/summarize-observed-workflow.ts` | New, pure |
| `src/lib/helpers/recording-observations/render-observed-workflow-metrics.ts` | New, `<metrics>` block |
| `src/lib/helpers/recording-observations/build-recording-timeline-messages.ts` | New |
| `src/lib/helpers/recording-observations/verify-recording-timeline.ts` | New, pure |
| `src/lib/helpers/recording-observations/build-fallback-recording-timeline.ts` | New, pure |
| `src/server/services/recording-observations/observe-recording-window.ts` | New |
| `src/server/services/recording-observations/roll-up-recording-timeline.ts` | New |
| `scripts/eval/run-recording-observation-calibration.ts` | New |
| `package.json` | `eval:recording` script |

## Verification

- `bun run check`.
- `normalize-window-observation`:
  - clip/offset conversion and clamping;
  - out-of-range clip;
  - unknown and duplicate `D` keys;
  - a missing `D` becoming unobserved;
  - the telemetry outcome winning;
  - `O:` key assignment being stable for the same input.
- `build-window-observation-request`: part order, a label before every video, `D` definitions rendered from constants.
- `summarize-observed-workflow`:
  - activity shares summing to about 1 over observed time;
  - `rubberStampRate` null under the minimum;
  - unobserved decisions excluded from rates;
  - manual-fix detection;
  - unhooked moments kept separate.
- `verify-recording-timeline`: unknown key, overlap, a phase in a gap, a span not covering its steps.
- Fallback timeline: deterministic grouping and labels.
- Manual: `bun run eval:recording` on the fixtures meets the targets above, with the numbers recorded here.

## Open questions

- Should `saidAloud` be dropped if calibration shows Flash transcribes too literally? The prompt caps it; watch it.
- Should the rubber-stamp threshold scale with diff size? A one-line edit can honestly be read in 2 s. The edit ledger has before/after hashes, not line counts. Start flat and revisit with calibration data.

## As built

Built 2026-09-29. Where this section and the design above disagree, this section wins.

- **The request builder returns `{ systemPrompt, contextText }`, not parts.** `createVideoCompletion` already assembles the parts (context, a label and a video per clip, "Answer as JSON."). 03 appends a `<questions>` block to 02's rendered context: the `D` keys to answer once each, plus `<previous_answer_error>` on a re-ask.
- **The wire schema is lenient.** A re-ask resends the whole video, so `recordingWindowObservationSchema` enforces shape and enums only. Caps and lengths are hinted with `.describe()` and enforced by `normalizeWindowObservation` (truncate with "…", slice). That keeps the one re-ask rare.
- **Failed attempts keep their cost.** `GeminiCompletionError` carries the attempt's `usage` when it is thrown after billing. `observeRecordingWindow` sums usage across attempts (`sumOpenRouterUsage`) and returns it even on `Failed`, so 04 can add it to the run.
- **A fourth outcome, `WindowNotFound`,** for a window key that no longer resolves under the watermark. Only `GeminiCompletionError` is re-asked; quota, upload and configuration errors propagate for 04's retry mapping.
- **Tuning is threaded as an optional input.** `RecordingObservationTuning = { windowSegments, fps, mediaResolution }` rides `createVideoCompletion`'s input; list/load take only `windowSegments`. Production passes nothing and keeps the defaults.
  - `DEFAULT_RECORDING_OBSERVATION_TUNING`, the `MediaResolution` default and the `--resolution` map live in `src/lib/constants/recording-observation-media.ts`, because they import `@google/genai` at runtime and `schemas.ts` (client-bundled) imports the main constants file.
- **No `--mode agentic`.** 01 built static `generateContent` only.
- **Idle comes from steps only.** Summarize reads stored observations, so 04 can recompute metrics from rows; the `idle_started`/`idle_ended` cross-check is deferred.
- **`manualFixAfterAgentCount` has no path check.** Steps carry no path. It counts `editing_code` steps starting within `RECORDING_OBSERVATION_MANUAL_FIX_MS` after an agent change (a post-turn review's `askedAt`, or an applied/modified edit's `answeredAt`), each step once.
- **A skipped `D` keeps its telemetry outcome.** Review depth and on-screen stay null (unobserved), but an applied or denied prompt still reads as approved or rejected.
- **The timeline reuses `LlmCallStage.RecordingObservation`.** `llm_call_stage` is a pgEnum, so a new stage would need a migration.
  - Over `RECORDING_TIMELINE_INPUT_CHARS` the step listing merges adjacent same-activity steps; if that still overflows, descriptions are dropped. The listing the model saw is what the verifier checks against.
  - It never throws: a failed call or a second unverified timeline falls back to one grouped in code.
- **Fixture labels are spans, not per-minute rows.** `recordingCalibrationFixtureSchema` is `{ assessmentId, decisions: [{ at, reviewDepth }], activities: [{ startedAt, endedAt, activity }] }`; the scorer walks each span a minute at a time. Expected level bands are **not** in the schema yet; 04's `--judge` adds them.
- **Calibration script.** `bun run eval:recording [--fixture <name>] [--fps <n>] [--resolution low|medium|high] [--window-segments <n>] [--confirm]`. Without `--confirm` it prints the window plan and spends nothing. It fails clearly if a fixture's recording has no coverage stamp (not finalized). The summary pools every fixture's matched decisions against the two targets.
- **Calibration numbers are owed.** They need the fixture recordings and labels above; record them here once `bun run eval:recording --confirm` has run.
