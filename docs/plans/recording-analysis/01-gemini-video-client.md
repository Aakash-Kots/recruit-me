# 01 — Gemini video client

Series: [README](README.md)

## Context

Every LLM call today goes through OpenRouter. The comment on `src/server/ai/openrouter.ts` says so outright: "All LLM calls route through here — never a vendor SDK". The chat's direct Gemini client (`gemini.ts`, `GEMINI_API_KEY`, `LlmProvider.Gemini`) was deleted in the 2026-09-23 rework.

Video needs things OpenRouter can't give us:
- a Files API upload, so we don't send ~25 MB of base64 per request;
- per-clip `fps` / `start_offset` / `end_offset`;
- `media_resolution`.

This doc brings back a direct Gemini client **for video only**.

## Depends on

- `src/server/storage.ts`: `downloadObject(key)` reads a segment's bytes from Supabase.
- `src/server/observability/record-llm-usage.ts`: `recordLlmUsage`, and the `llm_usage` table (`schema.ts` ~L3022).
- `src/lib/enums/ai.ts`: `LlmCallStage` (a pgEnum mirror) and `LlmProvider` (TS-only).
- `src/lib/constants/models.ts`: model ids.

## Design

### Client

- `bun add @google/genai`.
- `src/server/ai/gemini.ts` exports one `gemini` client: `new GoogleGenAI({ apiKey: env.GEMINI_API_KEY })`.
  - Timeout and retry bounds are set explicitly, for the same reason `openrouter.ts` gives: SDK defaults compose into very long silent waits.
  - There is no `import "server-only"`, so the Inngest handler on the Hono server can import it.
- `GEMINI_API_KEY` goes in the `server` section of `src/env.ts` and in `.env.example`. Make it optional, as other feature keys are. The eval settles `failed` with a clear error when the key is absent, and never crashes boot.
- Re-add `LlmProvider.Gemini = "gemini"`.
- Amend the `openrouter.ts` JSDoc to name the single exception: recording video goes to Gemini directly (`gemini.ts`).

### Model

`MODEL_RECORDING_OBSERVATION = "gemini-3.8-flash"` in `src/lib/constants/models.ts`.

The Gemini docs list 3.8 Flash as a video model, including agentic video. Still, **verify the slug with a live call before shipping**. In the 2026-09-14 chat incident a wrong Gemini slug failed silently.

### Files API lifecycle

This all runs inside one Inngest step, `observe-window-<key>`. Files never outlive the step.
1. Download each clip's bytes with `downloadObject(segment.storageKey)`. A window has at most `RECORDING_OBSERVATION_WINDOW_SEGMENTS` clips of up to 25 MiB each, and they are fetched in parallel.
2. `gemini.files.upload({ file: Blob, config: { mimeType: segment.mimeType, displayName: <segmentId> } })` for each clip, in parallel.
3. Poll `files.get` until each file is `ACTIVE`, bounded by `RECORDING_OBSERVATION_FILE_READY_TIMEOUT_MS`. Treat `FAILED` as a window failure.
4. Make the model call (below).
5. `finally`: `files.delete` each uploaded file. Log delete failures but never throw them; Gemini's own expiry is the backstop.

Both `video/webm` and `video/mp4` are supported by Gemini. Segments are already self-contained, because `fixWebmDuration` runs on every webm blob. No transcoding or concatenation is needed.

### Request shape

- **Static mode**, because we rely on per-clip `fps` and clipping, and those apply only in static mode.
- Parts are interleaved so the model can never confuse clips:

  ```text
  [system]  role + rules + output contract (03)
  [text]    <brief>…</brief>  <telemetry>…</telemetry>  <decision_points>…</decision_points>   (02)
  [text]    Clip 1 — 14:03:10 to 14:04:10
  [video]   fileUri clip 1, fps = RECORDING_OBSERVATION_FPS
  [text]    Clip 2 — 14:04:10 to 14:05:10
  [video]   …
  [text]    Answer as JSON.
  ```

- Use at most 10 videos per request (the Gemini 2.5+ limit). `RECORDING_OBSERVATION_WINDOW_SEGMENTS` must be ≤ 10.
- `media_resolution` is `RECORDING_OBSERVATION_MEDIA_RESOLUTION`, default low.
- Structured output: a JSON response with the schema derived from the zod schema in 03 (`z.toJSONSchema`). Parse the result with the zod schema, and never trust it unparsed.
- **API surface.** The current docs show video through `ai.interactions.create`. Confirm at build time whether `models.generateContent` still accepts `fileData` + `videoMetadata` together with a response schema, and whether `interactions` supports structured output. Use whichever supports all three of per-part `videoMetadata`, `media_resolution` and a response schema. Record the choice in this doc's As built section.

### Constants

These go in a new file, `src/lib/constants/recording-observations.ts`.

| Constant | Start value | Why |
|---|---|---|
| `RECORDING_OBSERVATION_WINDOW_SEGMENTS` | 5 | ~5 minutes per call keeps context small for Flash |
| `RECORDING_OBSERVATION_FPS` | 1 | The source is 5 fps. Behaviour, not text, is what we need |
| `RECORDING_OBSERVATION_MEDIA_RESOLUTION` | low | Telemetry supplies the text (prompts, tool names, paths) |
| `RECORDING_OBSERVATION_MAX_WINDOWS` | 24 | Per-run cost cap. Windows past it are sampled evenly |
| `RECORDING_OBSERVATION_FILE_READY_TIMEOUT_MS` | 120 000 | |
| `RECORDING_OBSERVATION_TIMEOUT_MS` | 180 000 | Per model call |
| `RECORDING_OBSERVATION_PROMPT_VERSION` | 1 | Stored on each observation row |

### Token budget

The Gemini docs give these rates:
- 66 tokens per frame at low resolution, or 258 at high;
- 32 tokens/s of audio;
- about 100 tokens/s of video at low resolution, or about 300 at high.

That puts a 5-minute window at about 30k input tokens at low resolution, or about 90k at high. The telemetry context and the system prompt add 2–6k.

A 90-minute take comes to about 18 windows and about 540k tokens per run at low resolution. 03's calibration decides whether low resolution is enough to tell "read the diff" from "glanced at it". If it isn't, the first lever is raising `fps` only around decision points (see 02), not raising resolution everywhere.

### Usage accounting

- Add `LlmCallStage.RecordingObservation = "recording_observation"` to **both** the `llm_call_stage` pgEnum in `schema.ts` and the TS enum, with identical values.
- Record every Gemini call through `recordLlmUsage` with:
  - `providerSlug: LlmProvider.Gemini`;
  - input/output token counts from `usageMetadata`;
  - the cost computed from a `GEMINI_PRICING` constant beside the model id.
- Increment `assessment_eval_run.costNanoUsd`, as the code-review proxy does.

### Privacy

- Use a **paid-tier** API key. Gemini's paid tier does not use inputs for training; the free tier may.
- Files are deleted as soon as the call returns.
- This is **not** the zero-data-retention guarantee `OPENROUTER_PROVIDER_PREFERENCES` gives text calls, and the doc must not claim it is. Google may keep request logs for abuse monitoring under its API terms. That is why 04 bumps the recording consent.
- Never send the camera stream. The work session has none today; guard on `stream = screen` anyway.

## Schema changes

- The `llm_call_stage` pgEnum gains `recording_observation`. The user runs `db:generate` and `db:migrate`.

## Files added / changed

| File | Change |
|---|---|
| `package.json` | `@google/genai` |
| `src/env.ts`, `.env.example` | `GEMINI_API_KEY` (server, optional) |
| `src/server/ai/gemini.ts` | New client |
| `src/server/ai/openrouter.ts` | JSDoc names the exception |
| `src/lib/enums/ai.ts` | `LlmCallStage.RecordingObservation`, `LlmProvider.Gemini` |
| `src/server/db/schema.ts` | pgEnum value |
| `src/lib/constants/models.ts` | `MODEL_RECORDING_OBSERVATION`, `GEMINI_PRICING` |
| `src/lib/constants/recording-observations.ts` | New constants |
| `src/server/services/recording-observations/upload-window-clips.ts` | Download, upload and await `ACTIVE`; returns handles plus a `release()` that deletes them |

## Verification

- Unit: request-part builder ordering (label then video per clip; fps and resolution set), and the zod → JSON schema round trip.
- Manual: one live call on a real 5-segment window. Confirm the slug, the token counts in `llm_usage`, and that the files are gone afterwards (`files.list`).

## Open questions

- Agentic video mode is up to 88% cheaper on long videos, but it ignores fps and clipping. Worth a calibration comparison (03) on a whole take instead of windows, once the static pipeline works.

## As built

Built 2026-09-28. Where this section and the design above disagree, this section wins.

- **API surface: `models.generateContent`.** The SDK (`@google/genai` 2.24) types accept every part we need in one request: `fileData` with per-part `videoMetadata.fps`, `config.mediaResolution` and `config.responseJsonSchema`. The video docs lead with `interactions.create`, but we don't need it for static mode. A live call still has to confirm it (see Verification).
- **Slug and price.** `gemini-3.8-flash` is confirmed against Google's pricing page. Paid tier through 2026-12-31:
  - $0.75/M input, at one rate for every modality, audio and video included;
  - $3.75/M output, thinking included;
  - $0.075/M cached.

  All three double on 2027-01-01. We don't add a `GEMINI_PRICING` constant. The call is priced from the existing `GEMINI_MODEL_PRICES` in `src/lib/constants/ai-key-prices.ts`, using the helpers the candidate key proxy uses:
  - `accumulateAiUsage` with `AiUsageFormat.GeminiGenerateContent`;
  - `findAiModelPrice`;
  - `priceAiUsage`.

  That table needs the 2027 bump for both callers.
- **Lifecycle is callback-shaped.** `withUploadedWindowClips({ segments }, observe)` lives in `src/server/services/recording-observations/with-uploaded-window-clips.ts`, replacing "handles + `release()`".
  - The `finally` is in one place, so no handle can escape the Inngest step.
  - A clip that fails processing deletes its own upload.
  - Delete failures are logged and never thrown.
- **The call** is `createVideoCompletion` in `src/server/ai/video-completion.ts`.
  - It ledgers every call before validating it, with `stage` passed in and `providerSlug = gemini`.
  - Cost is `null` when the response carries no `usageMetadata`.
  - It returns `{ data, usage }`.
  - It refuses more than 10 clips at runtime; there is no compile-time guard.
- **Eval-run cost is 03's job.** The observe step owns `runId`/`attempt`, so it adds `usage.costNanoUsd` to `assessment_eval_run.costNanoUsd`. `recordEvalRunModelUsage` doesn't fit that job, for two reasons: it would ledger the call a second time, and it would overwrite the run's `modelId`.
- **Constants that belong to later docs are not added yet.** `RECORDING_OBSERVATION_MAX_WINDOWS` (02) and `RECORDING_OBSERVATION_PROMPT_VERSION` (03) are left out. There is one addition, `RECORDING_OBSERVATION_FILE_POLL_INTERVAL_MS`.
- **Uploads take no per-request `httpOptions`.** In `@google/genai` 2.24, any `config.httpOptions` on `files.upload` makes the upload 404. Uploads therefore run under the client's 60 s timeout, which a 25 MiB segment clears at about 3.5 Mbps upstream.

  The client's own bounds are in `src/lib/constants/gemini.ts`.
- **Clip labels are UTC**: `Clip n — HH:MM:SS to HH:MM:SS UTC`. 02's telemetry block must use the same clock.
- **Smoke:** `bun scripts/dev/smoke-gemini-video.ts --recording <id> [--from <ordinal>] [--count <n>]`. It runs one window with a probe schema (`recordingObservationSmokeSchema`), prints the answer, tokens and cost, then fails if any upload is still listed in the Files API.
