# 01 — Voice spike

Series: [README](README.md)

## Context

The whole series rests on one assumption: a voice model can play an upset customer convincingly, in real time, through our own server, cheaply enough to put in front of candidates.

Nothing in Kismet does real-time audio today. There is no STT, no TTS, no WebRTC and no Gemini Live code. The only audio pieces are the mic level meter (`use-audio-level.ts`, `mic-level-meter.tsx`) and the chime (`play-chime.ts`).

Before we design schemas and screens around the assumption, we test it. This doc is a **throwaway, dev-only voice lab** with explicit go/no-go criteria. Its output is a filled-in **Findings** section in this doc, not a feature.

## Depends on

- `src/server/ai/gemini.ts`: the direct `GoogleGenAI` client (`GEMINI_API_KEY`, optional). `@google/genai` ^2.24.0 is already installed.
- `server/routes/copilot-ws.ts` and `server/index.ts`: the Hono `upgradeWebSocket` pattern and the global websocket `idleTimeout`.
- A **paid-tier** Gemini key. The free tier may use content for training, which is unacceptable for candidate audio even in a spike. Use staff voices only.

## Design

### Shape

It is the smallest possible version of the real architecture (06), so the numbers we measure are the numbers we'll get:

```text
/dev/voice-lab (Next page, dev-only)  ──wss──►  Hono /api/dev/voice-lab  ──►  Gemini Live
  mic AudioWorklet → PCM16 16k                     relay, logs timings           gemini-3.8-live
  PCM16 24k → playback worklet                     prints transcripts
```

- The page is gated by `NODE_ENV !== "production"` and an org-admin session. The Hono route is registered only when `NODE_ENV !== "production"`.
- The system prompt is a hard-coded "double-charged subscription" customer (the first starter template in 03). A textarea on the page overrides it, so we can iterate quickly on prompts.
- The page shows live input and output transcripts, a latency readout, and the raw server messages.

Spike code is deleted, not promoted, when 06 lands. 06 is written properly against the findings. Name the files `voice-lab-*` so the deletion is a single grep.

### What we measure

Record each item's numbers in Findings. Each runs at least 5 times, by at least two different speakers, with at least one on a laptop's built-in speakers and mic (no headphones).

| # | Question | Go if |
|---|---|---|
| 1 | **Realism**: does it sound and behave like an upset customer? Does it stay in character when the candidate is rude, off-topic or asks "are you an AI"? | 4 of 5 internal listeners would believe it for a practice call. It never breaks character in 10 adversarial attempts |
| 2 | **Latency through the relay**: time from the candidate stopping speaking to the first persona audio, measured in the browser | p50 ≤ 900 ms and p95 ≤ 1.6 s from a UK and a US-East browser to the deployed server region |
| 3 | **Barge-in**: talking over the persona stops it quickly, and the model knows it was cut off | Playback stops ≤ 300 ms after `interrupted`. The next persona turn doesn't repeat the cut-off sentence verbatim |
| 4 | **Echo**: on built-in speakers, does the persona hear itself and interrupt itself? | No self-interruption with `echoCancellation: true` on the mic track. If this fails, headphones become *required* rather than recommended (04) |
| 5 | **Transcription**: input and output transcription accuracy on names, numbers and order ids | Every hidden fact the persona reveals appears correctly in the output transcript. Candidate word error rate is good enough that a human reading it gets the meaning (by eye; no WER tooling) |
| 6 | **Turn boundaries**: can we rebuild clean turns from the transcription stream (partial chunks, `turnComplete`, `interrupted`)? | A deterministic rebuild into speaker turns with start and end times matches what was heard |
| 7 | **Speak-first**: the persona opens the call without the candidate speaking | Works via an initial `sendClientContent` "The agent has answered. Start the call." turn |
| 8 | **Tools**: `end_call` is called when the persona hangs up. It is sent while speaking under `NON_BLOCKING` behaviour | The persona says goodbye and *then* the tool call arrives, or we find the pattern that makes it reliable (e.g. `scheduling: WHEN_IDLE`) |
| 9 | **Session limits**: a 20-minute call crosses the ~10-minute connection lifetime | A `GoAway` → resume with the handle is inaudible or ≤ 1 s of silence, and context is kept. `contextWindowCompression` keeps a 20-minute audio session alive |
| 10 | **Mid-call injection**: we can tell the persona "the line dropped and reconnected" or "you have 1 minute left, start wrapping up" as a hidden turn | The persona reacts naturally, without reading the note aloud |
| 11 | **Bun compatibility**: `@google/genai` `live.connect` runs under Bun on the Hono server | It works, or we fall back to a raw WebSocket client for the Live protocol (that is acceptable; note it) |
| 12 | **Cost**: measured tokens per minute from `usageMetadata` | ≤ $0.05 per call-minute all in (audio in + out + text) |
| 13 | **Voices**: which prebuilt voices sound like believable callers | At least 4 usable voices across genders, recorded in a shortlist |

**Stop rule.** If 1, 2 or 4 fails on `gemini-3.8-live`, repeat the failing items on `gemini-3.8-live-extended-thinking`, then on OpenAI Realtime (`gpt-realtime`) through the same relay, before changing the architecture. If latency fails *only* because of the relay hop, measure browser-direct with an ephemeral token (`authTokens.create` with `liveConnectConstraints` locking model and system instruction) and reopen that decision in the README.

### What the spike deliberately skips

It skips auth tokens, DB rows, recording, the scenario schema, the candidate UI and evals. It uses one hard-coded prompt. None of it survives.

### Config under test

```ts
{
  model: "gemini-3.8-live",
  config: {
    responseModalities: [Modality.AUDIO],
    systemInstruction,                       // persona prompt
    speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    realtimeInputConfig: { automaticActivityDetection: { /* defaults first, then tune silence ms */ } },
    contextWindowCompression: { slidingWindow: {} },
    sessionResumption: {},
    enableAffectiveDialog: false,            // README decision; see 07
    tools: [{ functionDeclarations: [endCallDeclaration] }],
  },
}
```

Test `proactivity.proactiveAudio` both on and off. On may let the persona stay quiet during the candidate's filler ("um, let me check"), which makes it feel more human.

## Findings

**The lab was skipped (PR3).** The recruiter's Test call (06) runs the real relay with a debug rail of mood, revealed facts and tool calls, so it measures these questions on the production path. Fill the table in from Test-call runs. PR3 shipped with `MODEL_SIMULATION_VOICE = "gemini-3.8-live"`, provisional voices, default VAD, `set_mood` on, and the `@google/genai` Live client run under Bun with no workaround yet.

To be filled in when the spike runs. One row per question above: the measured value, go or no-go, and notes. Record the chosen model, voice shortlist, VAD settings and any SDK workaround here; 03, 05 and 06 read them.

| # | Result | Go? | Notes |
|---|---|---|---|
| 1–13 | | | |

## Files added / changed

| File | Change |
|---|---|
| `src/app/dev/voice-lab/page.tsx` + `voice-lab-*.tsx` | Dev-only lab page (deleted when 06 lands) |
| `public/worklets/voice-lab-capture.js`, `voice-lab-playback.js` | Capture and playback AudioWorklets (become the real ones in 06 if they hold up) |
| `server/routes/voice-lab-ws.ts` | Dev-only relay route, registered only outside production |
| `server/index.ts` | Conditionally register the route |
| `docs/plans/job-simulations/01-voice-spike.md` | Findings filled in |

No schema changes. No env changes (`GEMINI_API_KEY` exists).
