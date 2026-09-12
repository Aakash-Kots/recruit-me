# 06b — Agent Sessions: Daemon Runtime

## Context

This PR puts the Claude Agent SDK **inside the sandbox** and makes the daemon drive it behind an `AgentProvider` seam. It consumes the wire contract and persistence landed by `06a` and produces the live half of the agent experience: a provider that runs one conversation, a mapper that turns SDK messages into the provider-neutral `AgentStreamEvent` union, and a supervisor that owns every session in the sandbox — spawning lazily, capping and queueing turns, isolating crashes, and streaming frames + transcript batches out. It ships no browser code (`06c`) and no schema changes (`06a`).

The design authority is unchanged: **Postgres owns the record; the daemon materializes sessions from `/bootstrap`**, never from the browser, and never trusts a client-supplied `providerSessionId`, `cwd`, or ordinal base.

## Depends on

`06a` (all agent schemas/enums/types, the agent frame arms, `claimDriver`, `agentSessionBootstrapSchema`, the `transcript` array on the telemetry batch, and the `record-agent-transcript` server side). `05` (the daemon `credential-store.ts` in-memory token, `POST /agent-credentials/invalid`, the reconnect flow). `04` (the daemon telemetry forwarder + `recordSessionEvents`, the seven agent event kinds). `03` (the WebSocket envelope, `attach`/replay + ring buffer, the broadcaster, the `channel-router.ts`, `/bootstrap`, `/heartbeat`).

## Reconciliation with what shipped (read before coding)

- **The channel router** (`sandbox-daemon/ws/channel-router.ts` → `routeClientFrame`) currently `switch`es only on `Control` and `Terminal`. `WorkbenchChannel.Agent` has no arm. This PR adds the Agent arm.
- **The broadcaster** (`sandbox-daemon/ws/broadcast.ts` → `createBroadcaster`) owns `attachChannel({ socket, ref, lastSeq })` (replays the ring buffer, publishes `ReplayGap` on a gap) and `publish(ref, toFrame)` (stamps `seq`, appends to the ring, serializes once, sends to attached sockets). Agent frames publish through it with `ref = { channel: Agent, channelId: agentSessionId }`.
- **`claimDriver`** arrives on the Control `attach` payload (`06a`). The broadcaster/router must read it and hand it to the supervisor's driver bookkeeping — this is net-new state (per-session `driverSocketId`).
- **The heartbeat hardcodes `runningTurns: 0`** in `sandbox-daemon/index.ts`; the supervisor supplies the real count.
- **Credential**: `sandbox-daemon/agent-credential/credential-store.ts` → `createCredentialStore().get()` is the intended token source (its own comment says "`06` reads it to build the agent's environment"). It is seeded from `DaemonEnv.agentToken` (`CLAUDE_CODE_OAUTH_TOKEN`). `POST /agent-credentials/invalid` and the `AgentCredentialChanged` control frame already exist.
- **Env allow-list precedent**: `src/lib/helpers/workbench/build-terminal-shell-env.ts` builds a shell env from scratch (PATH/HOME/USER/SHELL/LANG/TERM/…). `build-agent-env.ts` mirrors it plus `CLAUDE_CODE_OAUTH_TOKEN`. `03`'s PTY already uses the scratch-built allow-list.
- **Non-root**: `bypassPermissions` cannot run as root (SDK docs). The daemon (and its SDK subprocess) must run as E2B's default unprivileged `user`; `02`/`03`'s template must guarantee it.
- **Daemon is its own Bun package** (`sandbox-daemon/package.json`, `tsconfig.json` with `@/* → ../src/*`, `.ts`-extension imports, Bun types); the root Vitest/tsc exclude it. Tests run via **`bun test` inside `sandbox-daemon/`**.
- **Plan against the doc** (user decision): use the SDK option/field names below as written and correct during implementation. Every SDK option and message field is marked "verify against the version pinned in `sandbox-daemon/package.json`" — keep those warnings.

---

## The provider seam

### `AgentProvider` — `sandbox-daemon/agent/agent-provider.ts`

The daemon-only counterpart of `02`'s `SandboxProvider`:

```ts
/** A coding-agent backend the daemon can drive; one implementation per AgentProviderKind. */
export type AgentProvider = {
  kind: AgentProviderKind;
  startSession: (input: StartAgentSessionInput) => AgentSessionHandle;
};

/** What a provider needs to start or resume one conversation. */
export type StartAgentSessionInput = {
  cwd: string;                      // the worktree path; never changes for a session
  providerSessionId: string | null; // resume when present
  credentialToken: string;          // 05's in-memory token; never logged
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

`startSession` is **synchronous on purpose**: a failure to spawn/authenticate/resume does not throw — it arrives as an `agent_error` event from `events()`, so the supervisor has one failure path whatever the cause.

Provider guarantees: events for one turn arrive in display order; a text block's `assistant_delta`s precede its `assistant_message` and blocks never interleave; every `send()` ends in exactly one `turn_result`, including interrupted and failed turns.

`AgentStreamEvent` is `z.infer<typeof agentStreamEventSchema>` from `06a`, so the daemon, the reducer, and the tests share one definition.

### The Claude implementation — `sandbox-daemon/agent/claude-code-agent-provider.ts`

Streaming-input mode; one `query()` spans many turns. **Verify every option and message field against the pinned SDK.**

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
        allowDangerouslySkipPermissions: true, // TS SDK requires it beside bypass; verify
        includePartialMessages: true,          // stream_event deltas
        systemPrompt: { type: "preset", preset: "claude_code" }, // behave like the CLI; verify default
        settingSources: ["project"],           // honor the repo's own CLAUDE.md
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

Option rationale (all "verify"):

- **Streaming input** — the `AsyncIterable<SDKUserMessage>` stays open; each `send()` pushes one message; the SDK emits one `result` per turn, giving the turn boundary.
- **`cwd` is the worktree path** — Claude Code keys session files by project directory, so `resume` only works from the same `cwd`. Worktree paths never change (`07` makes slugs immutable), which is why resuming is safe.
- **`resume`** — the supervisor passes the last `providerSessionId` it holds or that `/bootstrap` returned. `session_init` refreshes it; the value travels to Postgres on every `turn_result`.
- **`env` is built, not inherited** — `build-agent-env.ts` passes an explicit allow-list (`PATH`, `HOME`, `USER`, `SHELL`, `LANG`, `TERM`, `CLAUDE_CODE_OAUTH_TOKEN`). `WORKBENCH_*` daemon secrets never reach the agent's Bash tool. Not a security boundary (the candidate owns the sandbox), but no process should hold secrets it has no use for.
- **`interrupt()`** is a method on the `Query`. The supervisor sets `interruptRequested` itself and labels the next `turn_result`; it never infers an interrupt from the result subtype. If no result arrives within `WORKBENCH_AGENT_INTERRUPT_TIMEOUT_MS`, it disposes the handle, synthesizes the `turn_result`, and resumes on the next prompt.
- **Model** is left unset (subscription default). A picker is an open question.

`create-prompt-queue.ts` implements the push/close `AsyncIterable`. This file (`claude-code-agent-provider.ts`) is the one place a vendor LLM SDK is imported — carry the one-line why-comment (see OpenRouter exception below).

### Mapping SDK messages — `sandbox-daemon/agent/map-claude-message.ts`

A **pure reducer** `(state, message) → { state, events }`. State holds the per-process running cost, the open text block, and the `interruptRequested` flag. Tested against fixtures recorded once from the pinned SDK — this is how "verify the field names" becomes a test rather than a hope. The mapping table and cost/outcome/ordering semantics are the parent `06`'s "Mapping SDK messages to `AgentStreamEvent`" section, verbatim — key points:

- `system/init` → `session_init`; text `content_block_delta` with `parent_tool_use_id === null` → `assistant_delta`; `assistant` text block → `assistant_message`; `assistant` tool_use block → `tool_use` (via `classify-claude-tool.ts`); `user` `tool_result` blocks → `tool_result`; `result` → `turn_result`.
- `thinking` blocks, subagent traffic (`parent_tool_use_id !== null`), the prompt echo, compaction/rate-limit/hook/informational messages → nothing in v1.
- **Cost** is per-turn `total_cost_usd` difference within a process, clamped at 0, reset on respawn; **output tokens** come from the result only; **`inputTokens`** sums fresh + cache-creation + cache-read; **outcome** is `interruptRequested`→`interrupted`, `success`→`completed`, else `failed` with `AgentTurnErrorKind` (from `06a`, unchanged).
- iterator throw / process exit → `agent_error { provider_crashed }` then a synthesized `turn_result { failed }` if a turn was open.

### `classify-claude-tool.ts`

Maps Claude tool names → `WorkbenchToolKind` + `ToolUseDetail`, so the browser never sees provider tool names. All strings truncated via `06a`'s `truncate-tool-output` before the wire.

---

## The session supervisor — `sandbox-daemon/agent/agent-session-supervisor.ts`

Owns a `Map<agentSessionId, SupervisedSession>` of immutable records (replaced on every transition, never mutated in place). The `SupervisedSession` / `SupervisedTurn` shapes are the parent `06`'s, including `driverSocketId`, `nextOrdinal`, `openTextOrdinal`/`openText`, and the turn timing fields.

- **Register on attach** — an `attach` to `agent:<id>` the supervisor doesn't know triggers a `GET /bootstrap` re-fetch; the session is registered from the `agentSessions[]` response or the attach is rejected `AGENT_SESSION_NOT_FOUND`. The browser never supplies `providerSessionId`/`cwd`/ordinal base.
- **Spawn on the first prompt** — `provider.startSession({ cwd, providerSessionId, credentialToken })` runs, a dedicated consume loop starts on `handle.events()`. A registered-but-never-prompted session costs nothing.
- **Dispose when idle** — after `WORKBENCH_AGENT_IDLE_DISPOSE_MS` without a turn, dispose the handle; the session drops back to registered. Ten tabs must not mean ten resident processes; resume is the normal path. Pause/resume need no special handling (E2B snapshots memory).
- **Turn cap + queue** — a session has at most one open turn (queued or running); a second prompt into a running session → `AGENT_SESSION_BUSY`. Missing credential → `AGENT_CREDENTIAL_MISSING`. Accept: append `user_prompt` entry (ordinal n), emit `prompt_submitted`, broadcast `prompt_accepted`. If running turns ≥ `WORKBENCH_MAX_RUNNING_TURNS` (3, sandbox-wide), FIFO-queue with `turn_state { queuePosition }`; else hand off. A queued turn interrupted → `interrupted` at zero duration (keeps the "exactly one `turn_result`" invariant). Report `runningTurns` to `POST /heartbeat` so `02`'s cron never pauses mid-turn.
- **Crash isolation** — every consume loop is its own `try/catch`; nothing from the SDK rejects into the daemon's event loop. A throw/exit/OOM-kill of the child becomes: `agent_error { provider_crashed }` → persist the open text block as partial → synthesized `turn_result { failed }` → dispose → registered. The next prompt respawns with `resume`. Other sessions/terminals/the socket are untouched.
- **Authentication failure** — an `agent_error { credential_invalid }` from any session, once per token: `POST /agent-credentials/invalid`; drop `05`'s in-memory token; dispose every handle; end every queued turn `failed { credential_invalid }`; send a `control` frame telling the browser to show `05`'s reconnect flow. Until reconnect, prompts are rejected `AGENT_CREDENTIAL_MISSING`. After reconnect, the next prompt respawns with the new token and `resume` keeps the conversation.

**Ordinals vs seq**: `seq` is per-channel transport (drives ring-buffer replay); `ordinal` is per-session and durable (the daemon assigns it, keys every transcript row). Deltas carry `seq` + the ordinal their message will complete; they are never persisted.

---

## Channel & transport wiring

- **`channel-router.ts`** — add the `WorkbenchChannel.Agent` arm to `routeClientFrame`: `prompt`/`interrupt`/`close` (driver-only; rejects with the `06a` codes echoing `requestId` via `03`'s control `Error` frame), routed to the supervisor. The `attach` for an agent channel still arrives on the Control channel; the router/broadcaster reads `claimDriver` and updates the session's `driverSocketId` ("last attach with `claimDriver: true` drives; observers may not prompt/interrupt/close; a demoted socket gets `driver_changed { isDriver: false }`").
- **Publishing** — the supervisor publishes agent frames through the broadcaster with `ref = { channel: Agent, channelId: agentSessionId }`. The supervisor stamps `ordinal` on stream frames that map to rows and measures `durationMs` / `msToFirstToken` / `toolUseCount` on the daemon clock (never the SDK's `ttft_ms`, which is Claude-only).
- **Telemetry forwarder** — for every persisted event the daemon appends an `AgentTranscriptEntryInput` to `04`'s outgoing `/telemetry` batch (`transcript` array from `06a`) alongside the session `events`. Add the one flush rule: **a `turn_result` flushes the batch immediately**. Deltas are never persisted.
- **Heartbeat** — replace the hardcoded `runningTurns: 0` in `sandbox-daemon/index.ts` with the supervisor's live running count.
- **Recreation** — the supervisor holds no durable state across a sandbox recreate; `06a`'s `interruptOrphanedAgentSessions` + the `sandbox_recreated` note handle it server-side, and the fresh daemon's `/bootstrap` already counts the note in `nextOrdinal`.

---

## The OpenRouter exception

The rule "all LLM calls go through OpenRouter; no vendor SDK is imported anywhere" lives in `docs/plans/search-pipeline/README.md` (decision-log row "LLM access" ~L114; Conventions bullet ~L185). This PR records the exception where the rule lives:

- Append to the Conventions bullet (~L185), verbatim:
  > The one exception is `@anthropic-ai/claude-agent-sdk` inside `sandbox-daemon/` (workbench `06`): it runs the candidate's agent on the candidate's own Claude credentials in the candidate's sandbox, so no call is ours to route, and nothing in `src/`, `server/`, or `workers/` may import it.
- Change the decision-log row's last sentence (~L114) from "No vendor SDK is imported anywhere." to "No vendor SDK is imported by our servers."
- `claude-code-agent-provider.ts` gets a one-line why-comment to the same effect, because that is where a future reader stumbles on the import.

---

## Tests — `bun test` in the daemon

The daemon has no runner today. Add `"test": "bun test"` to `sandbox-daemon/package.json` and wire it into `bun run check`. Fixture tests for `map-claude-message.ts` recorded from the pinned SDK: a text turn, a multi-tool turn, a subagent turn, an interrupt, a revoked-token failure (pins `credential_invalid` detection), and a crash result with zeroed totals. Also unit-test `classify-claude-tool.ts` and `create-prompt-queue.ts`. Pure browser/server reducers stay in root Vitest (`06a`/`06c`).

---

## Files added / changed

| Path | Change |
|---|---|
| `sandbox-daemon/agent/agent-provider.ts` | **new** seam |
| `sandbox-daemon/agent/claude-code-agent-provider.ts` | **new**; the one vendor-SDK import |
| `sandbox-daemon/agent/map-claude-message.ts` | **new** pure mapper |
| `sandbox-daemon/agent/classify-claude-tool.ts` | **new** |
| `sandbox-daemon/agent/create-prompt-queue.ts` | **new** |
| `sandbox-daemon/agent/build-agent-env.ts` | **new** allow-list env |
| `sandbox-daemon/agent/agent-session-supervisor.ts` | **new** |
| `sandbox-daemon/ws/channel-router.ts` | `agent:*` arm; driver bookkeeping from `claimDriver` |
| `sandbox-daemon/ws/broadcast.ts` | read `claimDriver`, per-session driver socket (as needed) |
| `sandbox-daemon/index.ts` | wire the supervisor; heartbeat `runningTurns` |
| `sandbox-daemon/telemetry/telemetry-forwarder.ts` | append `transcript`; `turn_result` flush |
| `sandbox-daemon/package.json` | `@anthropic-ai/claude-agent-sdk` (exact pin); `test` script |
| `sandbox-daemon/agent/__tests__/` (or alongside) | `map-claude-message` fixtures + tests |
| `docs/plans/search-pipeline/README.md` | the OpenRouter exception (L114, L185) |

The E2B template needs no separate Claude CLI for the agent (the SDK bundles its own binary — verify for the pinned version); `05`'s `claude setup-token` still needs the CLI. Memory sizing for three concurrent Claude Code processes belongs in `02`'s template config.

---

## Verification

1. `bun run check` passes (including the new daemon `bun test`). `map-claude-message` passes against all six fixtures.
2. Ask the user to start the stack and open a workbench with a connected credential (this exercises `06c`'s UI too, if merged; otherwise drive frames manually). Prompt "list the files and read the README": `session_init` → `assistant_delta`/`assistant_message` → `tool_use`/`tool_result` → `turn_result` arrive in order; per-session `agentSessions` appear in `/bootstrap`.
3. Interrupt a long turn: exactly one `turn_result { interrupted }`, a partial text block persisted with `isPartial`.
4. Start four sessions, prompt all four: three run, one queues with `turn_state { queuePosition }` and starts when a slot frees. Cancel a queued turn: a zero-duration interrupted `turn_result`.
5. Kill one session's Claude Code subprocess from the terminal: that session emits `agent_error { provider_crashed }` + a failed `turn_result`; the others continue; the next prompt resumes (the agent remembers via `resume`).
6. Revoke the token (`05`'s path): the first failing turn marks the credential invalid, disposes every handle, ends queued turns `failed { credential_invalid }`, and sends the reconnect control frame.
7. Heartbeat carries a non-zero `runningTurns` while a turn is in flight.
8. Grep `src/`, `server/`, `workers/` for `claude-agent-sdk`: no matches. The import exists only under `sandbox-daemon/`.
