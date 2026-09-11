# 06 — Agent Sessions

## Goal

Put the Claude Agent SDK in the sandbox and make it the center of the workbench. The daemon drives the agent behind an `AgentProvider` seam. Each conversation is an agent session, rendered as a tab in the active worktree, streamed live over the `agent:<agentSessionId>` channel, and recorded as a durable transcript in Postgres, so reloads, reconnects, and sandbox pauses lose nothing the candidate saw. Every prompt and turn is emitted as a session event under `04`'s taxonomy.

After this PR the workbench is the full agent experience on one branch (`Main`). `07` adds more worktrees without changing anything here; `09` reads the events and transcripts this PR writes.

This PR also introduces the repo's first Zustand stores. The logic lives in pure reducers, and the stores are only wiring.

## Depends on

`04-telemetry-ingest.md` (the daemon's telemetry forwarder, `POST /telemetry`, `recordSessionEvents`, the event-kind enum and payload schemas, and the browser's `WorkbenchTelemetry` emitter, which `06` turns into a provider). `05-claude-credential.md` (the daemon's in-memory credential, `POST /agent-credentials/invalid`, the reconnect flow). Through them, `03` (daemon, WebSocket envelope, `attach`/replay, `control` channel, `/bootstrap`) and `02` (the workbench shell, `openWorkbench`, pane layout).

---

## Shape of the flow

```text
 browser (one socket, 03)                     daemon (Bun, in sandbox)                     Hono / Postgres
 ─────────────────────────                     ────────────────────────                     ───────────────
 "New session" ──► createAgentSession ─────────────────────────────────────────────────────► row: idle
 tab (optimistic, rekeyed on success)
 attach agent:<id> {lastSeq, claimDriver} ──►  unknown id → refresh GET /bootstrap ◄──────── agentSessions[]
                                               register (no process yet)
 prompt {text, composeMs, pastedCharCount} ──► accept → user_prompt entry (ordinal n)
                                               prompt_submitted event
 ◄── prompt_accepted {ordinal n} ────────────  cap check → queue or run
                                               ensure handle: query({ resume?, cwd, ... })
 ◄── assistant_delta / assistant_message ────  map SDK messages → AgentStreamEvent
 ◄── tool_use / tool_result ─────────────────  stamp ordinals, truncate, ring-buffer
 ◄── turn_result, turn_state ────────────────  turn events + transcript batch ──► POST /telemetry
                                                                                   recordSessionEvents
                                                                                   recordAgentTranscript
 reload / other tab ──► loadAgentTranscriptPage (server action) ◄────────────────── assessment_agent_message
```

There are two separate sequences. `seq` is per channel and belongs to the transport; it drives replay from the ring buffer. `ordinal` is per session and durable; the daemon assigns it and it keys every transcript row. Deltas carry `seq` and the ordinal of the message they will complete. They are never persisted.

---

## The provider seam

### `AgentProvider`

`sandbox-daemon/agent/agent-provider.ts`, the daemon-only counterpart of `02`'s `SandboxProvider`:

```ts
/** A coding-agent backend the daemon can drive; one implementation per AgentProviderKind. */
export type AgentProvider = {
  kind: AgentProviderKind;
  startSession: (input: StartAgentSessionInput) => AgentSessionHandle;
};

/** What a provider needs to start or resume one conversation. */
export type StartAgentSessionInput = {
  cwd: string;                          // the worktree path; never changes for a session
  providerSessionId: string | null;     // resume when present
  credentialToken: string;              // 05's in-memory token; never logged
};

/** One live conversation. `events()` is consumed exactly once, for the handle's lifetime. */
export type AgentSessionHandle = {
  send: (text: string) => void;
  events: () => AsyncGenerator<AgentStreamEvent>;
  interrupt: () => Promise<void>;
  dispose: () => Promise<void>;
  readProviderSessionId: () => string | null;
};
```

`startSession` is synchronous on purpose. A failure to spawn, authenticate, or resume does not throw; it arrives as an `agent_error` event from `events()`. The supervisor therefore has one failure path, whatever the cause.

What every provider must guarantee:

- Events for one turn arrive in display order.
- A text block's `assistant_delta`s come before its `assistant_message`, and blocks never interleave.
- Every `send()` ends in exactly one `turn_result`, including interrupted and failed turns.

`AgentStreamEvent` is `z.infer<typeof agentStreamEventSchema>` from `src/lib/schemas.ts`, so the daemon, the store reducer, and the tests all share one definition.

### `AgentStreamEvent`

The payloads are provider-neutral: no SDK type names, and no fields that only Claude has.

| Kind | Payload |
|---|---|
| `session_init` | `providerSessionId`, `model` (nullable) |
| `assistant_delta` | `text` |
| `assistant_message` | `text` (the complete block; it replaces the deltas) |
| `tool_use` | `toolUseId`, `toolName`, `toolKind: WorkbenchToolKind`, `detail: ToolUseDetail` |
| `tool_result` | `toolUseId`, `isError`, `output: TruncatedText` |
| `turn_result` | `outcome: AgentTurnOutcome`, `errorKind` (nullable), `inputTokens`, `outputTokens`, `reportedCostNanoUsd` (nullable, **this turn only**), `providerSessionId` |
| `agent_error` | `errorKind: AgentTurnErrorKind`, `message` |

`ToolUseDetail` is a discriminated union on `toolKind`, built by the provider so the browser never sees provider tool names:

- `file_edit`: `path`, `oldText`, `newText`
- `file_write`: `path`, `lineCount`
- `file_read`: `path`
- `bash`: `command`, `description` (nullable)
- `search`: `pattern`, `path` (nullable)
- `other`: `inputJson`

All strings in it are truncated. `TruncatedText` is `{ text, omittedChars }`.

### The Claude implementation

`sandbox-daemon/agent/claude-code-agent-provider.ts`. Option names are from the SDK's published `sdk.d.ts` at the time of writing. **Verify every option and message field against the version pinned in `sandbox-daemon/package.json`.**

```ts
/** The Claude Agent SDK behind the AgentProvider seam, in streaming-input mode. */
export const claudeCodeAgentProvider: AgentProvider = {
  kind: AgentProviderKind.ClaudeCode,
  startSession: ({ cwd, providerSessionId, credentialToken }) => {
    const prompts = createPromptQueue<SDKUserMessage>();
    const abortController = new AbortController();
    const run = query({
      prompt: prompts.iterable,
      options: {
        cwd,
        resume: providerSessionId ?? undefined,
        permissionMode: "bypassPermissions",
        allowDangerouslySkipPermissions: true, // the TS SDK requires it beside bypass; verify
        includePartialMessages: true,          // stream_event deltas
        systemPrompt: { type: "preset", preset: "claude_code" }, // behave like the CLI; verify default
        settingSources: ["project"],           // honor the repo's own CLAUDE.md, as the CLI would
        env: buildAgentEnv({ credentialToken }),
        abortController,
      },
    });
    // send → prompts.push({ type: "user", message: { role: "user", content: text }, parent_tool_use_id: null })
    // events → for await (const message of run) yield* mapClaudeMessage(...); catch → agent_error
    // interrupt → run.interrupt(); dispose → prompts.close(), then abortController.abort() after a grace period
  },
};
```

What each option is for:

- **Streaming input.** One `query()` call spans many turns. The `AsyncIterable<SDKUserMessage>` stays open, and each `send()` pushes one message onto it. The SDK emits one `result` per turn in this mode, which gives the daemon its turn boundary.
- **`cwd` is the worktree path.** Claude Code keys its session files by project directory, so `resume` only works from the same `cwd`. Worktree paths never change (`07` makes slugs immutable), which is why resuming is safe.
- **`resume`.** The supervisor passes the last `providerSessionId` it holds or that `/bootstrap` returned. `session_init` refreshes it, and the value travels to Postgres on every `turn_result`.
- **`env` is built, not inherited.** The SDK's `env` option replaces the subprocess environment. `build-agent-env.ts` passes an explicit allow-list: `PATH`, `HOME`, `USER`, `SHELL`, `LANG`, `TERM`, and `CLAUDE_CODE_OAUTH_TOKEN`. The `WORKBENCH_*` daemon secrets never reach the agent's Bash tool. This is not a security boundary, since the candidate owns the sandbox, but no process should hold secrets it has no use for. `03`'s PTY environment should use the same allow-list.
- **Non-root.** `bypassPermissions` cannot be used as root on Unix (per the SDK docs). The daemon, and therefore the SDK subprocess, must run as E2B's default unprivileged `user`. `02`/`03`'s template must guarantee that.
- **`interrupt()`** is a method on the `Query` object. The supervisor never infers an interrupt from the result subtype. It sets `interruptRequested` itself and labels the next `turn_result` accordingly. If no result arrives within `WORKBENCH_AGENT_INTERRUPT_TIMEOUT_MS`, it disposes the handle, synthesizes the `turn_result`, and resumes on the next prompt.
- **Model** is left unset, so the subscription's default applies. A model picker is an open question.

This file is the one place a vendor LLM SDK is imported. See [The OpenRouter exception](#the-openrouter-exception).

### Mapping SDK messages to `AgentStreamEvent`

`sandbox-daemon/agent/map-claude-message.ts` is a pure reducer-style function, `(state, message) → { state, events }`. Its state holds the per-process running cost, the open text block, and an `interruptRequested` flag. It is tested against fixtures recorded once from the pinned SDK, which is how "verify the field names" becomes a test rather than a hope.

| SDK message (`message.type`, subtype) | Condition | Emits |
|---|---|---|
| `system`, `init` | each process start | `session_init { providerSessionId: session_id, model }` |
| `stream_event`, `content_block_delta` with `delta.type === "text_delta"` | `parent_tool_use_id === null` | `assistant_delta { text: delta.text }` |
| `stream_event`, any other (`message_start`, `content_block_start`/`stop`, `input_json_delta`, `message_delta`, `message_stop`) | — | nothing (tool input is shown once complete) |
| `assistant`, `text` block in `message.message.content` | main session | `assistant_message { text }` |
| `assistant`, `tool_use` block | main session | `tool_use { toolUseId: block.id, toolName: block.name, toolKind, detail }` via `classify-claude-tool.ts` |
| `assistant`, `thinking` block | — | nothing: the model's scratchpad is not the candidate's work, and it is not shown in the CLI either |
| `user` with `tool_result` blocks | main session | `tool_result { toolUseId: tool_use_id, isError: is_error, output }` per block |
| `user` without `tool_result` (the echo of our own prompt) | — | nothing (the supervisor already recorded the prompt) |
| any message with `parent_tool_use_id !== null` | subagent traffic | nothing. The parent's `Task`/`Agent` tool card represents it, and its `tool_result` carries the subagent's answer. |
| `result` | every turn | `turn_result`: `outcome` from `interruptRequested`/`subtype` (below); `inputTokens` = `usage.input_tokens + cache_creation_input_tokens + cache_read_input_tokens`; `outputTokens` = `usage.output_tokens`; `reportedCostNanoUsd` = `Math.round((total_cost_usd − the previous result's total_cost_usd in this process) × 1e9)`, clamped at 0; `providerSessionId` = `session_id` |
| `system`, `compact_boundary`; rate-limit, hook, informational, `prompt_suggestion` (which can trail `result`) | — | nothing in v1 |
| the iterator throws, or the process exits | — | `agent_error`, then a synthesized `turn_result { outcome: failed }` if a turn was open |

Semantics the mapper relies on. All of these come from the Agent SDK docs and all need verifying:

- **Cost.** In streaming-input mode, `usage` on a result covers that turn only (main loop), while `total_cost_usd` is the running total for the whole `query()` call. That is why per-turn cost is a difference. It resets when a new process starts (a resume after dispose). The difference is clamped at zero, because a crash result may carry zeroed totals.
- **Output tokens.** Per-step `output_tokens` on assistant messages is a placeholder, so output tokens come from the result only.
- **Outcome.** `success` → `completed`. `interruptRequested` → `interrupted`, whatever the subtype (the docs list `error_during_execution` for a cancelled request). Any other subtype (`error_max_turns`, `error_max_budget_usd`, `error_during_execution`, `error_max_structured_output_retries`, and anything newer) → `failed`, with `errorKind` from the table below.
- **Delta ordering.** With partial messages on, an assistant block's `AssistantMessage` arrives before that block's `content_block_stop`. The next block's deltas therefore never precede the previous block's final text.
- **Reported cost.** `total_cost_usd` is a client-side estimate from a bundled price table, and it is reported even on a subscription. It is recorded as "reported", never presented as spend.

`AgentTurnErrorKind` (TS-only, `src/lib/enums/workbench.ts`, declared by `04` and consumed here — `06` adds no values):

| Value | How the Claude provider detects it |
|---|---|
| `credential_invalid` | assistant-message `error` of `authentication_failed`, or result/throw text of the "invalid API key / please run /login" family. Detection is version-sensitive: pin it with a fixture recorded against a revoked token. |
| `rate_limited` | subscription usage limit reached (assistant `error` of `rate_limit`, or the SDK's rate-limit event); verify |
| `turn_limit` | `error_max_turns`, `error_max_budget_usd` (unused today: neither option is set) |
| `provider_crashed` | the iterator throws or the subprocess exits |
| `execution_error` | `error_during_execution` without an interrupt |
| `unknown` | everything else |

### A second provider

A Codex-style CLI (for example, the Codex SDK's thread and `runStreamed` API: `thread.started`, `item.*`, and `turn.completed` events; verify against its pinned version when the time comes) maps into the same union:

- `thread.started` → `session_init`
- agent-message items → `assistant_message`, plus `assistant_delta` only if it streams text
- command-execution items → `tool_use { toolKind: bash }` + `tool_result`
- file-change items → `tool_use { toolKind: file_edit | file_write }`
- `turn.completed` → `turn_result` with usage and `reportedCostNanoUsd: null`
- failures → `agent_error`

What varies, and where it lives:

| Varies | Absorbed by |
|---|---|
| Credential format and connect flow | `05`'s table (`provider` column) and a new connect command; `build-agent-env.ts` per provider |
| Resume handle | `providerSessionId` is an opaque string |
| Token-level streaming | optional: the reducer renders an `assistant_message` that had no deltas |
| Cost reporting | `reportedCostNanoUsd` is nullable end to end |
| Tool taxonomy | the provider's own `classify-*-tool.ts` maps into `WorkbenchToolKind` + `ToolUseDetail` |
| Permission model | the provider's own "never ask" flag; the union has no permission-request event |
| Interrupt | `interrupt()`, implemented as abort + respawn if the CLI has no soft interrupt |

A second provider adds an `AgentProviderKind` value (in both copies of the enum), one provider file, and one classifier. Nothing in the browser changes. The README's open question stands: the first real second provider will show whether the union was drawn correctly.

---

## The session supervisor

`sandbox-daemon/agent/agent-session-supervisor.ts` owns every agent session in the sandbox. It holds a `Map<agentSessionId, SupervisedSession>` of immutable records, replaced on every transition, never mutated in place:

```ts
type SupervisedSession = {
  agentSessionId: string;
  worktreeId: string;
  providerSessionId: string | null;
  nextOrdinal: number;
  handle: AgentSessionHandle | null;   // null = registered, no process
  turn: SupervisedTurn | null;         // non-null = queued or running
  driverSocketId: string | null;
  idleSince: number | null;
};

type SupervisedTurn = {
  promptOrdinal: number;
  acceptedAt: number;                  // queue wait is excluded from durationMs
  startedAt: number | null;            // null while queued
  firstOutputAt: number | null;        // first assistant_delta or tool_use
  openTextOrdinal: number | null;      // reserved on the first delta of a block
  openText: string;                    // accumulated deltas, persisted if the turn dies mid-block
  toolStartedAtById: Record<string, number>;
  toolUseCount: number;
  interruptRequested: boolean;
};
```

### One handle per session, spawned lazily, disposed when idle

- **Register on attach.** An `attach` to `agent:<id>` that the supervisor does not know makes it re-fetch `GET /bootstrap`. `06` extends the response with `agentSessions: AgentSessionBootstrap[]`: `{ id, worktreeId, providerSessionId, nextOrdinal }` for every non-closed session. The session is registered from that response, or the attach is rejected with `AGENT_SESSION_NOT_FOUND`. This keeps `03`'s rule: Postgres holds the records; the daemon only materializes them. The browser never supplies a `providerSessionId`, a `cwd`, or an ordinal base.
- **Spawn on the first prompt.** `provider.startSession({ cwd, providerSessionId, credentialToken })` runs, and a dedicated consume loop starts on `handle.events()`. A registered but never-prompted session costs nothing.
- **Dispose when idle.** After `WORKBENCH_AGENT_IDLE_DISPOSE_MS` (5 min) without a turn, the handle is disposed and the session drops back to registered. Each handle is a Claude Code subprocess with its own memory. Ten open tabs must not mean ten resident processes, and a resume costs about a second (verify the real footprint on the template). Pause and resume need no special handling: E2B snapshots memory, so live handles survive a pause as-is.

### Turn cap and queue

```text
prompt ──► session turn open? ── yes ──► reject AGENT_SESSION_BUSY  (the UI shows Stop, not Send)
             │ no
             ▼
   credential present? ── no ──► reject AGENT_CREDENTIAL_MISSING (05's connect prompt)
             │ yes
             ▼
   accept: user_prompt entry (ordinal n), prompt_submitted, broadcast prompt_accepted
             │
   running turns < WORKBENCH_MAX_RUNNING_TURNS (3)? ── no ──► FIFO queue, turn_state { queuePosition }
             │ yes                                                  │ a turn ends anywhere
             ▼ ◄────────────────────────────────────────────────────┘
   ensure handle → handle.send(text) → turn.startedAt, status running
```

- A session has at most one open turn, queued or running. Sending into a running session would work with the SDK, which queues the message into the loop. But it blurs turn boundaries, and with them every metric in `09`.
- The cap is sandbox-wide and counts only running turns. Queued turns are shown ("Waiting — 2 turns ahead") rather than rejected, so a candidate running three sessions in parallel is never told "no".
- `interrupt` on a queued turn removes it from the queue. The turn ends as `interrupted` with zero duration, which keeps the invariant: every accepted prompt ends in exactly one `turn_result`.
- The supervisor reports the running count to `03`'s `POST /heartbeat` as `runningTurns`. A turn in flight therefore keeps `lastActiveAt` fresh, and `02`'s cron never pauses a sandbox mid-turn.

### Crash isolation

Every session's consume loop is its own `async` function wrapped in `try/catch`. Nothing from the SDK can reject into the daemon's event loop.

A provider throw, a subprocess exit, or an OOM kill of the child becomes the same sequence:

1. `agent_error { provider_crashed }`.
2. The open text block is persisted as partial.
3. A synthesized `turn_result { failed }`.
4. The handle is disposed and the session goes back to registered.

The next prompt respawns with `resume`. Other sessions, terminals, and the socket are untouched.

The daemon itself dying (OOM in the whole sandbox) is out of scope here. The browser sees `03`'s disconnect, the in-flight turn's transcript ends at its last flushed entry, and the next attach re-registers from `/bootstrap`. Memory sizing for three concurrent Claude Code processes belongs in `02`'s template configuration.

### Authentication failure

An `agent_error { credential_invalid }` from any session triggers this, once per token:

1. `05`'s `POST /agent-credentials/invalid`.
2. `05`'s in-memory token is dropped.
3. Every handle is disposed, since they all hold the dead token in their environment.
4. Every queued turn ends `failed { credential_invalid }`.
5. A `control` frame tells the browser to show `05`'s reconnect flow.

Until reconnect, prompts are rejected with `AGENT_CREDENTIAL_MISSING`. The composer shows the reason and a "Reconnect Claude" button, never a generic error. After reconnect, the next prompt respawns with the new token, and `resume` keeps the conversation.

---

## The `agent:<agentSessionId>` channel

`03` owns the envelope (`{ v: 1, channel, seq, kind, payload }` / `{ v: 1, channel, requestId, kind, payload }`), `attach { channel, lastSeq }`, the ring buffer, and responses that echo `requestId`. `06` defines the agent channel's kinds, in `workbenchClientFrameSchema` and `workbenchServerFrameSchema`.

### Client → daemon

| Kind | Payload | Rules |
|---|---|---|
| `prompt` | `{ text, composeMs, pastedCharCount }` | driver only. `text` is 1..`WORKBENCH_PROMPT_MAX_CHARS`. `composeMs ≥ 0`, `pastedCharCount ≤ text.length` (clamped, not trusted). The response carries `{ ordinal }`. |
| `interrupt` | `{}` | driver only; a running turn is interrupted, a queued one is cancelled |
| `close` | `{}` | driver only; interrupt if needed, dispose, `agent_session_closed` |
| `attach` (03's) | `{ channel, lastSeq, claimDriver }` | `06` adds `claimDriver` |

Rejections are `03`'s error response echoing `requestId`, with codes from `src/lib/errors/workbench.ts`: `AGENT_SESSION_BUSY`, `AGENT_SESSION_NOT_FOUND`, `AGENT_CREDENTIAL_MISSING`, `WORKBENCH_NOT_DRIVER`, `WORKTREE_NOT_MATERIALIZED`.

### Daemon → client

The seven `AgentStreamEvent` kinds, which the supervisor stamps with `ordinal` wherever they correspond to a transcript row:

- `assistant_delta` carries the ordinal its `assistant_message` will have.
- `session_init` and `agent_error` carry no ordinal.

Plus three supervisor frames (`AgentServerFrameKind`):

| Kind | Payload | When |
|---|---|---|
| `prompt_accepted` | `{ ordinal, text, requestId }` | every accepted prompt, to every attached socket, so observer tabs see prompts too |
| `turn_state` | `{ status: AgentSessionStatus, queuePosition: number \| null, turnStartedAt: number \| null }` | every status change and queue move |
| `driver_changed` | `{ isDriver }` | to the socket losing or gaining the driver role |

`tool_result` frames carry `durationMs`, and `turn_result` frames carry `durationMs`, `msToFirstToken`, and `toolUseCount`. The supervisor measures all three on the daemon clock, independent of the provider. `msToFirstToken` is measured from hand-off to the first `assistant_delta` or `tool_use`. It does not use the SDK's `ttft_ms`, which is Claude-only and may not exist in the pinned version.

### Multiple browser tabs: last attach drives

The README's assumption is one browser at a time, with duplicate streams fenced. The fence is per session: **the socket that most recently attached with `claimDriver: true` is the session's driver**. Everyone attached observes. Only the driver may `prompt`, `interrupt`, or `close`.

- A page's initial attaches claim driver. So does a reconnect attach from a socket that was driver when it dropped. A reconnect from a socket that had been demoted does not. A laptop waking up does not silently steal a session back.
- The demoted tab's composer turns into "This session is open in another tab" with a **Take over** button, which re-attaches with `claimDriver: true`.
- Terminal and `fs` fencing belong to `03` and `08`. The same rule is recommended for both, so one takeover moves the whole page.

### Reconnect

The socket hook re-attaches every known agent channel with its `lastSeq`. If `03` reports a replay gap (the ring buffer has moved past `lastSeq`, or the daemon restarted), the store reloads the newest transcript page through `loadAgentTranscriptPage` and merges it by ordinal (below). Live frames that arrive during that load are kept: they have ordinals too.

---

## Persistence

### Lifecycle: the row comes first

```text
createAgentSession ─► row (idle, title "New session") ─► attach ─► first prompt ─► … turns …
closeAgentSession  ─► row (closed, closedAt) ─► close frame ─► dispose, agent_session_closed
07 deleteWorktree  ─► its sessions closed in the same transaction (07)
```

- `createAgentSession({ assessmentId, worktreeId })` checks ownership through `findAssessmentForCandidate` (`src/server/services/assessments/helpers.ts`), plus `in_progress`, `environment === workbench`, and an active worktree of that assessment. It inserts the row with `provider = claude_code` and returns the `AgentSessionView`. The server owns the record before the daemon hears of it, so `/bootstrap` can always answer the daemon's lookup.
- `closeAgentSession({ agentSessionId })` sets `closed` and `closedAt`. Closed is terminal in `06`: the transcript stays, but the tab does not come back (see Open questions).

### Transcript entries

`AgentTranscriptEntry` (`agentTranscriptEntrySchema`) is the normalized payload of one `assessment_agent_message` row:

| `kind` (`AgentTranscriptEntryKind`) | `role` | Fields |
|---|---|---|
| `user_prompt` | `user` | `text` |
| `assistant_text` | `assistant` | `text`, `isPartial` (the turn died mid-block) |
| `tool_use` | `assistant` | `toolUseId`, `toolName`, `toolKind`, `detail` |
| `tool_result` | `tool` | `toolUseId`, `isError`, `output: TruncatedText`, `durationMs` |
| `turn_result` | `system` | `outcome`, `errorKind`, `durationMs`, `msToFirstToken`, `inputTokens`, `outputTokens`, `reportedCostNanoUsd`, `toolUseCount`, `providerSessionId` |
| `system_note` | `system` | `note: AgentSystemNoteKind` (`sandbox_recreated`) |

`AgentTranscriptEntryInput` is `{ agentSessionId, ordinal, role, occurredAt, entry }`. The daemon appends one to `04`'s outgoing batch for every persisted event. It rides the same `POST /telemetry` body as `events`, in the new `transcript` array.

`04`'s forwarder owns the batching policy. `06` adds one rule: a `turn_result` flushes the batch immediately, so a reload straight after a turn shows the whole turn.

**Deltas are never persisted.** The complete block arrives as `assistant_message` and is stored once.

**Truncation happens once, in the daemon, before the frame is sent.** Tool outputs and every string in `ToolUseDetail` are cut to `WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS` (16,000) by `truncate-tool-output.ts`. The limit keeps head and tail with an omitted-count marker. The live view and the reloaded view are therefore identical: nothing the candidate saw differs from what a recruiter later reads. 16k is roughly a 400-line file. Repository content is in git anyway, and a `Read` of a large file is noise in a transcript.

### `recordAgentTranscript`

`src/server/services/workbench/record-agent-transcript.ts`, called from the Hono telemetry route after `recordSessionEvents`. It is idempotent end to end, so the daemon may retry any batch. All of it runs in one `database.transaction`:

1. **Scope.** Keep only entries whose `agentSessionId` belongs to the authenticated sandbox's assessment (one `inArray` query). Foreign or unknown ids are dropped and counted in the response, never thrown: one bad id must not wedge a retry loop forever.
2. **Insert.** `insert … onConflictDoNothing({ target: [agentSessionId, ordinal] }).returning()`. Only rows actually inserted come back.
3. **Rollups, from the inserted rows only.** A replayed batch inserts nothing and therefore increments nothing. Per session:
   - `turnCount += count(turn_result)`
   - `inputTokens`, `outputTokens`, and `reportedCostNanoUsd` `+= sums`
   - `lastMessageAt = greatest(lastMessageAt, max(occurredAt))`
   - `providerSessionId` = the highest-ordinal `turn_result`'s value, when it is newer than any stored
4. **Status.** Status is derived from the highest-ordinal status-bearing row in the table, not in the batch, so out-of-order batches settle correctly:
   - `user_prompt` last → `running`
   - `turn_result` last → `idle` (`completed`), `interrupted`, or `errored` (`failed`)
   - `system_note sandbox_recreated` → `interrupted`
   - A `closed` session is never reopened by a late batch.
5. **Title.** When the inserted rows contain the session's first-ever `user_prompt`, `title = deriveSessionTitle(text)`. The same pure helper runs optimistically in the browser.

### `loadAgentTranscript`

`src/server/services/workbench/load-agent-transcript.ts`: `loadAgentTranscript({ userId, agentSessionId, beforeOrdinal, database })` returns `AgentTranscriptPage { entries, nextBeforeOrdinal }`. It checks ownership through the session's assessment (`findAssessmentForCandidate`) and pages backwards, newest first, `WORKBENCH_TRANSCRIPT_PAGE_SIZE` (100) rows at a time. The browser calls it through the `loadAgentTranscriptPage` server action (`src/app/dashboard/actions.ts`, `createAuthenticatedAction`), in three cases:

- the first time a session's tab is shown
- "Load earlier messages"
- after a replay gap

The page server component loads the session list (all non-closed sessions of the assessment, from `list-agent-sessions.ts`) and the newest page of **the active session tab of the active worktree only**. A background session's history loads when its tab is first shown, and its live frames accumulate in the store meanwhile. Twenty sessions' worth of transcripts in the initial RSC payload would be megabytes nobody asked for.

### Resume across pause versus across recreation

| Event | Provider state | What happens |
|---|---|---|
| Sandbox paused, then resumed | memory and disk snapshotted | Nothing: live handles continue, and registered sessions resume from `providerSessionId` on their next prompt |
| Handle disposed when idle, or the daemon restarted | session files on disk | Next prompt: `startSession({ resume: providerSessionId })` |
| Sandbox gone, recreated (`02`) | lost with the disk | `openWorkbench` calls `interruptOrphanedAgentSessions({ assessmentId })`: every non-closed session is set to `interrupted` with `providerSessionId = null`, and a `system_note { sandbox_recreated }` row is appended at `max(ordinal) + 1`. The next prompt starts a fresh provider session **in the same tab**. |

The system note renders as "The sandbox was recreated. Claude no longer remembers this conversation; the transcript above is kept." A fresh session in the same tab keeps the candidate's mental model (the tab is the task) and keeps `09`'s per-session metrics continuous. The ordering is race-free: `openWorkbench` writes the note before it returns the new `daemonUrl`, so the new daemon's `/bootstrap` already counts that row in `nextOrdinal`.

Syncing Claude Code's session JSONL to Supabase Storage, so that recreation could resume, is deferred. The SDK now offers a `sessionStore` adapter for exactly this (verify availability in the pinned version). Recreation is the exception path (README assumptions), and the transcript already preserves everything a human needs.

---

## Telemetry wiring

`04` declares every kind and payload. `06` only emits them, through `04`'s daemon forwarder, with `agentSessionId` set on the event row (plus `worktreeId`).

| Kind | Source | Emitted when | Notes |
|---|---|---|---|
| `agent_session_started` | daemon | the first `session_init` of a session registered with `providerSessionId: null` | "Started" means a prompt reached a provider, not that a tab was opened |
| `agent_session_closed` | daemon | `close` frame, or `07`'s worktree removal | |
| `prompt_submitted` | daemon | the prompt is accepted (queued or started) | `text`, `charCount`, and `wordCount` are computed in the daemon from `text`. `composeMs` and `pastedCharCount` come from the frame, clamped. The candidate's act is the submission, so queue wait does not delay the event. |
| `agent_turn_completed` | daemon | `turn_result { completed }` | `durationMs` from hand-off, not acceptance; `msToFirstToken`; tokens; per-turn `reportedCostNanoUsd`; `toolUseCount` |
| `agent_turn_interrupted` | daemon | `turn_result { interrupted }` | including a queued turn cancelled at zero duration |
| `agent_turn_failed` | daemon | `turn_result { failed }` | `errorKind: AgentTurnErrorKind` |
| `agent_tool_used` | daemon | each `tool_result` | `toolName`, `toolKind`, `path` from `detail` where it has one, `durationMs`, `isError`. A tool cut off by an interrupt has no result and emits nothing. |
| `tab_switched` | browser | the candidate activates a tab (click or keyboard) | from the tab strip's `onValueChange` handler via `useTelemetry()`. Not from an effect, and not for programmatic activation (a new session, a closed neighbor) |

**`useTelemetry()` ships here.** `04b` shipped `WorkbenchTelemetry` as an emitter that renders `null`, because none of its events came from a pane. `tab_switched` is the first that does, so `06` renames it `WorkbenchTelemetryProvider`, wraps the shell in it, and exposes the queue's `track` through context. `src/hooks/use-telemetry.ts` reads that context and throws outside the provider, as `04` §"`useTelemetry` and `useDwellTelemetry`" describes.

Compose metrics are counts and durations only. The composer never logs keystrokes. The prompt text is the one piece of content captured, and it is disclosed under V2.

---

## Frontend state

### Why Zustand here

The decision log settles it, and the specifics are these. An agent session's stream must keep appending while its tab is unmounted, and also while its whole worktree is off screen (`07`). `useReducer` state dies with its component, and hoisting it to the page root would re-render the whole workbench on every delta (tens per second).

A store outside React lets `use-workbench-socket.ts` dispatch frames from the socket's message handler without a render. Selectors then re-render only the mounted pieces that changed: one message list, one tab's spinner, one rail item's spinner.

The `reduce-search-terminal.ts` discipline is kept verbatim. Every transition is a pure reducer in `src/lib/helpers/workbench/`, with deterministic ids and unit tests. Each store is `create()` plus a `dispatch` that calls the reducer.

### `workbench-store` (the full shape; slices marked by owner)

```ts
/** Everything the three panes share about one open workbench. */
export type WorkbenchStoreState = {
  connection: WorkbenchConnectionView;                     // 03
  worktrees: WorktreeView[];                               // 03 (Main), 07 (the rest)
  activeWorktreeId: string;                                // 03, 07
  tabsByWorktreeId: Record<string, WorkbenchTab[]>;        // 06 (agent tabs), 08 (file tabs)
  activeTabIdByWorktreeId: Record<string, string | null>;  // 06
  editorBuffers: Record<string, EditorBufferView>;         // 08, keyed by `${worktreeId}:${path}`
  terminal: WorkbenchTerminalView;                         // 03
  diff: WorkbenchDiffView;                                 // 08
  nextPendingTabIndex: number;                             // 06, temp-id counter
};

/** A tab in a worktree's strip; the id is derived from what it shows. */
export type WorkbenchTab =
  | { kind: WorkbenchTabKind.AgentSession; id: string; agentSessionId: string }
  | { kind: WorkbenchTabKind.File; id: string; path: string };             // 08
```

`src/stores/workbench-store.ts` holds this state plus `dispatch(action: WorkbenchDispatch)`. Each owning PR adds its slice. If `03` has not created the file when `06` lands, `06` creates it with the slices that exist.

### `agent-sessions-store`

```ts
/** Every agent session on the page, keyed by id, including background ones. */
export type AgentSessionsStoreState = {
  sessions: Record<string, AgentSessionView>;
  nextPendingSessionIndex: number;
};

/** One session as the chat renders it. */
export type AgentSessionView = {
  id: string;                          // real id, or "pending:<n>" before the action returns
  worktreeId: string;
  title: string;
  status: AgentSessionStatus;
  queuePosition: number | null;
  isDriver: boolean;
  messages: AgentMessage[];            // sorted by ordinal; pending prompts last
  oldestLoadedOrdinal: number | null;
  historyStatus: AgentHistoryStatus;   // unloaded | loading | loaded | exhausted
  lastSeq: number;
  turnStartedAt: number | null;
  lastError: AgentSessionError | null;
  draft: AgentComposerDraft;           // { text, startedAt, pastedCharCount }; survives tab switches
};
```

It stays flat per the components rule: one keyed map, one level of session fields. The one list, `messages`, is replaced immutably by the reducer.

### Reducers and deterministic ids

| Helper | Pure function | Tested for |
|---|---|---|
| `reduce-agent-session.ts` | `(session, AgentSessionDispatch) → session` | delta accumulation into the reserved ordinal; `assistant_message` replacing deltas; `tool_result` completing its `tool_use` card; history merge by ordinal without duplicates; replayed frames idempotent; pending prompt rekeyed by `requestId`; rejection restoring the draft; `turn_state` and `driver_changed` |
| `reduce-workbench-tabs.ts` | `(tabsState, WorkbenchTabsDispatch) → tabsState` | open (focus if present), activate, close (activate the right neighbor, else the left), `rekeyed` (temp → real, same position, active preserved), hydrate from the server, worktree removed |
| `to-agent-message-id.ts` | `({ agentSessionId, ordinal }) → string` | stable and collision-free |
| `derive-session-title.ts` | `(promptText) → string` | first non-empty line, markdown and fences stripped, whitespace collapsed, cut on a word boundary at `WORKBENCH_SESSION_TITLE_MAX_CHARS` (40) with an ellipsis; empty → `WORKBENCH_DEFAULT_SESSION_TITLE` |
| `truncate-tool-output.ts` | `(text) → TruncatedText` | head/tail split, `omittedChars`, pass-through under the limit |
| `describe-agent-activity.ts` | `(session) → AgentActivity \| null` | the status-line copy (below) |

The id rules, following the precedent's comment ("a reducer that calls randomUUID produces different output for the same input and cannot be replayed or reasoned about"):

- **Message id** = `${agentSessionId}:${ordinal}`. A tool card is keyed by its `tool_use`'s ordinal, and its `tool_result` finds it through `toolUseId`. A re-sent frame therefore replaces its message instead of duplicating it.
- **Pending prompt id** = `${agentSessionId}:pending:${requestId}`. The `requestId` is generated by the socket hook (outside the reducer) and passed in as data. `prompt_accepted` carries the same `requestId`, so the pending prompt is rekeyed to its ordinal.
- **Tab id** = `agent_session:${agentSessionId}` or `file:${path}`. Opening something already open focuses it.
- **Temp session id** = `pending:${nextPendingSessionIndex}`, a counter in the store, not a random value.

Types sit in `src/lib/types/workbench.ts` and dispatch-kind enums in `src/lib/enums/workbench.ts`, so the helpers export only their functions, per the code-style rule.

### `AgentMessage`: the render union

```ts
/** One renderable row of a chat, derived from transcript entries and live frames. */
export type AgentMessage =
  | { kind: AgentMessageKind.UserPrompt; id: string; ordinal: number | null; text: string; isPending: boolean }
  | { kind: AgentMessageKind.AgentText; id: string; ordinal: number; markdown: string; isStreaming: boolean }
  | {
      kind: AgentMessageKind.ToolUse;
      id: string;
      ordinal: number;
      toolUseId: string;
      toolKind: WorkbenchToolKind;
      title: string;                  // "Edit src/app.ts", "Run bun test", from detail
      detail: ToolUseDetail;
      status: ToolUseStatus;          // running | succeeded | failed | interrupted
      output: TruncatedText | null;
      durationMs: number | null;
    }
  | { kind: AgentMessageKind.SystemNote; id: string; ordinal: number | null; note: AgentSystemNoteView };
```

`turn_result` rows do not render as messages. They set status and, for interrupted and failed turns, add a `SystemNote` ("Interrupted", "Claude's usage limit was reached"). When a turn ends, any `ToolUse` still `running` becomes `interrupted`. `AgentSystemNoteView` is a union on `AgentSystemNoteKind`: `turn_interrupted`, `turn_failed { errorKind }`, and `sandbox_recreated`.

---

## Schema changes

```ts
export const agentSessionStatusEnum = pgEnum("agent_session_status", [
  "idle", "running", "interrupted", "errored", "closed",
]);

export const agentMessageRoleEnum = pgEnum("agent_message_role", [
  "user", "assistant", "tool", "system",
]);

// One Claude Agent SDK conversation, bound to one worktree and shown as one tab.
// assessmentId is denormalized so the loaders and 09's rollups never join through
// the worktree.
export const assessmentAgentSession = pgTable(
  "assessment_agent_session",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    worktreeId: text("worktree_id")
      .notNull()
      .references(() => assessmentWorktree.id, { onDelete: "cascade" }),
    provider: agentProviderEnum("provider").notNull(),
    providerSessionId: text("provider_session_id"),
    title: text("title").notNull(),
    status: agentSessionStatusEnum("status").notNull().default("idle"),
    turnCount: integer("turn_count").notNull().default(0),
    inputTokens: bigint("input_tokens", { mode: "number" }).notNull().default(0),
    outputTokens: bigint("output_tokens", { mode: "number" }).notNull().default(0),
    // An SDK-side estimate in nano-dollars, reported even on a subscription; never billed.
    reportedCostNanoUsd: bigint("reported_cost_nano_usd", { mode: "number" })
      .notNull()
      .default(0),
    lastMessageAt: timestamp("last_message_at"),
    closedAt: timestamp("closed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [
    index("assessment_agent_session_assessment_status_idx").on(table.assessmentId, table.status),
    index("assessment_agent_session_worktree_idx").on(table.worktreeId),
  ],
);

export const assessmentAgentMessage = pgTable(
  "assessment_agent_message",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    agentSessionId: text("agent_session_id")
      .notNull()
      .references(() => assessmentAgentSession.id, { onDelete: "cascade" }),
    ordinal: integer("ordinal").notNull(),
    role: agentMessageRoleEnum("role").notNull(),
    payload: jsonb("payload").$type<AgentTranscriptEntry>().notNull(),
    occurredAt: timestamp("occurred_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("assessment_agent_message_session_ordinal_idx").on(
      table.agentSessionId,
      table.ordinal,
    ),
  ],
);
```

- Cost is stored as `bigint` nano-dollars (`reportedCostNanoUsd`), matching the repo's only cost precedent (`costNanoUsd: bigint(…)` on the LLM-call table) so it sums exactly with no float or string round-trip. `bigint` is already imported in `schema.ts`. This resolves the series-wide cost-type decision that `09` also depends on.
- The unique index doubles as the pagination index for `(agentSessionId, ordinal desc)`.
- `jsonb(…).$type<…>()` with a type from `@/lib/schemas` follows the `parsedPayload: jsonb("parsed_payload").$type<ParsedResume>()` precedent.
- `assessment_session_event.agentSessionId` gains `.references(() => assessmentAgentSession.id, { onDelete: "set null" })`, or the column is added with it if `04` omitted it. Whichever `04` chose, `06` completes it.
- Enums, both copies, with identical values: `agent_session_status` ↔ `AgentSessionStatus`, `agent_message_role` ↔ `AgentMessageRole`. `agent_provider` already exists from `05`.
- Row types `AssessmentAgentSession` and `AssessmentAgentMessage` go in `src/server/db/types.ts`.

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`.

---

## UI

All in `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/components/`, inside `02`'s center pane:

```text
components/
├── workbench-tab-strip.tsx   shadcn Tabs over the active worktree's tabs; "+" creates a session
├── agent-chat.tsx            one session: message list + status line + composer; takeover banner
├── agent-message-list.tsx    ScrollArea, <ol role="list">, stick-to-bottom, "Load earlier messages"
├── agent-tool-card.tsx       one ToolUse: icon by toolKind, title, status, collapsible detail/output
├── agent-composer.tsx        Textarea, Send ⇄ Stop, compose metrics, draft in the store
└── agent-status-line.tsx     AnimatedShinyText copy from describeAgentActivity
```

**Tab strip.** The strip renders the active worktree's tabs from `workbench-store` and titles from `agent-sessions-store`. Each agent tab shows a `CircleNotch` spinner while running (`motion-safe:animate-spin`) and a dot for "finished while you were away".

"+" (Phosphor `Plus`) dispatches `SessionCreateRequested` (temp id `pending:<n>`), opens and activates tab `agent_session:pending:<n>`, and calls `createAgentSession`:

- **On `ok`:** `SessionCreateSucceeded` rekeys both stores in place: same position, still active, with any draft carried across. Then the socket attaches with `claimDriver: true`.
- **On error:** the tab is removed, the previous tab reactivated, the draft kept in a toast action ("Copy draft"), and the message shown with `sonner`.

The composer of a pending tab accepts typing but disables Send until the tab is rekeyed, usually one round trip. Closing a tab calls `closeAgentSession` optimistically and sends `close`. On failure the tab comes back with a toast.

**Chat.** `agent-chat.tsx` selects one session by id. Its sub-components are the takeover banner, the list, the status line, and the composer, per the decomposition rule. When the session is not driven by this tab, the composer is replaced by "Open in another tab — Take over".

**Message list.** One chronological `<ol role="list" aria-busy={isRunning}>`, as in `terminal-buffer.tsx`, rendered by a switch over `AgentMessage.kind` in the manner of `terminal-line.tsx`.

- User prompts are right-aligned plain text, never markdown-rendered, so the candidate sees exactly what they sent. Pending prompts are dimmed.
- Agent text renders through `MarkdownContent`.
- The list auto-scrolls only while the reader is at the bottom. Otherwise a "Jump to latest" button appears. An `IntersectionObserver` on a bottom sentinel is the external system that justifies the one effect.
- Older history comes from a "Load earlier messages" button at the top, not an infinite-scroll sentinel: explicit, accessible, and it never yanks the scroll position.

**Tool card.** Phosphor icon by `toolKind` (`PencilSimple`, `FilePlus`, `FileText`, `Terminal`, `MagnifyingGlass`, `Wrench`), a title from `detail`, and a status glyph. Collapsed by default. The expanded view by kind:

- `file_edit`: the old and new text as a minimal before/after block. `08`'s merge view is for files, not snippets.
- `bash`: the command and its output in `font-mono`.
- everything else: the output.

Truncated output ends with "… 12,345 characters omitted". A failed tool uses `text-destructive` on its glyph only; the card never turns red.

**Composer.** Enter sends, Shift+Enter inserts a newline, and Escape interrupts while running. Send becomes **Stop** (`Stop` icon) while the session's turn is open, and "Cancel" while queued.

- `composeMs` runs from the first change of an empty draft to Send.
- `pastedCharCount` sums `clipboardData.getData("text").length` over `onPaste`.
- Both reset on Send. They live in the store's `draft`, so switching tabs mid-thought loses neither text nor timing.
- A `credential_invalid` or missing credential replaces the composer with `05`'s "Reconnect Claude" call to action.

**Status line.** Same construction as `search-status-line.tsx`: `<p role="status" aria-live="polite">` around `AnimatedShinyText` from `@/shadcn-components/animated-shiny-text`, which honors reduced motion in CSS. Rendered only while the turn is open. Copy from `describeAgentActivity`:

- "Thinking…" (before the first output)
- "Writing…" (text streaming)
- "Editing src/app.ts…" / "Running bun test…" (a tool running)
- "Waiting for a free slot — 2 turns ahead" (queued)
- "Stopping…" (interrupt sent)

**Markdown.** `src/shared-components/markdown-content.tsx` is reused unchanged in behavior, but its comment ("A server component on purpose… the parser never reaches the browser bundle") stops being true once a client component imports it. Amend it to say it is server-rendered wherever possible and client-rendered in the workbench chat, where text arrives by delta.

- The `rehype-raw` absence matters more here than anywhere: agent text is model output shaped by repository content, and it must never become live HTML.
- Finished messages are `React.memo`'d by id and text.
- The streaming message passes its markdown through `useDeferredValue`, so a long streamed answer does not make typing in the composer lag.

**Accessibility.**

- Tabs come from Radix through shadcn `tabs`: roving focus, arrow keys, `aria-selected`.
- The list is `aria-busy` while streaming, so screen readers do not read tokens as they arrive.
- A visually hidden `role="status" aria-live="polite"` region announces each turn's end once: "Claude finished", "Turn interrupted", or "Turn failed: usage limit reached". This is the `terminal-buffer.tsx` pattern.
- Tool cards are buttons with `aria-expanded`. The composer `Textarea` has a visible label ("Message Claude") and `aria-describedby` for the queued or blocked reason.
- Focus moves to the composer when a tab is activated.
- Every clickable element carries `cursor-pointer`.

**Installs** (the user approves before any are run):

- `bunx shadcn@latest add tabs scroll-area sonner`, landing in `src/shadcn-components/` per `components.json`. `<Toaster />` is mounted once in `02`'s workbench `layout.tsx`.
- Daemon only: `@anthropic-ai/claude-agent-sdk`, pinned exactly in `sandbox-daemon/package.json`. The SDK bundles its own Claude Code binary (verify for the pinned version), so the E2B template needs no separate CLI for the agent. `05`'s `claude setup-token` still needs the CLI.

---

## The OpenRouter exception

The rule "all LLM calls go through OpenRouter; no vendor SDK is imported anywhere" is not in `CLAUDE.md` or `.claude/rules/`. It lives in `docs/plans/search-pipeline/README.md`, as the decision-log row "LLM access" (line 114) and the Conventions bullet (line 185). `06` records the exception where the rule lives, in the Conventions bullet at line 185, by appending this exact sentence:

> The one exception is `@anthropic-ai/claude-agent-sdk` inside `sandbox-daemon/` (workbench `06`): it runs the candidate's agent on the candidate's own Claude credentials in the candidate's sandbox, so no call is ours to route, and nothing in `src/`, `server/`, or `workers/` may import it.

The decision-log row's last sentence at line 114 changes from "No vendor SDK is imported anywhere." to "No vendor SDK is imported by our servers." The workbench README's decision-log row "Vendor SDK exception" already carries the reasoning. `claude-code-agent-provider.ts` gets a one-line why-comment to the same effect, because that is where a future reader will stumble on the import.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | two tables, two enums, `numeric` import, FK on `assessment_session_event.agentSessionId` |
| `src/server/db/types.ts` | `AssessmentAgentSession`, `AssessmentAgentMessage` |
| `src/lib/enums/workbench.ts` | `AgentSessionStatus`, `AgentMessageRole`, `AgentStreamEventKind` values; new `AgentTranscriptEntryKind`, `AgentTurnOutcome`, `AgentServerFrameKind`, `AgentClientFrameKind`, `AgentMessageKind`, `ToolUseStatus`, `AgentSystemNoteKind`, `AgentHistoryStatus`, `AgentSessionDispatchKind`, `WorkbenchTabsDispatchKind` |
| `src/lib/types/workbench.ts` | `AgentMessage`, `AgentSessionView`, `AgentComposerDraft`, `WorkbenchTab`, store state and dispatch types, `AgentTranscriptPage` |
| `src/lib/constants/workbench.ts` | `WORKBENCH_MAX_RUNNING_TURNS` (3), `WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS` (16 000), `WORKBENCH_TRANSCRIPT_PAGE_SIZE` (100), `WORKBENCH_AGENT_IDLE_DISPOSE_MS`, `WORKBENCH_AGENT_INTERRUPT_TIMEOUT_MS`, `WORKBENCH_PROMPT_MAX_CHARS`, `WORKBENCH_SESSION_TITLE_MAX_CHARS`, `WORKBENCH_DEFAULT_SESSION_TITLE` |
| `src/lib/errors/workbench.ts` | `AgentSessionNotFoundError`, `AgentSessionClosedError`, `AgentSessionBusyError`, `AgentCredentialMissingError`, `WorkbenchNotDriverError` |
| `src/lib/schemas.ts` | `agentStreamEventSchema`, `toolUseDetailSchema`, `truncatedTextSchema`, `agentTranscriptEntrySchema`, `agentTranscriptEntryInputSchema` (joins `04`'s telemetry body), `agentSessionBootstrapSchema`, agent kinds in `workbenchClientFrameSchema`/`workbenchServerFrameSchema`, `createAgentSessionSchema`, `closeAgentSessionSchema`, `loadAgentTranscriptPageSchema` |
| `src/lib/helpers/workbench/reduce-agent-session.ts`, `reduce-workbench-tabs.ts`, `to-agent-message-id.ts`, `derive-session-title.ts`, `truncate-tool-output.ts`, `describe-agent-activity.ts` | **new**: pure, tested |
| `src/server/services/workbench/create-agent-session.ts`, `close-agent-session.ts`, `list-agent-sessions.ts`, `record-agent-transcript.ts`, `load-agent-transcript.ts`, `interrupt-orphaned-agent-sessions.ts` | **new** |
| `src/server/services/workbench/helpers.ts` | `findAgentSessionForCandidate` (session → assessment → `findAssessmentForCandidate`) |
| `src/server/services/workbench/open-workbench.ts` (`02`'s) | call `interruptOrphanedAgentSessions` on the recreate branch |
| `server/routes/workbench-daemon.ts` | `/telemetry` also records `transcript`; `/bootstrap` gains `agentSessions` |
| `src/app/dashboard/actions.ts` | `createAgentSession`, `closeAgentSession`, `loadAgentTranscriptPage` |
| `src/stores/workbench-store.ts` | tab slices (or the file, if `03` did not create it) |
| `src/stores/agent-sessions-store.ts` | **new** |
| `src/hooks/use-workbench-socket.ts` (`03`'s) | route `agent:*` frames to the store; attach and re-attach with `claimDriver`; replay-gap reload |
| `src/hooks/use-telemetry.ts` | **new**: `track` from the provider's context |
| `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/components/workbench-telemetry.tsx` (`04b`'s) | becomes `WorkbenchTelemetryProvider`, which provides `track` through context |
| `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/components/*` | **new**: the six components above |
| `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/layout.tsx` (`02`'s) | mount `<Toaster />` |
| `src/shared-components/markdown-content.tsx` | comment only |
| `src/shadcn-components/tabs.tsx`, `scroll-area.tsx`, `sonner.tsx` | **new** (shadcn installs) |
| `sandbox-daemon/agent/agent-provider.ts`, `claude-code-agent-provider.ts`, `map-claude-message.ts`, `classify-claude-tool.ts`, `create-prompt-queue.ts`, `build-agent-env.ts`, `agent-session-supervisor.ts` | **new** |
| `sandbox-daemon/` channel router (`03`'s) | `agent:*` handler; heartbeat `runningTurns` |
| `sandbox-daemon/package.json` | `@anthropic-ai/claude-agent-sdk` (exact pin) |
| `docs/plans/search-pipeline/README.md` | the OpenRouter exception (lines 114, 185) |
| `tests/unit/workbench/` | the six helpers; `map-claude-message` against recorded fixtures (see Open questions for where daemon tests run) |

---

## Key decisions

**The row first, the daemon second, Postgres as the authority.** The server action creates the session. The daemon learns of it by re-reading `/bootstrap`, never from the browser. The daemon therefore never trusts a client-supplied `providerSessionId`, `cwd`, or ordinal base, and one reconcile path serves new sessions, reconnects, and daemon restarts.

**One transcript row per durable event, keyed by a daemon ordinal.** Idempotent ingest, rollups from inserted rows only, and status from the highest ordinal make any retry or reordering harmless. Deltas stay ephemeral.

**Truncate once, before the wire.** The live view and the recruiter's view are byte-identical, and the socket never carries a megabyte `Read`.

**Every accepted prompt ends in exactly one `turn_result`.** Interrupts, crashes, timeouts, credential failures, and queue cancellations all resolve into it. `09` never has to guess whether a turn ended.

**Sessions are sequential; the sandbox is parallel.** One open turn per session keeps turn boundaries clean. The cap of three queues rather than rejects.

**Idle handles are disposed; resume is the normal path.** Memory stays bounded by activity, not by tab count.

**Last attach drives.** The fence is simple enough to explain in one banner, and reconnects never steal.

**A fresh provider session in the same tab after recreation.** It is honest (a system note says what was lost) and keeps the tab as the unit of work.

**Zustand for wiring, reducers for logic.** The first stores in the repo set the pattern for the rest.

---

## Rejected alternatives

- **Browser-supplied session parameters on attach.** Simpler, but it lets the client choose the resume id and ordinal base. A wrong ordinal base silently drops transcript rows through `onConflictDoNothing`.
- **A daemon-owned session record, with Postgres as a mirror.** It inverts `03`'s authority model and makes sandbox recreation lose session metadata as well as provider state.
- **Persisting deltas, or persisting only at turn end.** Deltas are tens of rows per second of no lasting value. Turn-end-only persistence loses everything from a turn the daemon dies in.
- **Sending into a running session (the SDK's native mid-turn queueing).** It blurs turn boundaries, and it makes `msSincePreviousTurnEnd` and interrupt semantics ambiguous.
- **Rejecting prompts over the cap.** It punishes parallel work, which is the point of worktrees.
- **One `query()` call per prompt (single-message mode) with `resume` each time.** It spawns a process per turn and loses the SDK's interrupt semantics. Streaming input is the documented mode for interactive apps.
- **`useReducer` per chat component.** It dies on unmount; see the decision log.
- **Rendering tool calls from raw SDK JSON in the browser.** It couples the UI to Claude's tool names, and a second provider would fork every component.
- **Syncing session JSONL to Storage now.** It solves the exception path at the cost of a second copy of candidate data and a restore protocol.

---

## Verification

1. `bun run check` passes. `db:generate` emits two tables, two enums, and the FK on `assessment_session_event.agent_session_id`.
2. Unit tests: `reduce-agent-session` and `reduce-workbench-tabs` cover every dispatch kind listed above, including replayed frames, history merged over live frames, and temp-id rekeying; `derive-session-title`, `truncate-tool-output`, and `to-agent-message-id` cover their edge cases. `map-claude-message` passes against fixtures recorded from the pinned SDK: a text turn, a multi-tool turn, a subagent turn, an interrupt, a revoked-token failure, and a crash result with zeroed totals.
3. Ask the user to start the stack and open a workbench with a connected credential. Create a session: the tab appears instantly, then rekeys. Prompt "list the files and read the README": text streams, tool cards appear and complete, and the status line tracks the activity.
4. Reload mid-turn: the history reloads from Postgres, the live stream resumes via replay, and no message is duplicated. Reload after the turn: the transcript is identical to what was shown, including truncated outputs.
5. Interrupt a long turn: a system note appears, a partial text block is persisted with `isPartial`, the status is `interrupted`, and `agent_turn_interrupted` is recorded.
6. Start four sessions and prompt all four: three run, one shows "Waiting — 1 turn ahead" and starts when a slot frees. Cancel a queued turn: a zero-duration interrupted turn is recorded.
7. Kill one session's Claude Code subprocess from the terminal: that session shows a failed turn, the others continue, and the next prompt in it resumes the conversation (the agent remembers).
8. Revoke the token (`05`'s path): the first failing turn marks the credential invalid, every composer shows "Reconnect Claude", and after reconnecting the next prompt resumes the same conversation.
9. Open the workbench in a second tab: it observes live. Prompting from the first tab is rejected with the takeover banner. Take over in the second tab, and the first becomes the observer.
10. Pause the sandbox (`02`'s cron or by hand), resume, and prompt: the conversation continues. Terminate the sandbox and reopen: every session shows the "sandbox was recreated" note and the next prompt starts fresh in the same tab.
11. Inspect `assessment_session_event` for one turn: `prompt_submitted` (text, counts, `composeMs`, `pastedCharCount`), one `agent_tool_used` per tool, and `agent_turn_completed` with a per-turn `reportedCostNanoUsd` that differs from the running total. Every row has `agentSessionId` set. Replaying the last telemetry batch by hand changes no rollup column.
12. Grep `src/`, `server/`, and `workers/` for `claude-agent-sdk`: no matches.

---

## Open questions

- **Cost type — decided, series-wide.** The column is `bigint reportedCostNanoUsd` (nano-dollars), not the contract's `numeric`, matching the repo's only cost precedent (`llm_usage.costNanoUsd`) so it sums exactly. `09` reads it as `bigint`; `04`'s `agent_turn_completed` payload carries `reportedCostNanoUsd: int | null`.
- **Where daemon tests run.** `map-claude-message.ts` imports SDK types. Whether the root Vitest and `tsc` include `sandbox-daemon/`, or the daemon has its own runner, is `03`'s call. Fixture tests belong wherever that lands.
- **`/bootstrap` gains `agentSessions`.** This extends the contract's response shape. The alternative is a new `GET /agent-sessions/:id`, which is one more route and the same authority model.
- **New frame and enum names.** `claimDriver` on `03`'s `attach`; the client kind `close`; the server kinds `prompt_accepted`, `turn_state`, and `driver_changed`; and the TS-only enums listed under Files. None are in the contract.
- **`AgentTurnErrorKind` ownership — decided.** `04` ships first and owns the enum in `src/lib/enums/workbench.ts` (values `credential_invalid`, `rate_limited`, `turn_limit`, `provider_crashed`, `execution_error`, `unknown`); `06` consumes it for `agent_error`/`agent_turn_failed` and adds no values.
- **`agent_turn_completed.reportedCostNanoUsd` nullability.** It must be nullable in `04`'s payload schema for a provider that reports no cost.
- **What `inputTokens` means.** This doc sums fresh, cache-creation, and cache-read input tokens (total context processed). The SDK's bare `input_tokens` is tiny under caching and would mislead a recruiter. `09` should label it accordingly.
- **Reopening closed sessions.** The status is terminal here. A "Recent sessions" menu that reopens with `resume` is cheap, but it widens the tab-state model.
- **Model choice.** The subscription default for now. A per-session model picker is a product decision (it affects cost estimates and the prompt-quality comparability `09` relies on).
- **`sessionStore` versus deferral.** If the pinned SDK's session-store adapter is stable, recreation could resume rather than restart. Revisit after `02`'s pause-retention assumption is tested in practice.
- **Compaction and subagents.** They are dropped from the chat in v1. A `system_note` for `compact_boundary`, and expanding subagent traffic under its tool card, are both additive.
- **`02`'s names.** This doc assumes `open-workbench.ts` and the workbench `layout.tsx`/page loader. If `02` named them otherwise, the Files table follows `02`.
