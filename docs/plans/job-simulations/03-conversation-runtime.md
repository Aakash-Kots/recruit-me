# 03 — Conversation runtime

Series: [README](README.md)

## Context

This is the engine room: a candidate's browser holds a live, two-way voice conversation with a persona, and the server keeps the authoritative record of it.

It is written to be **exercise-agnostic below the persona prompt**. The relay, the protocol, the persistence and the client audio engine don't know about "angry customers". They carry a compiled system instruction (04) and a set of tools, and they write turns. That makes a future text `chat` modality or an AI interviewer (10) the same runtime with a different adapter or prompt.

Findings from 01 override anything here. Specifically, the latency numbers, the VAD settings, the `end_call` scheduling and any Bun workaround.

## Depends on

- 01 findings (go on Gemini Live through a relay).
- 02: `assessment.kind`, `assessment.exercises` with minted ids.
- `server/routes/copilot-ws.ts`, `server/services/copilot/copilot-hub.ts`, `server/lib/helpers/copilot/authenticate-copilot-upgrade.ts`: the upgrade, auth and hub pattern to mirror.
- `src/server/services/copilot/mint-copilot-access.ts`, `src/lib/helpers/copilot/copilot-access-token.ts`: a token minted by a server action and signed with `BETTER_AUTH_SECRET`, plus `toCopilotSocketUrl`.
- `src/server/ai/gemini.ts`, `src/server/redis.ts`, `src/server/observability/record-llm-usage.ts`.
- `server/lib/helpers/api/rate-limit-by-*.ts`: rate-limit helpers.

## Design

### Topology

```text
Browser                      Hono (Bun)                                          Gemini Live
───────                      ─────────────────────────────────────────────       ───────────
useSimulationCall ──wss──►   /api/simulations/call                                
  (token in first frame)       authenticateSimulationCallUpgrade                 
                               SimulationCallHub  (one per live conversation)    
                                 ├─ VoiceSessionProvider (GeminiLiveProvider) ──wss──► live.connect
                                 ├─ TurnAssembler  → simulation_conversation_turn
                                 ├─ CallClock      → cap / wrap-up / dueAt
                                 └─ EventLog       → simulation_conversation_event
                               Redis: live-call registry, resumption handle, end signal
```

The web app still never *fetches* Hono. As with the copilot, a WebSocket is the allowed exception.

### Why relay, not browser-direct

Recorded here because it is the decision most likely to be second-guessed:

| Concern | Relay (chosen) | Browser-direct with an ephemeral token |
|---|---|---|
| Persona prompt and hidden facts | Never leave the server | `liveConnectConstraints` can lock them, but the client still names the config it connects with, and a leak in any SDK debugging surface exposes the scenario |
| Transcript integrity | The server writes turns straight from the provider stream | The browser would have to POST transcripts: forgeable, and lost on tab crash |
| Caps and deadlines | Enforced server-side, whatever the client does | Only the token expiry; the client can ignore a "wrap up" |
| Provider swap | An adapter behind a stable browser protocol | Each provider's browser SDK leaks into our client |
| Future workspace events (10) | The server already sits on the conversation, so it can inject "the agent just opened the refund screen" | Needs a second channel |
| Latency | One extra hop (~20–60 ms same region) | Lowest |
| Server load | Holds a socket pair per live call. Audio is small (~32 KB/s up, ~48 KB/s down) | None |

The relay's cost is one hop and a long-lived process. We already run one (the Docker Hono container), and it already hosts the copilot socket.

### Starting a call

1. The candidate page calls a server action, `startSimulationCall({ assessmentId, exerciseId })` → `startSimulationCallService`, which:
   - checks the assessment is `in_progress`, kind `simulation`, the caller is the candidate, and the exercise exists in the snapshot;
   - **finds or creates** the `simulation_conversation` for (assessment, exercise), under a unique index. A second call on an ended conversation throws `SimulationCallEndedError` (one call per exercise, no redial);
   - mints a short-lived call token (`mintSimulationCallAccessToken`, the copilot token pattern). Claims: `{ conversationId, assessmentId, userId, purpose }`, TTL `SIMULATION_CALL_TOKEN_TTL_SECONDS`;
   - returns `{ conversationId, wsUrl, token, callCapEndsAt }`. The persona's *display* name comes from the candidate projection (02), never the prompt.
2. The browser opens `wss://…/api/simulations/call` and sends a `hello` frame with the token as its first message, as the copilot does. The token is never in the URL, so it never lands in access logs.
3. The hub loads the conversation and the pinned exercise, compiles the persona prompt (04), and connects to the provider. On the **first** connect it injects the speak-first turn, and the persona opens the call.

Preview calls (04, Test call) take the same path, minted by `startSimulationPreviewCall({ roleAssessmentId, draft })`. The conversation row has `purpose = preview`, `assessment_id` null, and the draft scenario is stored on it (see Persistence).

### Browser ↔ relay protocol

Binary frames carry audio. Text frames carry JSON control messages. The schemas are zod discriminated unions in `src/lib/schemas.ts`, the kinds are TS enums in `src/lib/enums/simulations.ts`, and the relay validates every inbound frame.

**Audio**
- Up: raw PCM16 LE mono 16 kHz, in 20–40 ms chunks.
- Down: raw PCM16 LE mono 24 kHz, as the provider sends it.
- There is no per-frame header. The socket carries exactly one conversation, and ordering is TCP's.

**Client → relay** (`SimulationCallClientFrameKind`)

| Frame | Meaning |
|---|---|
| `hello { token, resume: boolean }` | Authenticate. `resume` means "I was here before; don't replay the opening" |
| `hang_up` | The candidate pressed End call |
| `playback_mark { itemId, playedMs }` | How much of a persona turn was actually played before a barge-in or stop. Advisory, used for the turn's `heardText` estimate and recording alignment |
| `ping` | Heartbeat. See Keepalive |

**Relay → client** (`SimulationCallServerFrameKind`)

| Frame | Meaning |
|---|---|
| `ready { startedAt, callCapEndsAt, resumed }` | The provider is connected and audio may flow |
| `persona_turn_started { itemId }` / `persona_turn_ended { itemId }` | Brackets a persona utterance, so the client can mark playback |
| `interrupted { itemId }` | The provider detected barge-in. The client must **flush its playback queue immediately** |
| `caption { speaker, text, final }` | Live transcription, shown only if the candidate turns captions on (07) |
| `state { phase }` | `connecting` · `live` · `reconnecting` · `ending` · `ended` |
| `ended { reason }` | The call is over. `SimulationConversationEndReason` |
| `error { code, retryable }` | A typed failure. No provider error text is forwarded |
| `superseded` | Another tab took over this call. The client shows "This call continued in another tab" and stops audio |
| `pong` | |

The relay never sends the persona prompt, hidden facts, tool calls or mood to an assessment call. For **preview** calls only, it also sends `debug { mood, toolCalls }` so the recruiter can see the persona's state (04).

### Provider adapter

```ts
/** A live voice conversation with a model, as the relay sees it. */
interface VoiceSessionProvider {
  connect(input: VoiceSessionConnectInput): Promise<void>;
  sendAudio(pcm16k: Uint8Array): void;
  injectContext(note: string): void;                // a hidden turn: "the line reconnected", "wrap up"
  close(): Promise<void>;
  on(handler: VoiceSessionEventHandler): void;       // audio, transcripts, turn complete, interrupted, tool call, usage, goAway, resumptionHandle, closed
}
```

- It is an `interface`, not a `type`, because it is a class contract (`GeminiLiveProvider implements VoiceSessionProvider`). The types live in `server/lib/types/simulations.ts`.
- `GeminiLiveProvider` in `server/services/simulations/gemini-live-provider.ts` wraps `gemini.live.connect` (or the raw-socket fallback if 01 found one necessary). It translates:
  - `serverContent.modelTurn.parts[].inlineData`: audio out.
  - `serverContent.inputTranscription` / `outputTranscription`: transcript fragments.
  - `serverContent.interrupted` / `turnComplete` / `generationComplete`.
  - `toolCall` → a tool event. The adapter answers with `sendToolResponse`.
  - `usageMetadata` → usage.
  - `goAway { timeLeft }` → reconnect *now* with the latest handle.
  - `sessionResumptionUpdate { newHandle, resumable }` → store the handle.
- `injectContext` is `sendClientContent({ turns: [{ role: "user", parts: [{ text: "[call note] …" }] }], turnComplete: false })`. The persona prompt (04) tells the model that `[call note]` lines are stage directions, never spoken.
- It is constructed with the pinned config: `MODEL_SIMULATION_VOICE`, the voice from the scenario, `enableAffectiveDialog: false`, both transcriptions on, `contextWindowCompression: { slidingWindow: {} }`, `sessionResumption: { handle }`, VAD settings from 01, and tools from 04.

### Session management

**Provider reconnects (GoAway / ~10-minute connection limit).**
- The adapter reconnects with the latest resumption handle *while the old connection is still draining*, and swaps sockets once the new one is `ready`.
- The browser never sees it, except for a short `state: reconnecting` if the swap takes longer than `SIMULATION_CALL_PROVIDER_RECONNECT_GRACE_MS`.
- The handle is also written to Redis (`simulation:call:<conversationId>:handle`, TTL 2 h, which matches Gemini's handle validity).

**Candidate reconnects (a tab reload, a Wi-Fi blip).**
- When the browser socket drops, the hub keeps the provider session open for `SIMULATION_CALL_CLIENT_RECONNECT_GRACE_MS` (30 s), muting any persona audio produced meanwhile.
- A `hello { resume: true }` within that window reattaches, and the hub injects `[call note] The line crackled and dropped for a few seconds; the agent is back.` so the persona reacts like a person would.
- After the grace window, the hub closes the provider session but **does not end the conversation**. A later `hello` (while the assessment clock is still running) reconnects with the stored handle and the same note.
- If the handle has expired or is not resumable, the hub starts a fresh provider session **seeded with a text recap**: the last `SIMULATION_CALL_RESEED_TURNS` turns from our own transcript, as a `sendClientContent` history. The persona keeps its memory, even if the provider has lost it.
- Every drop and resume writes a `connection_dropped` / `connection_resumed` event with the gap in ms, and 08 shows gaps on the call timeline.

**One live socket per conversation.**
- The Redis key `simulation:call:<conversationId>:owner` (SET NX with a TTL, refreshed by heartbeat) names the hub instance and socket.
- A second tab's `hello` takes over: the old socket gets a `superseded` frame and is closed, and the conversation carries on in the new tab. This mirrors how the recording store handles a second tab.

**Call clock.**
- `CallClock` holds `callCapEndsAt = min(startedAt + maxCallMinutes, assessment.dueAt)`, computed on the server.
- At `SIMULATION_CALL_WRAP_UP_LEAD_SECONDS` before it, the hub injects `[call note] You need to leave in about a minute. Start wrapping up naturally.`
- At the cap it lets the current persona turn finish (bounded by `SIMULATION_CALL_CAP_OVERRUN_MS`), then ends with `call_cap_reached`, or `time_expired` if `dueAt` was the binding limit.

**Ending.** A call ends on the first of:

| End reason (`SimulationConversationEndReason`) | Trigger |
|---|---|
| `candidate_hung_up` | `hang_up` frame |
| `persona_hung_up` | The persona called `end_call` (04). The hub waits for that persona turn's audio to finish, then ends |
| `call_cap_reached` | CallClock |
| `time_expired` | `dueAt` reached, via CallClock, or the collect path's end signal |
| `connection_lost` | The candidate never came back before the assessment was collected |
| `cancelled` | The assessment was cancelled |

When it ends, the hub:
- flushes any open turn;
- writes `ended_at`, `end_reason` and final cost;
- closes the provider session;
- sends `ended`;
- deletes the Redis live keys;
- and **for an assessment call** calls `collectSimulationAssessment` (07). Ending the call is the submission.

**External end signal.** Collect, cancel and the deadline path can end a call that is live on some hub. They publish to `simulation:call:<conversationId>:end` (Redis pub/sub) and also mark the row. A hub that is holding that conversation ends it with the given reason. A row whose owner is gone (a crashed hub) is closed by the service directly. The hub is never the only thing that can end a call.

**Keepalive.** Bun's global websocket `idleTimeout` is derived from copilot constants (`server/index.ts`). The call client sends `ping` every `SIMULATION_CALL_PING_INTERVAL_MS`, well inside it. Audio also counts as traffic. No change to the global setting is needed.

### Turn assembly

The provider streams transcription fragments without firm boundaries. `TurnAssembler` (`server/services/simulations/turn-assembler.ts`) is a pure reducer, unit-tested against recorded fixture streams from 01:

- A **persona turn** opens on the first output audio or output transcription after a `turnComplete` or `interrupted`. It closes on `turnComplete` (`interrupted = false`) or `interrupted` (`interrupted = true`).
- A **candidate turn** opens on the first input transcription fragment after a persona turn opened or closed. It closes when the persona's next turn opens.
- `startedAt` / `endedAt` are server wall-clock milliseconds relative to `simulation_conversation.started_at`, and are also stored as absolute timestamps.
- `speaker`, `text`, `ordinal` (dense, from 1), `interrupted`, and for persona turns `heardText`: an estimate of what was played before the barge-in, taken from `playback_mark` when present. The eval (09) cites `text`; 08 shows `heardText` struck through where it differs.
- A turn is **written to Postgres when it closes**, one insert per turn. A crash loses at most the open turn. Hidden `[call note]` injections are events, never turns.

### Persistence

New tables in `schema.ts`:

**`simulation_conversation`**

| Column | Notes |
|---|---|
| `id`, `organization_id` | |
| `assessment_id` | nullable FK. Null for preview |
| `role_assessment_id` | FK |
| `exercise_id` | text. The minted id from the snapshot (or `preview`) |
| `purpose` | pgEnum `simulation_conversation_purpose`: `assessment` \| `preview` |
| `modality` | pgEnum `simulation_modality`: `voice` (10 adds `text`) |
| `status` | pgEnum `simulation_conversation_status`: `pending` \| `live` \| `ended` |
| `end_reason` | pgEnum `simulation_conversation_end_reason`, nullable |
| `started_at`, `ended_at`, `last_connected_at` | |
| `provider` | pgEnum `simulation_voice_provider`: `gemini_live` |
| `model_id`, `voice`, `prompt_version` | Provenance of what the candidate talked to |
| `scenario_snapshot` | jsonb. The exact exercise config used (preview: the draft; assessment: a copy of the pinned exercise), so a call is reproducible after edits |
| `cost_nano_usd` | bigint, accumulated |
| `created_by_user_id` | the candidate or the previewing recruiter |

Indexes and checks:
- unique `(assessment_id, exercise_id)` where `purpose = 'assessment'`;
- check `(purpose = 'assessment') = (assessment_id is not null)`;
- check `(status = 'ended') = (ended_at is not null)`.

**`simulation_conversation_turn`**: `id`, `conversation_id` (cascade), `ordinal`, `speaker` (pgEnum `simulation_speaker`: `candidate` \| `persona`), `text`, `heard_text` nullable, `started_ms`, `ended_ms`, `interrupted`, `created_at`. Unique `(conversation_id, ordinal)`.

**`simulation_conversation_event`**: `id`, `conversation_id` (cascade), `kind` (pgEnum `simulation_conversation_event_kind`: `connected`, `connection_dropped`, `connection_resumed`, `provider_reconnected`, `note_injected`, `tool_called`, `mood_changed`, `wrap_up_sent`, `ended`), `at_ms`, `payload` jsonb (zod-validated per kind), `created_at`. It is append-only.

Every pgEnum gets its TS twin in `src/lib/enums/simulations.ts`.

### Usage and cost

- Add a `simulation_call` value to the `llm_call_stage` pgEnum and `LlmCallStage` (`src/lib/enums/ai.ts`).
- The adapter reports `usageMetadata` deltas. The hub calls `recordLlmUsage` **per provider session** (at close or reconnect), not per message, with prompt and completion tokens and the provider's model id, and adds the priced cost to `simulation_conversation.cost_nano_usd`.
- Prices go in constants in `src/lib/constants/models.ts` next to `MODEL_SIMULATION_VOICE`: audio-in, audio-out, text-in and text-out per million.

### Client audio engine

`src/hooks/use-simulation-call.ts` owns everything audio. It is exercise-agnostic, and the call panel (07) and Test call (04) both use it.

- **Capture.**
  - `getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })`.
  - An `AudioWorklet` (`public/worklets/simulation-capture.js`) downsamples to 16 kHz PCM16 and posts 20 ms chunks, which go straight onto the socket.
  - While muted, the hook sends nothing.
- **Playback.**
  - `public/worklets/simulation-playback.js` is a jitter-buffered PCM16 24 kHz player with a `flush` message. `interrupted` → flush within one render quantum.
  - After a flush the worklet reports `playedMs` for the item, and the hook sends `playback_mark`.
- **Mixing for the recording.** Mic and playback both feed a `MediaStreamAudioDestinationNode`, whose stream goes to the segmented recorder (06). Only the browser knows what the candidate actually heard, so the recording is made here.
- **State** is exposed as a discriminated union `SimulationCallState`: `idle` · `connecting` · `live { startedAt, callCapEndsAt, personaSpeaking, candidateSpeaking }` · `reconnecting` · `ended { reason }` · `failed { code }`. `candidateSpeaking` comes from the existing `use-audio-level.ts`.
- **Reconnect.** On an unexpected socket close while `live`, the hook retries with backoff and `hello { resume: true }` until the grace window runs out, then shows `failed { code: connection_lost }` with a Rejoin button that re-runs `startSimulationCall` (resumes, never redials).
- Not optimistic: a call is a live resource, the documented exception in `components.md`.

### Errors

These live in `src/lib/errors/simulations.ts`:
- `SimulationCallEndedError`
- `SimulationCallNotLiveError`
- `SimulationCallTokenInvalidError`
- `SimulationProviderUnavailableError` (the Gemini key is missing or the provider is down)
- `SimulationPreviewCapReachedError` (05)

A provider outage *before* the persona has spoken leaves the conversation `pending`, and the candidate sees "We couldn't connect the call" with a retry. It never counts against them.

## Constants

These go in `src/lib/constants/simulations.ts` (shared) or `server/lib/constants/simulations.ts` (relay-only).

| Constant | Start value | Why |
|---|---|---|
| `SIMULATION_CALL_WS_PATH` | `/api/simulations/call` | |
| `SIMULATION_CALL_TOKEN_TTL_SECONDS` | 120 | Only needs to live until `hello` |
| `SIMULATION_CALL_PING_INTERVAL_MS` | 15_000 | Well inside Bun's idle timeout |
| `SIMULATION_CALL_CLIENT_RECONNECT_GRACE_MS` | 30_000 | A reload or Wi-Fi blip, without paying for an idle provider session for long |
| `SIMULATION_CALL_PROVIDER_RECONNECT_GRACE_MS` | 1_500 | Beyond this, show `reconnecting` |
| `SIMULATION_CALL_WRAP_UP_LEAD_SECONDS` | 60 | Enough for a natural goodbye |
| `SIMULATION_CALL_CAP_OVERRUN_MS` | 8_000 | Let the persona finish a sentence, never a monologue |
| `SIMULATION_CALL_RESEED_TURNS` | 30 | Recap on a non-resumable reconnect |
| `SIMULATION_CALL_MAX_CANDIDATE_SILENCE_SECONDS` | 45 | After this, inject "[call note] The agent has gone quiet; ask if they're still there." |
| `MODEL_SIMULATION_VOICE` (`models.ts`) | `gemini-3.8-live` | Per 01 |

## Schema changes

- New pgEnums: `simulation_conversation_purpose`, `simulation_modality`, `simulation_conversation_status`, `simulation_conversation_end_reason`, `simulation_voice_provider`, `simulation_speaker`, `simulation_conversation_event_kind`.
- New tables: `simulation_conversation`, `simulation_conversation_turn`, `simulation_conversation_event`.
- `llm_call_stage`: add `simulation_call`.

The user runs `bun run db:generate` and `bun run db:migrate`.

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts` | Enums + three tables + `simulation_call` stage |
| `src/lib/enums/simulations.ts` | TS twins; frame kinds; `SimulationCallPhase` |
| `src/lib/enums/ai.ts` | `LlmCallStage.SimulationCall` |
| `src/lib/schemas.ts` | Client/server frame unions; call token claims; event payload schemas |
| `src/lib/types/simulations.ts` | `SimulationCallState`, `SimulationCallAccess`, turn and conversation read types |
| `src/lib/constants/simulations.ts`, `server/lib/constants/simulations.ts` | Constants above |
| `src/lib/constants/models.ts` | `MODEL_SIMULATION_VOICE` + prices |
| `src/lib/errors/simulations.ts` | Errors above |
| `src/lib/helpers/simulations/simulation-call-access-token.ts` | Mint and verify (the copilot token pattern) |
| `src/server/services/simulations/start-simulation-call.ts` | Find or create conversation + mint |
| `src/server/services/simulations/end-simulation-call.ts` | The external end (publish + mark row), used by collect, cancel and deadline |
| `server/routes/simulation-call-ws.ts` | Upgrade + frame dispatch |
| `server/index.ts` | `app.route("/api/simulations", simulationCallWsRoutes)` |
| `server/lib/helpers/simulations/authenticate-simulation-call-upgrade.ts` | Verify the token from `hello` |
| `server/services/simulations/simulation-call-hub.ts` | Per-conversation orchestration |
| `server/services/simulations/gemini-live-provider.ts` | The adapter |
| `server/services/simulations/turn-assembler.ts` | A pure reducer |
| `server/lib/types/simulations.ts` | `VoiceSessionProvider` and its event types |
| `public/worklets/simulation-capture.js`, `simulation-playback.js` | Audio worklets (promoted from 01 if they held up) |
| `src/hooks/use-simulation-call.ts` | The client engine |
| `src/app/dashboard/actions.ts` | `startSimulationCall` |
| `tests/unit/simulations/*` | Turn assembler against fixture streams; frame schemas; token round-trip; clock maths (cap vs dueAt); end-reason precedence |
| 01's `voice-lab-*` files | Deleted |
