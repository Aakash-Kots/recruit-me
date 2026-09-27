# P3 — Ingest hot path

**PR title:** `perf(harness): trim the Claude hook ingest and rollup source queries`

Part of [README](README.md) · Track: Performance · Parallel-safe with: P1, P2, P4, B1, B3, B4. Sequence with B2 (both edit the hook ingest) and B5 (both edit `server/routes/harness.ts`).

## Context

Every Claude Code hook blocks the candidate's turn until the server answers. The hook ingest runs one transaction per hook and makes 4–16 round trips inside it. Several of those re-read what the caller already knows:
- **The assessment row.** `authenticateHarness` loads it in the middleware. `recordSessionEvents` loads it again inside the transaction.
- **The session and worktree ids.** `ensureHarnessAgentSession` just resolved them in this transaction. `recordSessionEvents` looks both up again, and `recordAgentTranscript` re-selects the session.
- **The newest transcript row.** The hook appends above `max(ordinal)` under the session's advisory lock, so the rows it just inserted *are* the newest. `recordAgentTranscript` still reads it back.
- **The 09b prompt scan.** `recordWorkbenchPrompts` runs an anti-join over every prompt of the assessment on *every* hook, including the ~90% that carry no prompt.

A transaction holds one pooled connection, so its `Promise.all` calls run one after another. Every dropped query is a whole round trip off the candidate's turn.

The metrics rollup has a smaller version of the same problem. It already loads every event row of the assessment, then runs two more full-assessment queries just to learn which sources reported.

What it does **not** change:
- the transaction, `onConflictDoNothing` idempotency, or the gating on `acceptedCount`;
- `map-claude-hook-event.ts` and `to-harness-client-event-id.ts` (B2 owns those);
- the browser and daemon ingest paths, which keep their lookups;
- 09b prompt rows. They are still written, just only when a prompt lands. The 09b removal PR deletes the call.

## Depends on

- **main `8d1c931`.** Nothing else in the series.
- **B2**, if it lands first. P3 then rebases `ingest-claude-hook-event.ts` onto it. See [Decisions](#decisions).

## Current code (read before coding)

- **Auth, outside the transaction.** `server/middleware/harness-auth.ts:46-49` calls `authenticateHarness` with its own `new Date()`. `src/server/services/harness/authenticate-harness.ts`:
  - 57–68 select the full `assessment` row plus `captureSettingsSha`;
  - 69–75 require `OwnHarness`;
  - 78–84 check `isTelemetryIngestOpen`;
  - 86–91 return `AuthenticatedHarness` (`src/lib/types/harness.ts:72-80`). It carries no `acceptedAt`.
- **Hook route.** `server/routes/harness.ts:180` calls `ingestClaudeHookEvent`. The harness `/telemetry` route at `server/routes/harness.ts:110-119` calls `ingestTelemetryBatch` with `emitter: { source: Harness, assessmentId }`. These are the only two `SessionEventSource.Harness` emitters. Both sit behind `harnessAuthMiddleware`.
- **Hook transaction.** `src/server/services/harness/ingest-claude-hook-event.ts:342-455`:
  - 343–353 `ensureHarnessAgentSession`. It takes 1 advisory lock (2 for a sub-agent), then does 1 select. The lock is `pg_advisory_xact_lock` (`ensure-harness-agent-session.ts:216-223`), so it holds until commit.
  - 356–358 `updateSessionSettings`. It writes only when the model, mode or effort changed.
  - 362–372 `recordCodeEdit` for Edit/Write tools on V6+.
  - 374–386 `computeStopMetrics` (Stop with a `prompt_id`: 2 queries; SubagentStop: 1) and `computeCompactionDurationMs` (PostCompact: 1).
  - 399–406 `recordSessionEvents`.
  - 408–422: when accepted with transcript entries, one `max(ordinal)` select, then `recordAgentTranscript`.
  - 426–435 close-session UPDATE. 437–439 `patchSubagentSession`. 441–451 `rejectPendingCodeEdits`.
  - **453 `recordWorkbenchPrompts` runs unconditionally.**
- **`recordSessionEvents`** (`src/server/services/workbench/record-session-events.ts:150-238`):
  - 158 `findEmitterAssessment` (66–85) is a full `select().from(assessment)`;
  - 159–178 check the environment and the window;
  - 180–183 `findKnownWorktreeIds` (89–112) and `findKnownAgentSessionIds` (116–141). Each is skipped when there are no ids;
  - 202 reads `acceptedAt` only for clock correction;
  - 203–231 insert.
- **`recordAgentTranscript`** (`src/server/services/workbench/record-agent-transcript.ts:108-201`):
  - 115–128 select `id, status, title` of the referenced sessions;
  - 134–153 insert;
  - per session, 172–177 select the newest row (for status), then 179–199 UPDATE the rollup.
- **`recordWorkbenchPrompts`** (`src/server/services/workbench/record-workbench-prompts.ts:81-170`):
  - 85–108 anti-join every `prompt_submitted` without a row;
  - 121–134 timing select;
  - 163–167 insert-only.

  Rows are never recomputed, so a later `agent_turn_completed` never updates one. `ingest-telemetry-batch.ts:182` is the only other caller. It also runs unconditionally.
- **Who can emit a prompt.** `SESSION_EVENT_SOURCES_BY_KIND` (`src/lib/constants/workbench.ts:235-242`) allows `PromptSubmitted` from the daemon and the harness only. Both write it in a transaction that also calls `recordWorkbenchPrompts`.
- **Rollup.** `src/server/services/workbench/recompute-workbench-metrics.ts`:
  - 70–81 select every event (`kind, worktreeId, agentSessionId, payload, occurredAt, receivedAt`);
  - 119 `countAssessmentEventsBySource` groups every event by source;
  - 122–133 `selectDistinct` source of heartbeats;
  - 166–170 fold both into `presentSources` and `heartbeatSources`.

  `computeWorkbenchMetrics` reads them only as `heartbeatSources.length > 0` and `presentSources.includes(...)` (`src/lib/helpers/workbench/compute-workbench-metrics.ts:237-239`).
- **`count-assessment-events-by-source.ts`** has one caller (`recompute-workbench-metrics.ts:119`). Its JSDoc (20–22) claims the connect card reads it. That is stale: the card uses `loadHarnessActivity`.

## Change

### 1. Harness emitters carry what auth proved

- **`AuthenticatedHarness` gains `acceptedAt: Date | null`.** `authenticateHarness` already holds the row, so this costs no query.
- **The `Harness` arm of `SessionEventEmitter`** (`src/lib/types/workbench.ts:1057`) becomes `{ source: Harness; assessmentId: string; acceptedAt: Date | null }`. JSDoc: "Built only from an `AuthenticatedHarness`, which already proved the environment and the ingest window."
- **`recordSessionEvents` skips `findEmitterAssessment`** and the environment and window checks for a `Harness` emitter. It uses `emitter.acceptedAt ?? receivedAt` at line 202. Browser and daemon emitters are unchanged.
- **Both call sites pass it.** The telemetry route spreads `acceptedAt` from `c.get("harness")` into its emitter. `ingestClaudeHookEvent`'s input gains `acceptedAt: Date | null`, which the hook route passes.
- **The race is unchanged.** The window check runs milliseconds earlier than it does today. Today's check isn't locked either, and `WORKBENCH_TELEMETRY_LATE_GRACE_MS` (15 min, `src/lib/constants/workbench.ts:337`) covers late events.

### 2. Ids resolved in this transaction skip the lookup

- **New named type** in `src/lib/types/workbench.ts`:

  ```ts
  /** Session and worktree ids this transaction already proved belong to the assessment. */
  export type ResolvedEventRefs = {
    agentSessionIds: ReadonlySet<string>;
    worktreeIds: ReadonlySet<string>;
  };
  ```
- **`RecordSessionEventsInput` gains `resolvedRefs?: ResolvedEventRefs`.** `findKnownWorktreeIds` and `findKnownAgentSessionIds` query only ids outside the set and return the union. When everything is resolved, both skip their query, as they already do for an empty list.
- **The hook** passes `{ agentSessionIds: {session.id}, worktreeIds: {session.worktreeId} }`.
- **`ingestTelemetryBatch`** passes the values of `providerToDbId` when `isHarness`. An unmapped provider id is still looked up and dropped, as today.

### 3. The transcript trusts what the hook holds

- **`RecordAgentTranscriptInput` gains `knownSessions?: ReadonlyMap<string, TranscriptSessionState>`:**

  ```ts
  /** A session row the caller holds under its lock, and its max ordinal before this write. */
  export type TranscriptSessionState = {
    status: string;
    title: string;
    priorMaxOrdinal: number | null;
  };
  ```
- **Sessions in the map skip the 115–128 select.** Any others fall back to it, scoped as today.
- **Status is derived from the batch when it can be.** For each session, when `priorMaxOrdinal` is known and the highest inserted ordinal is above it, the status comes from that inserted row, and the 172–177 select is skipped. The check proves itself, so an out-of-order CLI batch still reads the table.
- **The hook** builds the map from `session` and the `max(ordinal)` it already reads at 409–412.

### 4. Gate the interim 09b prompt write

- **Both callers run `recordWorkbenchPrompts` only when a prompt could have landed.** That means `acceptedCount > 0` and the submitted events include `AssessmentSessionEventKind.PromptSubmitted`.
  - In the hook, that is `mapped.sessionEvents`.
  - In the batch, it is `preparedEvents`.
- **Nothing is lost.** Rows are insert-only and gaps look only backward. Every prompt insert already shares a transaction with this call. So by induction, no transaction that inserts no prompt can leave a prompt without its row. The anti-join still sweeps any pre-09a backlog the next time a prompt lands.
- **The prompt timeline and the copilot keep working.** They read `assessment_prompt` (P4), which is still complete.

### 5. Rollup derives sources from rows it already has

- **Add `source` to the event select** at `recompute-workbench-metrics.ts:70-81`.
- **New pure helper** `src/lib/helpers/workbench/to-event-source-presence.ts`:

  ```ts
  /** Which sources reported at all, and which reported a heartbeat, from loaded event rows. */
  export function toEventSourcePresence(
    rows: readonly EventSourceRow[],
  ): EventSourcePresence;
  ```

  `EventSourceRow = { source: string; kind: string }` and `EventSourcePresence = { presentSources: SessionEventSource[]; heartbeatSources: SessionEventSource[] }` go in `src/lib/types/workbench.ts`. Unknown source strings are dropped through `toSessionEventSource`, as today.
- **Delete** the 119 and 122–133 queries, `src/server/services/workbench/count-assessment-events-by-source.ts`, and `SessionEventSourceCount` (`src/lib/types/workbench.ts:1264`, used only by that file).
- **`ComputeWorkbenchMetricsInput` is unchanged**, so `compute-workbench-metrics.test.ts` needs no edit. Don't confuse this with `src/lib/helpers/workbench/count-session-events-by-source.ts`, a separate helper that stays.

### Round trips per hook

These assume an existing, open, top-level session on V6+, with no settings change and a non-edit tool. The auth select (1) and BEGIN/COMMIT (2) are the same before and after, and are not counted.

| Hook | Before | After | Where it goes |
|---|---|---|---|
| UserPromptSubmit | 14 | 9 | −3 event lookups, −2 transcript reads |
| PostToolUse | 12 | 6 | −3 lookups, −2 transcript reads, −1 prompt scan |
| Stop (with `prompt_id`) | 15 | 9 | same, plus the prompt scan |
| SubagentStop | 16 | 10 | same |
| PostCompact | 13 | 7 | same |
| SessionEnd | 9 | 5 | −3 lookups, −1 prompt scan |
| Event-only (Notification, PermissionRequest, …) | 7 | 3 | −3 lookups, −1 prompt scan |
| PreToolUse | 4 | 2 | −1 assessment select, −1 prompt scan |

After the 09b removal, UserPromptSubmit drops to 6. The rollup drops from 9 queries to 7.

## Schema changes

None. No index is added: every remaining query already uses an existing unique or `(assessmentId, …)` index (`src/server/db/schema.ts:1578-1588`, `1671`).

## Files added / changed

| File | Change |
|---|---|
| `src/lib/types/harness.ts` | `AuthenticatedHarness.acceptedAt` |
| `src/lib/types/workbench.ts` | `Harness` emitter `acceptedAt`; `ResolvedEventRefs`, `TranscriptSessionState`, `EventSourceRow`, `EventSourcePresence`; delete `SessionEventSourceCount` |
| `src/server/services/harness/authenticate-harness.ts` | return `acceptedAt` |
| `server/routes/harness.ts` | pass `acceptedAt` into the hook ingest and the telemetry emitter |
| `src/server/services/harness/ingest-claude-hook-event.ts` | `acceptedAt` input; `resolvedRefs`; `knownSessions`; gate the prompt write |
| `src/server/services/workbench/record-session-events.ts` | skip the lookup for `Harness`; `resolvedRefs` |
| `src/server/services/workbench/record-agent-transcript.ts` | `knownSessions`; derive status from the batch |
| `src/server/services/workbench/ingest-telemetry-batch.ts` | `resolvedRefs` for the harness; gate the prompt write |
| `src/lib/helpers/workbench/to-event-source-presence.ts` | **new**, pure |
| `src/server/services/workbench/recompute-workbench-metrics.ts` | `source` in the select; two queries removed |
| `src/server/services/workbench/count-assessment-events-by-source.ts` | **deleted** |

## Verification

1. **`bun run check`** passes.
2. **Vitest:**
   - `tests/unit/harness/authenticate-harness.test.ts`:
     - the three `toEqual` cases (lines 110, 134, 201) gain `acceptedAt`;
     - new: a row with no `acceptedAt` returns `null`.
   - `tests/unit/workbench/record-session-events.test.ts` (**new**, with a local fake `insert().values().onConflictDoNothing().returning()` chain):
     - a `Harness` emitter reads no `assessment` row;
     - with every id in `resolvedRefs`, the only query is the insert;
     - an unresolved session id is looked up alone and dropped when it is foreign;
     - a `Browser` emitter on a local assessment still throws `AssessmentNotFoundError`;
     - a `Daemon` emitter past the window still returns counts.
   - `tests/unit/workbench/record-agent-transcript.test.ts` (**new**):
     - with `knownSessions` and appended ordinals, there is no session select and no newest select, and a completed `TurnResult` sets `Idle`;
     - a batch at or below `priorMaxOrdinal` still reads the newest row;
     - a closed session's status is untouched;
     - a session missing from the map falls back to the select.
   - `tests/unit/harness/ingest-claude-hook-event.test.ts` (**new**, the budget guard):
     - mock `@/server/db/client` with a recording transaction fake (`execute`, `select`, `insert`, `update`) and `send-metrics-rollup`, and use `claude-hook-fixtures.ts`;
     - assert the "After" count for UserPromptSubmit, PostToolUse, PreToolUse, Stop, SessionEnd and one event-only hook;
     - `assessment_prompt` is read only for UserPromptSubmit;
     - a redelivered prompt (the insert returns `[]`) writes no transcript and skips the prompt write.
   - `tests/unit/workbench/to-event-source-presence.test.ts` (**new**):
     - browser heartbeats plus harness events;
     - an extension heartbeat under the harness source;
     - no heartbeats gives an empty `heartbeatSources`;
     - an unknown source string is dropped;
     - duplicates collapse.
   - `tests/unit/workbench/compute-workbench-metrics.test.ts` passes unchanged.
3. **Manual, with the user's running stack.** Ask the user to start it and use an own-harness assessment with committed capture:
   1. Run a Claude Code session: two prompts, a few tool calls, one Task sub-agent, `/compact`, then exit.
   2. The org events page shows the same kinds and counts as a pre-P3 run of the same script.
   3. The prompt timeline lists both prompts with their gaps, and the copilot's `list_prompts` returns them.
   4. The agent session reads Idle after each Stop and Closed after SessionEnd. The sub-agent row is Closed with its type.
   5. After the rollup, presence, diff review and the full-hook-set fields are populated as before. An assessment with no extension shows presence as not observed.
   6. A workbench (daemon) assessment still ingests prompts and transcript unchanged.
   7. Optional: with `log_min_duration_statement = 0` on a local Postgres, one UserPromptSubmit logs 9 statements between BEGIN and COMMIT.

## Decisions

- **Carry `acceptedAt` on the `Harness` emitter arm, not a second exported insert function.** Only two sites build a `Harness` emitter, both behind the auth middleware, and the required field makes a new unauthenticated site a type error. Splitting out `insertSessionEvents` would work too, but it adds a second entry point that every future caller would have to choose between. **Recommendation: the emitter arm.**
- **Don't scope `recordWorkbenchPrompts` to the inserted event ids.** Once gated, it runs about once per prompt, over the `(assessmentId, kind)` index. Scoping it would change the result type of `recordSessionEvents` for code the 09b removal deletes. **Recommendation: gate only.**
- **Status derivation checks its own premise** (`insertedMax > priorMaxOrdinal`) rather than trusting a caller flag. It costs nothing and keeps CLI batches correct. **Recommendation: keep the check.**
- **Source presence gets a pure helper with a test** instead of two inline expressions. A wrong source list silently nulls whole metric groups. **Recommendation: helper.**
- **Don't fold the close-session UPDATE (426–435) into the transcript UPDATE.** It saves one round trip on two hooks, but it mixes close semantics into a shared service. **Recommendation: leave it.**
- **B2 goes first.** It is a correctness fix, and it edits the mapper and `to-harness-client-event-id.ts`, which P3 doesn't touch. The only overlap is `ingest-claude-hook-event.ts`, and P3's edits there are local to 342–455. If P3 is ready first, land it without touching the mapper and let B2 rebase. **Recommendation: B2 then P3; either order rebases cleanly.**
- **B5's `/telemetry` guard** edits the same route file. **Recommendation: land it after P3 or in the same stack.**
