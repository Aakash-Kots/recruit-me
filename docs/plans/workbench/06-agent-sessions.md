# 06 — Agent Sessions (umbrella)

## Goal

Put the Claude Agent SDK in the sandbox and make it the center of the workbench. The daemon drives the agent behind an `AgentProvider` seam. Each conversation is an agent session, rendered as a tab in the active worktree, streamed live over the `agent:<agentSessionId>` channel, and recorded as a durable transcript in Postgres, so reloads, reconnects, and sandbox pauses lose nothing the candidate saw. Every prompt and turn is emitted as a session event under `04`'s taxonomy.

After this work the workbench is the full agent experience on one branch (`Main`). `07` adds more worktrees without changing anything here; `09` reads the events and transcripts this work writes. This series also introduces the repo's first Zustand chat stores; the logic lives in pure reducers, and the stores are only wiring.

## Split into three PRs

`06` is large and carries real risk in the SDK layer, so it ships as three independently reviewable PRs. The dependency graph is **06a → 06b** and **06a → 06c**; 06b and 06c meet only at 06a's wire contract, so they can be built in parallel (06c against a mock daemon, 06b against recorded SDK fixtures).

| PR | Doc | Scope |
|---|---|---|
| **06a** | [`06a-agent-sessions-persistence.md`](./06a-agent-sessions-persistence.md) | The shared **wire contract + persistence**: the `assessment_agent_session` / `assessment_agent_message` tables and enums, every agent schema/type (stream events, transcript entries, the agent frame arms, `claimDriver`, bootstrap + telemetry-batch extensions), the server services (`create`/`close`/`list`/`load` + `record-agent-transcript` + `interrupt-orphaned-agent-sessions`), the telemetry ingest-gate relaxation, and the three server actions. |
| **06b** | [`06b-agent-sessions-daemon.md`](./06b-agent-sessions-daemon.md) | The **daemon agent runtime**: the `AgentProvider` seam, the Claude provider (streaming input), the pure SDK-message mapper + tool classifier + prompt queue + env allow-list, the session supervisor (lazy spawn, idle dispose, turn cap + queue, crash isolation, auth-failure), the channel-router agent arm + driver bookkeeping, the `runningTurns` heartbeat, and daemon `bun test` fixtures. Records the OpenRouter exception. |
| **06c** | [`06c-agent-sessions-ui.md`](./06c-agent-sessions-ui.md) | The **frontend**: the `agent-sessions-store` + `workbench-store` tab slices, the pure render reducers + deterministic ids, the socket wiring (`agent:*` routing, `claimDriver` attach, replay-gap reload), the `WorkbenchTelemetryProvider` rename + `tab_switched`, and the six chat components + shadcn installs. |

Implementation order: **06a first**, then **06b ∥ 06c**.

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

Two separate sequences. `seq` is per channel and belongs to the transport; it drives replay from the ring buffer. `ordinal` is per session and durable; the daemon assigns it and it keys every transcript row. Deltas carry `seq` and the ordinal of the message they will complete. They are never persisted. (Contract in 06a, produced in 06b, consumed in 06c.)

---

## Key decisions (series-wide)

- **The row first, the daemon second, Postgres as the authority.** The server action creates the session; the daemon learns of it by re-reading `/bootstrap`, never from the browser. It never trusts a client-supplied `providerSessionId`, `cwd`, or ordinal base, and one reconcile path serves new sessions, reconnects, and daemon restarts.
- **One transcript row per durable event, keyed by a daemon ordinal.** Idempotent ingest, rollups from inserted rows only, and status from the highest ordinal make any retry or reordering harmless. Deltas stay ephemeral.
- **Truncate once, before the wire.** The live view and the recruiter's view are byte-identical, and the socket never carries a megabyte `Read`.
- **Every accepted prompt ends in exactly one `turn_result`.** Interrupts, crashes, timeouts, credential failures, and queue cancellations all resolve into it.
- **Sessions are sequential; the sandbox is parallel.** One open turn per session keeps turn boundaries clean. The cap of three queues rather than rejects.
- **Idle handles are disposed; resume is the normal path.** Memory stays bounded by activity, not by tab count.
- **Last attach drives.** The fence is simple enough to explain in one banner, and reconnects never steal.
- **A fresh provider session in the same tab after recreation.** A system note says what was lost; the tab stays the unit of work.
- **Cost is `bigint` nano-dollars** (`reportedCostNanoUsd`), matching `llm_usage.costNanoUsd`, so it sums exactly. This settles the series-wide cost-type decision `09` depends on.
- **Zustand for wiring, reducers for logic.** The first chat stores in the repo set the pattern for the rest.

---

## Rejected alternatives

- **Browser-supplied session parameters on attach.** Simpler, but it lets the client choose the resume id and ordinal base; a wrong ordinal base silently drops transcript rows through `onConflictDoNothing`.
- **A daemon-owned session record, with Postgres as a mirror.** Inverts `03`'s authority model and makes sandbox recreation lose session metadata as well as provider state.
- **Persisting deltas, or persisting only at turn end.** Deltas are tens of rows per second of no lasting value; turn-end-only persistence loses everything from a turn the daemon dies in.
- **Sending into a running session (the SDK's native mid-turn queueing).** Blurs turn boundaries and makes interrupt semantics ambiguous.
- **Rejecting prompts over the cap.** Punishes the parallel work that is the point of worktrees.
- **One `query()` per prompt with `resume` each time.** Spawns a process per turn and loses interrupt semantics. Streaming input is the documented mode for interactive apps.
- **`useReducer` per chat component.** Dies on unmount; the stream must append while a tab (or its whole worktree) is off screen.
- **Rendering tool calls from raw SDK JSON in the browser.** Couples the UI to Claude's tool names; a second provider would fork every component.
- **Syncing session JSONL to Storage now.** Solves the recreation exception path at the cost of a second copy of candidate data and a restore protocol.

---

## Open questions

- **Model choice.** Subscription default for now; a per-session picker is a product decision (it affects cost estimates and `09`'s comparability).
- **Reopening closed sessions.** Terminal here. A "Recent sessions" menu that reopens with `resume` is cheap but widens the tab-state model.
- **`sessionStore` versus deferral.** If the pinned SDK's session-store adapter is stable, recreation could resume rather than restart. Revisit after `02`'s pause-retention assumption is tested in practice.
- **Compaction and subagents.** Dropped from the chat in v1. A `system_note` for `compact_boundary`, and expanding subagent traffic under its tool card, are both additive.
- **A second provider.** A Codex-style CLI maps into the same `AgentStreamEvent` union (see 06b): a new `AgentProviderKind` value, one provider file, one classifier, and nothing in the browser changes. The first real second provider will show whether the union was drawn correctly.

---

## Verification

Each sub-doc carries its own verification section. End to end, once all three merge, the parent checks stand: create a session and watch it stream and rekey; reload mid-turn and after a turn with no duplication and byte-identical truncation; interrupt, queue past the cap, kill a subprocess, revoke the token, take over from a second tab, and pause/recreate the sandbox — each resolving into exactly one `turn_result` per prompt and a transcript a recruiter can read later. Grep `src/`, `server/`, and `workers/` for `claude-agent-sdk`: no matches (06b).
