# 06a — Agent Sessions: Contract & Persistence

## Context

`06` (agent sessions) is split into three PRs. This one lands the **shared wire contract and the Postgres side** of the agent experience: the session and transcript tables, every enum/type/schema the daemon (`06b`) and the browser (`06c`) both compile against, the server services that own the durable record, and the telemetry-ingest changes that let agent events and transcripts flow. It ships no daemon runtime and no UI. After it merges, `06b` and `06c` can be built in parallel against this contract.

The design authority is unchanged from the parent `06`: **Postgres owns the record; the daemon materializes it from `/bootstrap`, never from the browser.** The server action creates the row before the daemon hears of it, so a client can never choose a `providerSessionId`, a `cwd`, or an ordinal base.

## Depends on

`04-telemetry-ingest` (the `assessment_session_event` table with its reserved nullable `agentSessionId` column, `recordSessionEvents`, the daemon `/telemetry` route, and all seven agent event kinds + payload schemas, which already exist and require a non-null `agentSessionId`). `05-claude-credential` (`agent_provider` pgEnum + `AgentProviderKind`). `02`/`03` (`assessment_worktree`, `open-workbench.ts` recreate branch, the `/bootstrap` service, the frame schemas in `src/lib/schemas.ts`).

## Reconciliation with what shipped (read before coding)

- **Frames live in `src/lib/schemas.ts`** as `workbenchServerFrameSchema` / `workbenchClientFrameSchema` (~L1545–1736): two nested discriminated unions on `channel` → `kind`. Control frames carry `requestId` (no `channelId`); Terminal frames carry `channelId` + `seq` (no `requestId`). `WorkbenchChannel` has four values — `Control`, `Terminal`, `Agent = "agent"`, and `Fs = "fs"` (`08`'s); `Agent` (and `Fs`) are declared but have **zero frame arms** — this PR adds the Agent arms.
- **The agent channel needs a shape neither existing arm has**: client `prompt`/`interrupt`/`close` frames carry **both** `channelId` (the agentSessionId) **and** `requestId` (agent commands get a response, unlike terminal keystrokes). Server agent frames mirror Terminal (`channelId` + `seq`).
- **The seven agent event kinds already exist** from `04` (`agent_session_started`, `agent_session_closed`, `prompt_submitted`, `agent_turn_completed`, `agent_turn_interrupted`, `agent_turn_failed`, `agent_tool_used`), with payload schemas in `sessionEventInputSchema` and a `requiredEventReferenceSchema` (non-null) `agentSessionId`. **This PR adds no event kinds** — it only unblocks and emits them.
- **`assessment_session_event.agentSessionId` already exists** (nullable, no FK). `record-session-events.ts` currently drops any event with a non-null `agentSessionId` into `rejectedCount` (in-code comment: "until the assessment_agent_session table exists"). This PR adds the table + FK and relaxes that gate.
- **Enums already present** in `src/lib/enums/workbench.ts`: `AgentTurnErrorKind` (six values — this PR adds none), `WorkbenchTabKind`, `WorkbenchToolKind`, `AgentProviderKind`, `AgentCredentialStatus`.
- **`createAuthenticatedAction`** is imported from `@/server/action-helpers`; it returns `ActionResult<T>` and maps `AppError.code` in its catch. Actions are defined in `src/app/dashboard/actions.ts`.
- **`findAssessmentForCandidate`** (`src/server/services/assessments/helpers.ts`) returns `Assessment | null` (does not throw), authorizes via the candidate join, takes a DI `database`. `findAgentSessionForCandidate` follows it.
- **DB precedents**: `bigint("...", { mode: "number" })` for cost (`llm_usage.costNanoUsd`); `jsonb(...).$type<T>()` with a `@/lib/schemas` type (`payload`/`SessionEventPayload`); `uniqueIndex(...).on(a, b)` (`assessment_session_event_client_event_idx`). Row types one-per-table in `src/server/db/types.ts`.

---

## Schema changes (`src/server/db/schema.ts`)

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
    assessmentId: text("assessment_id").notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    worktreeId: text("worktree_id").notNull()
      .references(() => assessmentWorktree.id, { onDelete: "cascade" }),
    provider: agentProviderEnum("provider").notNull(),
    providerSessionId: text("provider_session_id"),
    title: text("title").notNull(),
    status: agentSessionStatusEnum("status").notNull().default("idle"),
    turnCount: integer("turn_count").notNull().default(0),
    inputTokens: bigint("input_tokens", { mode: "number" }).notNull().default(0),
    outputTokens: bigint("output_tokens", { mode: "number" }).notNull().default(0),
    // An SDK-side estimate in nano-dollars, reported even on a subscription; never billed.
    reportedCostNanoUsd: bigint("reported_cost_nano_usd", { mode: "number" }).notNull().default(0),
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
    agentSessionId: text("agent_session_id").notNull()
      .references(() => assessmentAgentSession.id, { onDelete: "cascade" }),
    ordinal: integer("ordinal").notNull(),
    role: agentMessageRoleEnum("role").notNull(),
    payload: jsonb("payload").$type<AgentTranscriptEntry>().notNull(),
    occurredAt: timestamp("occurred_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("assessment_agent_message_session_ordinal_idx")
      .on(table.agentSessionId, table.ordinal),
  ],
);
```

- Cost is `bigint` nano-dollars, matching the repo's only cost precedent (`llm_usage.costNanoUsd`) so it sums exactly with no float round-trip. `bigint` is already imported. This settles the series-wide cost-type decision `09` depends on.
- The unique index doubles as the pagination index for `(agentSessionId, ordinal desc)`.
- **Wire the reserved FK**: `assessment_session_event.agentSessionId` gains `.references(() => assessmentAgentSession.id, { onDelete: "set null" })`. (The column already exists from `04`; this completes it.)
- Row types `AssessmentAgentSession`, `AssessmentAgentMessage` go in `src/server/db/types.ts`.

> After editing `schema.ts`, tell the user to run `bun run db:generate` then `bun run db:migrate`. Never hand-write the migration.

---

## Enums (`src/lib/enums/workbench.ts`)

Both DB-backed enums are declared twice (pgEnum above + TS enum here), identical values:

- `AgentSessionStatus` ↔ `agent_session_status`: `Idle`, `Running`, `Interrupted`, `Errored`, `Closed`.
- `AgentMessageRole` ↔ `agent_message_role`: `User`, `Assistant`, `Tool`, `System`.

TS-only contract enums added here (consumed by `06b` and `06c`):

- `AgentStreamEventKind` — `session_init`, `assistant_delta`, `assistant_message`, `tool_use`, `tool_result`, `turn_result`, `agent_error`.
- `AgentTranscriptEntryKind` — `user_prompt`, `assistant_text`, `tool_use`, `tool_result`, `turn_result`, `system_note`.
- `AgentTurnOutcome` — `completed`, `interrupted`, `failed`.
- `AgentSystemNoteKind` — `sandbox_recreated` (the render-side `turn_interrupted`/`turn_failed` notes are `06c`'s `AgentSystemNoteView`, not persisted note kinds).
- `AgentServerFrameKind` — `prompt_accepted`, `turn_state`, `driver_changed` (the supervisor frames; the seven stream kinds reuse `AgentStreamEventKind`).
- `AgentClientFrameKind` — `prompt`, `interrupt`, `close`.

`AgentTurnErrorKind` already exists — reuse it. Render/store enums (`AgentMessageKind`, `ToolUseStatus`, `AgentHistoryStatus`, dispatch-kind enums) belong to `06c`.

---

## Schemas (`src/lib/schemas.ts`)

Under the `/* Workbench */` banner, following the `z.infer` + `z.enum(SomeEnumKind)` conventions.

**Stream + transcript payloads:**

- `truncatedTextSchema` → `{ text, omittedChars }`.
- `toolUseDetailSchema` — discriminated union on `toolKind: WorkbenchToolKind`: `file_edit { path, oldText, newText }`, `file_write { path, lineCount }`, `file_read { path }`, `bash { command, description }`, `search { pattern, path }`, `other { inputJson }`. All strings truncated by the daemon before the wire.
- `agentStreamEventSchema` — discriminated union on kind, the seven `AgentStreamEventKind` payloads from the parent doc's table (`session_init`, `assistant_delta`, `assistant_message`, `tool_use`, `tool_result`, `turn_result`, `agent_error`). This is the single definition the daemon mapper, the store reducer, and the tests share.
- `agentTranscriptEntrySchema` — discriminated union on `AgentTranscriptEntryKind` (the normalized jsonb payload of one `assessment_agent_message` row; see the table below). `AgentTranscriptEntry = z.infer<...>` is the `$type<>` for the `payload` column.
- `agentTranscriptEntryInputSchema` → `{ agentSessionId, ordinal, role, occurredAt, entry }`. The daemon appends one per persisted event.

**Frame arms (the new transport shape):**

- Add the **Agent server arm** to `workbenchServerFrameSchema`: `{ v, channel: Agent, channelId, seq, kind, payload }` where `kind` covers the seven `AgentStreamEvent` kinds plus the three `AgentServerFrameKind` supervisor frames (`prompt_accepted { ordinal, text, requestId }`, `turn_state { status, queuePosition, turnStartedAt }`, `driver_changed { isDriver }`). Stream events carry their `ordinal` where they map to a transcript row (`assistant_delta` carries the ordinal its message *will* have; `session_init`/`agent_error` carry none). `tool_result` adds `durationMs`; `turn_result` adds `durationMs`, `msToFirstToken`, `toolUseCount`.
- Add the **Agent client arm** to `workbenchClientFrameSchema`: `{ v, channel: Agent, channelId, requestId, kind, payload }` where `kind ∈ AgentClientFrameKind`: `prompt { text (1..WORKBENCH_PROMPT_TEXT_MAX_CHARS), composeMs, pastedCharCount }`, `interrupt {}`, `close {}`. This is the one frame shape carrying both `channelId` and `requestId`; document why in a comment beside it (matches the existing "control is request/response, terminal is a stream" comment).
- Add `claimDriver: z.boolean()` to the Control `attach` payload (`{ channel, channelId, lastSeq, claimDriver }`).

**Bootstrap + actions:**

- `agentSessionBootstrapSchema` → `{ id, worktreeId, providerSessionId, nextOrdinal }`; add `agentSessions: agentSessionBootstrapSchema[]` to the `/bootstrap` response schema (`daemonBootstrapSchema`).
- Add `transcript: z.array(agentTranscriptEntryInputSchema)` to `daemonTelemetryBatchSchema`.
- `createAgentSessionSchema` → `{ assessmentId, worktreeId }`; `closeAgentSessionSchema` → `{ agentSessionId }`; `loadAgentTranscriptPageSchema` → `{ agentSessionId, beforeOrdinal: number | null }`.

**Transcript entry table** (`agentTranscriptEntrySchema` arms):

| `kind` | `role` | Fields |
|---|---|---|
| `user_prompt` | `user` | `text` |
| `assistant_text` | `assistant` | `text`, `isPartial` |
| `tool_use` | `assistant` | `toolUseId`, `toolName`, `toolKind`, `detail` |
| `tool_result` | `tool` | `toolUseId`, `isError`, `output: TruncatedText`, `durationMs` |
| `turn_result` | `system` | `outcome`, `errorKind`, `durationMs`, `msToFirstToken`, `inputTokens`, `outputTokens`, `reportedCostNanoUsd`, `toolUseCount`, `providerSessionId` |
| `system_note` | `system` | `note: AgentSystemNoteKind` |

---

## Types & constants & errors

- **Types** (`src/lib/types/workbench.ts`): `AgentSessionView` (server-facing view returned by the actions/loaders — `{ id, worktreeId, title, status, providerSessionId, turnCount, … }`), `AgentTranscriptPage { entries, nextBeforeOrdinal }`, `AgentSessionBootstrap`. (The chat-render `AgentSessionView`/`AgentMessage` shapes are `06c`'s; keep the server view here distinct or shared as `06c` decides — name the server one unambiguously to avoid collision.)
- **Constants** (`src/lib/constants/workbench.ts`): seven new — `WORKBENCH_MAX_RUNNING_TURNS` (3), `WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS` (16_000), `WORKBENCH_TRANSCRIPT_PAGE_SIZE` (100), `WORKBENCH_AGENT_IDLE_DISPOSE_MS` (5 min), `WORKBENCH_AGENT_INTERRUPT_TIMEOUT_MS` (15_000), `WORKBENCH_SESSION_TITLE_MAX_CHARS` (40), `WORKBENCH_DEFAULT_SESSION_TITLE` ("New session"). The `prompt` frame text reuses the existing `WORKBENCH_PROMPT_TEXT_MAX_CHARS` (32_000, from `04`) — **no** separate `WORKBENCH_PROMPT_MAX_CHARS`, which would be a near-duplicate.
- **Errors** (`src/lib/errors/workbench.ts`): `AgentSessionNotFoundError`, `AgentSessionClosedError`, `AgentSessionBusyError`, `AgentCredentialMissingError`, `WorkbenchNotDriverError` — each extends `AppError` with a stable code (`AGENT_SESSION_NOT_FOUND`, `AGENT_SESSION_CLOSED`, `AGENT_SESSION_BUSY`, `AGENT_CREDENTIAL_MISSING`, `WORKBENCH_NOT_DRIVER`). The daemon's `03` error response and `06c`'s composer both key off these codes. Only `AgentSessionNotFoundError` is thrown by `06a`'s own services; the other four are contract codes consumed by `06b`/`06c`. Note `AGENT_CREDENTIAL_MISSING` is deliberately distinct from the already-shipped `AgentCredentialNotFoundError` (`AGENT_CREDENTIAL_NOT_FOUND`, the save/find code): this one is the session-time / composer signal.

---

## Two shared pure helpers (`src/lib/helpers/workbench/`)

Both are used by the server here **and** by the browser in `06c`, so they land in this PR with unit tests in `tests/unit/`:

- `derive-session-title.ts` — `(promptText) → string`: first non-empty line, markdown/fences stripped, whitespace collapsed, cut on a word boundary at `WORKBENCH_SESSION_TITLE_MAX_CHARS` with an ellipsis; empty → `WORKBENCH_DEFAULT_SESSION_TITLE`. Runs server-side in `record-agent-transcript` and optimistically in the browser.
- `truncate-tool-output.ts` — `(text) → TruncatedText`: head/tail split keeping `WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS`, `omittedChars` count, pass-through under the limit. (The daemon in `06b` truncates before the wire; this helper is the shared implementation.)

---

## Server services (`src/server/services/workbench/`)

Framework-agnostic (no `getUser`, no Zod, no `server-only`), throw typed errors, take an input object with a DI `database`.

- **`helpers.ts` → `findAgentSessionForCandidate`**: session → assessment → `findAssessmentForCandidate`. Returns the session row or `null`. The ownership primitive every loader/action reuses.
- **`create-agent-session.ts` → `createAgentSession({ userId, assessmentId, worktreeId, database })`**: checks ownership via `findAssessmentForCandidate`, plus `status === in_progress`, `environment === workbench`, and an active worktree of that assessment; inserts the row with `provider = claude_code`, `status = idle`, `title = WORKBENCH_DEFAULT_SESSION_TITLE`; returns `AgentSessionView`. The server owns the record before the daemon hears of it.
- **`close-agent-session.ts` → `closeAgentSession({ userId, agentSessionId, database })`**: sets `closed` + `closedAt`. Closed is terminal.
- **`list-agent-sessions.ts` → `listAgentSessions({ assessmentId, database })`**: all non-closed sessions of the assessment, for the page loader and `/bootstrap`. No `userId` / ownership check: `/bootstrap` is sandbox-authed with no user in scope, and both callers already authorize the assessment upstream (bootstrap via the sandbox bearer token, the RSC loader via the workbench access gate). This mirrors `loadDaemonBootstrap`'s own auth-free-by-design contract.
- **`record-agent-transcript.ts` → `recordAgentTranscript({ sandboxAssessmentId, entries, database })`**, called from the Hono `/telemetry` route after `recordSessionEvents`, all in one `database.transaction`, idempotent end to end:
  1. **Scope** — keep only entries whose `agentSessionId` belongs to the authenticated sandbox's assessment (one `inArray`); drop + count foreign/unknown ids, never throw.
  2. **Insert** — `insert … onConflictDoNothing({ target: [agentSessionId, ordinal] }).returning()`; only inserted rows come back.
  3. **Rollups from inserted rows only** — `turnCount += count(turn_result)`; `inputTokens`/`outputTokens`/`reportedCostNanoUsd += sums`; `lastMessageAt = greatest(...)`; `providerSessionId` = highest-ordinal `turn_result`'s value when newer.
  4. **Status** — derived from the highest-ordinal status-bearing row *in the table*, not the batch (`user_prompt`→running; `turn_result`→idle/interrupted/errored by outcome; `system_note sandbox_recreated`→interrupted). A `closed` session is never reopened.
  5. **Title** — when the inserted rows contain the session's first-ever `user_prompt`, `title = deriveSessionTitle(text)`.
- **`load-agent-transcript.ts` → `loadAgentTranscript({ userId, agentSessionId, beforeOrdinal, database })`**: ownership via `findAgentSessionForCandidate`; pages backwards newest-first `WORKBENCH_TRANSCRIPT_PAGE_SIZE` rows; returns `AgentTranscriptPage`.
- **`interrupt-orphaned-agent-sessions.ts` → `interruptOrphanedAgentSessions({ assessmentId, database })`**: every non-closed session → `interrupted`, `providerSessionId = null`, and a `system_note { sandbox_recreated }` row appended at `max(ordinal) + 1`. Writes run directly on the passed `database` (the caller composes; the service opens no transaction of its own). It must run **before `provider.create()`** on the recreate paths, because the daemon calls `/bootstrap` the instant it boots *inside* `provider.create()`, and the note must already be counted in `nextOrdinal` by then. See the two call sites below.

**Relax the ingest gate** in `record-session-events.ts`: replace the `event.agentSessionId === null` survivor filter with a scope check that admits agent events whose `agentSessionId` belongs to the authenticated assessment (reuse the same `inArray` scoping as `recordAgentTranscript`), still rejecting foreign ids into `rejectedCount`.

---

## Routes & actions

- **`server/routes/workbench-daemon.ts`**: `/telemetry` also records `transcript`. Today this route calls `recordSessionEvents` with the default `db` (no transaction); to make ingest atomic end-to-end, the **route** now opens `db.transaction(async (tx) => { const result = await recordSessionEvents({ …, database: tx }); await recordAgentTranscript({ sandboxAssessmentId, entries: batch.transcript, database: tx }); return result; })`. `/bootstrap` response gains `agentSessions` (from `listAgentSessions({ assessmentId })` shaped to `AgentSessionBootstrap`). `04` owns the batching policy; `06` adds one rule: **a `turn_result` flushes the batch immediately** (implemented in `06b`'s forwarder, contract-noted here).
- **`src/server/services/workbench/open-workbench.ts`**: provider work runs *outside* the claim transaction, so the interrupt lands in **two** places, each before `provider.create()` runs: (1) inside the claim transaction, in the `if (plan === RecreateStale && liveSandbox)` block after `markSandboxFailed` (`database: transaction`) — because `Create` and `RecreateStale` collapse into one switch arm afterward and can no longer be told apart; and (2) inside `replaceGoneSandbox`, right after `markSandboxTerminated` and before `startSandbox` (plain sequential `await`, matching that function's non-transactional style). The first-ever `Create` plan orphans nothing and is correctly skipped.
- **`src/app/dashboard/actions.ts`** (via `createAuthenticatedAction` from `@/server/action-helpers`): `createAgentSession` (`createAgentSessionSchema`), `closeAgentSession` (`closeAgentSessionSchema`), `loadAgentTranscriptPage` (`loadAgentTranscriptPageSchema`). Each delegates to its service and returns the view/page.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | two tables, two enums, FK on `assessment_session_event.agentSessionId` |
| `src/server/db/types.ts` | `AssessmentAgentSession`, `AssessmentAgentMessage` |
| `src/lib/enums/workbench.ts` | `AgentSessionStatus`, `AgentMessageRole`, `AgentStreamEventKind`, `AgentTranscriptEntryKind`, `AgentTurnOutcome`, `AgentSystemNoteKind`, `AgentServerFrameKind`, `AgentClientFrameKind` |
| `src/lib/schemas.ts` | stream/transcript/detail schemas, agent frame arms, `claimDriver`, bootstrap + telemetry-batch extensions, three action schemas |
| `src/lib/types/workbench.ts` | `AgentSessionView` (server), `AgentTranscriptPage`, `AgentSessionBootstrap` |
| `src/lib/constants/workbench.ts` | the eight constants above |
| `src/lib/errors/workbench.ts` | five error classes |
| `src/lib/helpers/workbench/derive-session-title.ts`, `truncate-tool-output.ts` | **new**, pure, tested |
| `src/server/services/workbench/{create,close,list}-agent-session*.ts`, `record-agent-transcript.ts`, `load-agent-transcript.ts`, `interrupt-orphaned-agent-sessions.ts` | **new** |
| `src/server/services/workbench/helpers.ts` | `findAgentSessionForCandidate` |
| `src/server/services/workbench/record-session-events.ts` | relax the agentSessionId gate |
| `src/server/services/workbench/open-workbench.ts` | recreate branch calls `interruptOrphanedAgentSessions` |
| `server/routes/workbench-daemon.ts` | `/telemetry` records `transcript`; `/bootstrap` gains `agentSessions` |
| `src/app/dashboard/actions.ts` | three actions |
| `tests/unit/workbench/` | `derive-session-title`, `truncate-tool-output` |

---

## Verification

1. `bun run check` passes. `db:generate` emits two tables, two enums, and the FK on `assessment_session_event.agent_session_id`.
2. Unit tests: `derive-session-title` (first line, markdown stripped, word-boundary cut, empty→default) and `truncate-tool-output` (head/tail split, `omittedChars`, pass-through) cover their edge cases.
3. A scripted integration check (or a focused service test): `createAgentSession` inserts a row owned by the candidate; a hand-built telemetry batch with `transcript` entries for that session inserts rows, and **replaying the same batch changes no rollup column** (idempotent); a batch with a foreign `agentSessionId` is dropped, not thrown. `loadAgentTranscript` pages newest-first and enforces ownership.
4. `interruptOrphanedAgentSessions` sets non-closed sessions to `interrupted` with `providerSessionId = null` and appends the `sandbox_recreated` note at `max(ordinal)+1`.
5. Grep confirms the agent frame arms and `claimDriver` are present in the schemas so `06b`/`06c` can consume them.

## Open questions carried to 06b/06c

- **Where daemon tests run** — decided series-wide: `bun test` in `sandbox-daemon/` (`06b`). No effect here.
- **`AgentSessionView` name collision** — the server-facing view and `06c`'s chat-render view differ; name them so they don't clash (e.g. keep the render one in `06c`).
