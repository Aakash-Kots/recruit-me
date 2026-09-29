# 03 — Window observation (the map call)

Series: [README](README.md)

## Context

This is the only place video meets a model. Each window of about 5 minutes becomes one Gemini call:
- **Input:** the window's clips (video plus audio), the brief, the telemetry context and the decision points from 02.
- **Output:** a small, strictly shaped observation. It is stored, and only keys and counts cross the Inngest step boundary, the same discipline R2 follows for its window digests.

Flash is asked to **describe**, never to **judge**. Grading happens later, in text, on a stronger model (05). Keeping the video prompt descriptive and enum-heavy is what makes Flash reliable here.

## Depends on

- [01](01-gemini-video-client.md): `gemini`, `upload-window-clips.ts`, model and constants, usage accounting.
- [02](02-windows-and-decision-points.md): `RecordingObservationWindow`, decision points, `render-window-context.ts`.
- **Prior art:** `digest-ai-collaboration-window.ts`, `store-ai-collaboration-digest.ts` and the `assessment_ai_collaboration_digest` table (`schema.ts` ~L2153).

## Design

### Prompt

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

### Output schema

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

### Validation and normalisation

`src/lib/helpers/recording-observations/normalize-window-observation.ts` is pure. It takes the parsed output plus the window, and returns a `StoredWindowObservation` with **wall-clock** times.
- **Times:** parse `mm:ss`; reject clip indexes outside `1..n`; clamp offsets to `[0, clip duration]`; convert with `clip.startedAt + offset`. Drop a step with `end < start`.
- **Decisions:**
  - Keep only keys shown for this window, and drop duplicates.
  - A shown key the model skipped gets `reviewDepth: null` and `outcome: unclear`. It is counted as unobserved, never as `none`.
  - The telemetry outcome (02) wins over the model's `outcome` where they conflict. The model's outcome is kept only for `steered` / `interrupted`, which telemetry can't see.
- **Keys:** assign each kept step, decision, unhooked moment, said-aloud note and notable note an observation key `O:<windowOrdinal>.<n>`. These are the only citations the judge can use (05).
- **Failure handling:**
  - On a zod parse failure, re-ask once with the error appended.
  - If that fails too, the window is **undigested**: logged, counted against coverage, and never fatal to the run.

### Service and storage

`src/server/services/recording-observations/observe-recording-window.ts` is framework-agnostic and throws typed errors. It runs these steps:
1. Build decision points and context (02).
2. Upload the clips and call Gemini (01).
3. Normalise and store.
4. Release the files.
5. Return `{ outcome, stepCount, decisionCount }`, where `outcome` is `RecordingObservationWindowOutcome.Observed | Unreadable | Failed`.

The new table `assessment_recording_observation` mirrors the R2 digest table:

| Column | Type | Notes |
|---|---|---|
| `id` | text pk | |
| `runId` | fk → `assessment_eval_run`, cascade | |
| `attempt` | integer | Re-runs never read an older attempt's rows |
| `assessmentId` | fk → `assessment`, cascade | |
| `scope` | pgEnum `recording_observation_scope`: `window`, `timeline` | `timeline` is written by 04 |
| `windowKey` / `windowOrdinal` | text / integer, null on `timeline` | |
| `startedAt` / `endedAt` | timestamp | Wall clock of the window |
| `promptVersion`, `modelId`, `providerSlug` | | |
| `observation` | jsonb `StoredWindowObservation \| StoredTimeline` | |
| `inputTokens`, `outputTokens` | integer | Beside `llm_usage`, for a per-run cost read |
| `createdAt` | timestamp | |

- Unique `(runId, attempt, windowKey) where scope = 'window'` and `(runId, attempt) where scope = 'timeline'`, plus an index on `assessmentId`.
- The DB-backed enum `recording_observation_scope` needs a `pgEnum` **and** the TS `RecordingObservationScope`, with identical values.
- **Text outlives footage:** these rows are text, so they survive the retention purge, like `assessment_recording_coverage` does. They go when the assessment is deleted (cascade). They hold short descriptions only, and never frames.

### Activity

`workers/activities/recording-observations/observe-recording-window.ts` calls the service. It maps `GeminiQuotaError` to a retriable error and a schema or unreadable result to a non-retriable one, extending `to-inngest-error.ts`.

## Schema changes

- New pgEnum `recording_observation_scope`.
- New table `assessment_recording_observation`.
- The user runs `db:generate` and `db:migrate`.

## Files added / changed

| File | Change |
|---|---|
| `src/lib/enums/recording-observations.ts` | `ObservedApp`, `ObservedActivity`, `ReviewDepth`, `ObservedDecisionOutcome`, `RecordingObservationScope`, `RecordingObservationWindowOutcome` |
| `src/lib/schemas.ts` | `recordingWindowObservationSchema` |
| `src/lib/types/recording-observations.ts` | `StoredWindowObservation` and friends |
| `src/lib/helpers/recording-observations/build-window-observation-request.ts` | New |
| `src/lib/helpers/recording-observations/normalize-window-observation.ts` | New, pure |
| `src/server/services/recording-observations/observe-recording-window.ts` | New |
| `src/server/services/recording-observations/store-recording-observation.ts` | New |
| `src/server/db/schema.ts` | pgEnum and table |
| `workers/activities/recording-observations/observe-recording-window.ts` | New |

## Verification

- `normalize-window-observation`:
  - clip/offset conversion and clamping;
  - out-of-range clip;
  - unknown and duplicate `D` keys;
  - a missing `D` becoming unobserved;
  - the telemetry outcome winning;
  - `O:` key assignment being stable for the same input.
- `build-window-observation-request`: part order, a label before every video, `D` definitions rendered from constants.
- Manual: one real window with a known approve-without-looking and a known careful review. Check the stored row reads right (feeds 07).

## Open questions

- Should `saidAloud` be dropped if 07 shows Flash transcribes too literally? The prompt caps it; watch it.
