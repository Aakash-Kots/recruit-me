# 08 — Call audio in the recording

Series: [README](README.md)

## As built (PR 2)

The screen + camera recording this doc builds on shipped with 04, ahead of the call runtime:

- Every simulation pins `screen_recording_required = true` at issue, whatever the role assessment's own flag says.
- The pre-flight captures the **entire screen**, the **camera** and the **microphone**. The screen stream's audio track is a Web Audio mix (`callAudioMix` in `assessment-recording-store.ts`) that only the mic feeds so far.
- Start requires a live `work_session` take, as a timed code assessment does. The take runs from Start until collection.
- Collect emits the finalize event, both on the winning collect and on a lost race.
- The kind policy's `workSessionStreams` is `[screen, camera]` for a simulation and `[screen]` for code. `create-segment-upload.ts` refuses any other stream on a work-session take.
- The org detail page shows the Recording card and its sheet. `recording-player.tsx` has a Screen/Face swap.

What is left for this doc is **the caller's voice in that recording**, and the simulation markers on its timeline.

**PR 3 (06)** wired the caller's voice in: the playback worklet connects to `callAudioMix.destination` as well as the speakers, so the recording carries both sides of the call. Only the timeline markers are left.

## Context

A recruiter must be able to *watch and listen to* the call. The transcript (06) is the scored record, but it is lossy: an ASR error, a cut-off sentence, a long pause. The recording is what makes the report trustworthy and what a human reviewer falls back on. The screen shows what the candidate was looking at. The camera shows whether the person speaking is the candidate.

Kismet's recording pipeline is reused unchanged:
- `use-segmented-recorder.ts`: 60-second self-contained segments, an IndexedDB buffer, signed PUT upload, server clock offset, `fixWebmDuration`.
- `assessment_recording` takes, segments and coverage.
- Finalize and retention workflows.
- `recording-player.tsx` with markers and the camera picture-in-picture.

There is **no audio-only recorder mode**, no `audio` stream value, no audio mime list and no `<audio>` player. An earlier draft of this doc planned all four. The call's audio rides on the screen stream's audio track instead.

## Depends on

- 06: the client audio engine's playback node, and `simulation_conversation.started_at` for markers.
- `src/stores/assessment-recording-store.ts`: `microphoneStream`, `callAudioMix`.
- `src/hooks/use-segmented-recorder.ts`, `src/hooks/use-stop-recording-on-capture-end.ts`.
- `src/shared-components/recording-player.tsx`, `src/lib/helpers/assessment-recordings/build-recording-markers.ts`, `src/hooks/use-recording-seek.ts`.

## Design

### What is recorded

**The work-session take: the entire screen and the camera as video, and one audio track mixing the candidate's mic with the caller's playback, as the candidate heard it.**

- The mix is `callAudioMix`: one `AudioContext` and its `MediaStreamAudioDestinationNode`, built in the pre-flight. The destination's track is the screen stream's audio track, so the recorder needs no change.
- 06's engine builds its worklets **in that same context** and connects its playback node to `callAudioMix.destination` as well as to the speakers. Mixing happens *after* the playback worklet, so a barge-in's truncation is in the recording exactly as it happened, and the recording matches `heardText`, not the model's full intended turn.
- The mic source is processed (echo cancellation, noise suppression, auto gain) before it reaches the mix, so the recording holds what the relay received, not raw room audio.
- The take covers the **whole clock**, from Start to collection. The reading time before the call connects is recorded too: what the candidate had open before answering matters as much as during the call.
- It is the assessment's **`work_session` take**. Retention, finalize and the purge work unchanged. No new `assessment_recording_kind` value is needed.
  - A multi-exercise simulation (11) still records one take for the whole attempt. Exercise boundaries become markers, not takes.

We rejected server-side recording from the relay's PCM streams. It would record what the *model sent*, not what the candidate *heard*: playback jitter-buffering and barge-in flushes would be missing. It would also need an encoder and uploader on the Hono server, when the browser path already exists, is tested, and survives tab crashes through IndexedDB.

### Wiring the caller into the mix

06's `useSimulationCall` reads `callAudioMix` and `microphoneStream` from the store rather than calling `getUserMedia` or creating its own `AudioContext`:

- **Capture:** the 16 kHz PCM worklet reads from a source on `microphoneStream`, in `callAudioMix.context`.
- **Playback:** the 24 kHz playback worklet's output connects to both `context.destination` (the speakers) and `callAudioMix.destination` (the recording).
- **Hang-up:** disconnect the playback node from the mix. Never close the context: the store owns it, and `releaseStreams()` closes it when the take ends.
- The context was resumed by the Start click, so a call that connects later never records silence.
- A mic change in the pre-flight swaps only the mix's mic source node, so the recorder's track never changes.

If `callAudioMix` is missing (an attempt pinned before recording, see below), the engine builds its own context and the call is simply not recorded.

### Legacy attempts

Simulation rows issued before recording shipped are pinned `screen_recording_required = false`. They start without a take, show no Recording card, and their call is never recorded. They are dev-only, because the kind is off in production until 09.

### Interruptions

- **Tab close or crash mid-call.** Buffered segments upload on the next visit (existing). The take ends `page_closed` (existing). Reopening the page shows the pre-flight in Resume mode (04), which re-captures the screen, camera and mic. The call's reconnect (06) then wires the caller into the **new** take's mix. The gap between takes is the same gap 09 shows on the call timeline.
- **Mic lost** (a device unplugged). The mix track never ends, so `use-stop-recording-on-capture-end.ts` watches the raw `microphoneStream` tracks and ends the take `device_lost`. The call engine shows "Your microphone disconnected" and mutes. The call itself stays up for the reconnect grace (06).
- **Screen share stopped or camera lost.** Ends the take `device_lost`, as for code (existing).
- **Upload window.** The existing `ASSESSMENT_RECORDING_UPLOAD_GRACE_MS` (10 min after submission) applies unchanged.

### Finalize

Unchanged from code: coverage over the whole assessment clock, `[started_at, submitted_at]`. The call window is not used as the coverage window: the screen and camera are expected for the whole clock.

### Playback markers

`RecordingMarkerKind` (TS-only) gains:
- `turn`: the start of each candidate turn;
- `interruption`: a candidate barge-in;
- `connection`: a drop or resume;
- `mood`: if `set_mood` exists.

`build-recording-markers.ts` gains a simulation builder from turns and events. **Transcript sync** belongs to 09. The player exposes `seekTo(ms)` through `use-recording-seek.ts`, as it already does for the code answer board's Jump.

**Alignment.** Segment timestamps are server-clock-corrected (existing offset). Turn times are server wall-clock from the relay. Both are absolute, so recording time `t` maps to turn times directly, with no extra sync step. Expect some skew between when the relay saw audio and when the browser played it (jitter buffer, ~100–300 ms). The transcript highlight tolerates it (09). If 01 measures more, apply a constant `SIMULATION_PLAYBACK_ALIGNMENT_OFFSET_MS`.

## Schema changes

None.

## Files added / changed

| File | Change |
|---|---|
| `src/hooks/use-simulation-call.ts` (06) | Builds its worklets in `callAudioMix.context`; captures from `microphoneStream`; connects playback to `callAudioMix.destination` |
| `src/lib/enums/assessment-recordings.ts` | New `RecordingMarkerKind` values |
| `src/lib/helpers/assessment-recordings/build-recording-markers.ts` | Simulation markers from turns and events |
| `tests/unit/assessment-recordings/*` | Marker building from turns |
