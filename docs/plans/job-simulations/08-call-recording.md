# 08 — Call recording

Series: [README](README.md)

## Context

A recruiter must be able to *listen* to the call. The transcript (06) is the scored record, but it is lossy: an ASR error, a cut-off sentence, a long pause. Audio is what makes the report trustworthy, and it is what a human reviewer falls back on.

Kismet already has a solid browser recording pipeline:
- `use-segmented-recorder.ts`: 60-second self-contained segments, an IndexedDB buffer, signed PUT upload, server clock offset, `fixWebmDuration`.
- `assessment_recording` takes, segments and coverage.
- Finalize and retention workflows.
- `recording-player.tsx` with markers.

It is **video-shaped**:
- `start()` refuses without a `screenStream`.
- The mime candidates are all `video/*`.
- The server accepts only `video/webm` and `video/mp4`.
- The player is a `<video>` element.

This doc adds an **audio-only mode** and records the call through it, reusing everything else.

## Depends on

- 06: the client audio engine's mixed `MediaStreamAudioDestinationNode`, and `simulation_conversation.started_at` for alignment.
- `src/hooks/use-segmented-recorder.ts`, `src/stores/assessment-recording-store.ts`.
- `src/lib/constants/assessment-recordings.ts`: `ASSESSMENT_RECORDING_MIME_CANDIDATES` (:191), `ASSESSMENT_RECORDING_CONTAINER_EXTENSIONS` (:203).
- `src/server/services/assessment-recordings/`: `begin-recording.ts` (`assertWorkSessionRecordable`), `create-segment-upload.ts`, `finalize-assessment-recording.ts`, `purge-assessment-recording-footage.ts`, `list-expired-recording-assessments.ts`.
- `src/shared-components/recording-player.tsx`, `build-recording-markers.ts`, `use-recording-seek.ts`.

## Design

### What is recorded

**One mono audio track: the candidate's mic mixed with the persona's playback, as the candidate heard it.**

- Mixing happens in the browser (06's engine), *after* the playback worklet. That means a barge-in's truncation is in the recording exactly as it happened, and the recording matches `heardText`, not the model's full intended turn.
- Mic processing (echo cancellation, noise suppression) is applied before the mix, so the recording holds what the relay received, not raw room audio.
- The mix starts when the call goes `live` and stops at `ended`. Nothing before connect or after hang-up is recorded, which is what 07 promises.
- It is recorded as the assessment's **`work_session` take**. For a simulation, the call *is* the work session.
  - Retention (`list-expired-recording-assessments.ts` keys off `work_session` coverage), finalize and the purge work unchanged.
  - No new `assessment_recording_kind` value is needed.
  - A multi-exercise simulation (11) records one take per exercise, and `assessment_recording.exercise_id` joins it then. v1 doesn't need it.

We rejected server-side recording from the relay's PCM streams. It would record what the *model sent*, not what the candidate *heard*: playback jitter-buffering and barge-in flushes would be missing, so the recording would not line up with the candidate's experience. It would also mean building an encoder and uploader on the Hono server, when the browser path already exists, is tested, and survives tab crashes through IndexedDB.

### Recorder: audio-only mode

`useSegmentedRecorder` gains a mode, as a discriminated union on its input:

```ts
type UseSegmentedRecorderInput =
  | { mode: RecorderMode.Screen; assessmentId; kind; … }          // today, unchanged
  | { mode: RecorderMode.AudioOnly; assessmentId; kind; … };
```

- `RecorderMode` (TS-only) goes in `src/lib/enums/assessment-recordings.ts`.
- **Screen mode** reads `screenStream` / `cameraStream` from the store, as today.
- **Audio-only mode** reads a new `callAudioStream` from `assessment-recording-store.ts`, which 06's engine sets to its destination node's stream when the call goes live. Its rotation is a single `AssessmentRecordingStream.Audio` stream.
- Mime selection uses `ASSESSMENT_RECORDING_AUDIO_MIME_CANDIDATES`:
  - `audio/webm;codecs=opus` (Chromium, Firefox)
  - `audio/mp4;codecs=mp4a.40.2` (Safari)
  - `audio/mp4`
- `fixWebmDuration` runs for `audio/webm` as well as `video/webm`. The check becomes `toBaseMimeType(...)` ∈ the webm set.
- The `audioBitsPerSecond` target is `ASSESSMENT_RECORDING_AUDIO_BITS_PER_SECOND` = 32_000. Opus at 32 kbps mono is transparent for speech, about 240 KB per 60-second segment.
- Everything else is shared and unchanged: rotation seams, the IndexedDB buffer, the upload queue, retries, the offset, end reasons, the interruption alerts from A5.

### Server acceptance

- `ASSESSMENT_RECORDING_CONTAINER_EXTENSIONS` gains `"audio/webm": "weba"` and `"audio/mp4": "m4a"`.
- `create-segment-upload.ts` validates the (stream, base mime) pair: `audio` stream ⇔ `audio/*` mime, `screen`/`camera` ⇔ `video/*`. A mismatch is the existing permanent upload failure.
- `ASSESSMENT_RECORDING_AUDIO_SEGMENT_MAX_BYTES` = 4 MiB, checked instead of the 25 MiB video cap for audio segments.
- `assertWorkSessionRecordable` (in `begin-recording.ts`) becomes kind-aware:
  - **code**: today's rules (timed and screen recording required).
  - **simulation**: in progress, and a **live or pending call** for the assessment exists. An audio take can only start once there is a call to record.
- **Stream enum.** Add `audio` to the `assessment_recording_stream` pgEnum and to `AssessmentRecordingStream`. Only one migration adds it, and no default or backfill in that migration uses it (the schema.ts gotcha).

### The candidate has no separate "share" step

For code assessments, the pre-flight (A4) makes the candidate share their screen and mic before Start. For a simulation, pre-flight (04) grants mic permission and plays a speaker test. The recording needs no extra permission, because it is built from the call's own audio graph.

This doc adds a check to `startAssessment` (04) for a simulation: the recorder must be *ready* (the mic permission is granted and audio recording is supported in this browser). It never requires that a take is *running*, because the take begins when the call connects, which is after Start.

### Work bar

04's workspace ships with the timer only. This doc adds the audio variant of `RecordingIndicator` to `assessment-work-bar.tsx`: "Recording call" while the call is live, and "Recording starts when you answer" before that.

### Interruptions

- **Tab close or crash mid-call.** Buffered segments upload on the next visit (existing). The take ends `page_closed` (existing). The call's reconnect (06) opens a **new take** when it goes live again, which is the existing multi-take model. The gap between takes is the same gap 09 shows on the call timeline.
- **Mic lost** (a device unplugged). The mic track ends, so the call engine shows "Your microphone disconnected" and mutes, and the take ends `device_lost`. The call itself stays up for the reconnect grace (06).
- **Upload window.** The existing `ASSESSMENT_RECORDING_UPLOAD_GRACE_MS` (10 min after submission) applies unchanged.

### Finalize

- This doc adds the step to `collectSimulationAssessment` (04) that emits the same `assessment-recording/recording.finalize` event the code collect path emits. Finalize computes coverage over the window **`[conversation.started_at, conversation.ended_at]`** rather than the whole assessment clock. The call is what should be covered; the reading time before it is not a gap.
  - This is a kind switch in `finalize-assessment-recording.ts` that picks the coverage window.
- `RecordingGapReason` gains nothing. Before-the-call time is simply outside the window.

### Playback

`recording-player.tsx` gets an audio mode:

- `RecordingPlayerMode.Audio`: an `<audio>` element driven by the same segment-list, seek and timeline logic (`use-recording-seek.ts` is element-agnostic, because it drives `currentTime` on a media element ref).
- The visual is a slim waveform/progress bar, since there is no video to show. The existing timeline with markers stays.
- `RecordingMarkerKind` (TS-only) gains:
  - `turn`: the start of each candidate turn;
  - `interruption`: a candidate barge-in;
  - `connection`: a drop or resume;
  - `mood`: if `set_mood` exists.
  - `build-recording-markers.ts` gains a simulation builder from turns and events.
- **Transcript sync** is 09's. The player exposes `currentTimeMs` and `seekTo(ms)`, which it already has for the code answer board's Jump.

**Alignment.** Segment timestamps are server-clock-corrected (existing offset). Turn times are server wall-clock from the relay. Both are absolute, so recording time `t` maps to turn times directly, with no extra sync step. Expect some skew between when the relay saw audio and when the browser played it (jitter buffer, ~100–300 ms). The transcript highlight tolerates it (09). If 01 measures more, apply a constant `SIMULATION_PLAYBACK_ALIGNMENT_OFFSET_MS`.

## Constants

| Constant (`src/lib/constants/assessment-recordings.ts`) | Value |
|---|---|
| `ASSESSMENT_RECORDING_AUDIO_MIME_CANDIDATES` | `audio/webm;codecs=opus`, `audio/mp4;codecs=mp4a.40.2`, `audio/mp4` |
| `ASSESSMENT_RECORDING_AUDIO_BITS_PER_SECOND` | 32_000 |
| `ASSESSMENT_RECORDING_AUDIO_SEGMENT_MAX_BYTES` | 4_194_304 |
| `ASSESSMENT_RECORDING_CONTAINER_EXTENSIONS` | + `audio/webm` → `weba`, `audio/mp4` → `m4a` |

## Schema changes

- `assessment_recording_stream`: add `audio`.

The user runs `bun run db:generate` and `bun run db:migrate`.

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts` | `audio` stream value |
| `src/lib/enums/assessment-recordings.ts` | `AssessmentRecordingStream.Audio`, `RecorderMode`, `RecordingPlayerMode.Audio`, new `RecordingMarkerKind` values |
| `src/lib/constants/assessment-recordings.ts` | Constants above |
| `src/hooks/use-segmented-recorder.ts` | Mode union; audio rotation; webm-duration fix for audio |
| `src/stores/assessment-recording-store.ts` | `callAudioStream` |
| `.../[assessmentId]/components/assessment-work-bar.tsx` | `RecordingIndicator` audio variant: "Recording call" while the call is live; "Recording starts when you answer" before it |
| `src/server/services/assessments/start-assessment.ts`, `collect-simulation-assessment.ts` | Recorder-ready check at Start; the finalize emission at collect |
| `src/hooks/use-simulation-call.ts` (06) | Publishes the mixed stream to the store |
| `src/server/services/assessment-recordings/create-segment-upload.ts` | Stream ⇔ mime validation; audio size cap |
| `src/server/services/assessment-recordings/begin-recording.ts` | Kind-aware `assertWorkSessionRecordable` |
| `src/server/services/assessment-recordings/finalize-assessment-recording.ts` | Call-window coverage for simulations |
| `src/shared-components/recording-player.tsx` | Audio mode |
| `src/lib/helpers/assessment-recordings/build-recording-markers.ts` (existing location) | Simulation markers |
| `tests/unit/assessment-recordings/*` | Mime/stream pairing; audio mime pick order; call-window coverage maths; marker building from turns |
