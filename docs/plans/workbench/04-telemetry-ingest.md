# 04 — Telemetry ingest

## Goal

Give the workbench a single, append-only record of behavior: one table, one event-kind enum that already names every fact the series will ever emit, two ingest edges (browser → Next, daemon → Hono) that funnel into one service, and the browser layer that produces the first events — heartbeats, visibility, idle, pane toggles — through pure, tested state machines rather than timers bolted onto components. The server's own sandbox transitions (`02`) and the daemon's boot, terminal commands, and pushes are wired here too.

After this PR nothing *reads* the table except the verification queries. `09` rolls it up. Everything between (`05`–`08`) only wires emitters for kinds this PR already declared.

## Depends on

- `03` — the daemon (`sandbox-daemon/`, including its `hono-client/` and the empty `telemetry/` module this PR fills), `server/routes/workbench-daemon.ts` and `server/middleware/sandbox-auth.ts`, the shell hook and git hook with their IPC into the daemon, `assessment_worktree`, and the minimal `workbench-store`.
- `02` — `assessment_sandbox`, `assessment.environment`, `openWorkbench`, the `workbench-pause-idle-sandboxes` cron, the `terminate-sandbox` step in `workers/workflows/assessments/freeze-repository.ts`, and the workbench layout the provider mounts in.
- Existing: `findAssessmentForCandidate` in `src/server/services/assessments/helpers.ts` (ownership), `AssessmentNotFoundError` in `src/lib/errors/assessments.ts`, the `RateLimiterRedis` + `RateLimiterMemory` insurance pattern in `src/app/api/search/stream/route.ts`, and `onConflictDoNothing` ingestion as in `src/server/services/webhooks/record-delivery.ts`.

---

## Deviations from this doc, as built

`04` ships as two PRs. **`04a`** is the table, both enums, all thirty payload schemas, the ingest service, both edges, the server's lifecycle events, and the daemon forwarder with its terminal, push and boot events. **`04b`** is the browser layer: the emitter, the idle machine, and the `data-telemetry-surface` roots. The dwell machine and `useDwellTelemetry` move to **`08`**, the only PR that mounts them. The provider's context and `useTelemetry` move to **`06`**, whose `tab_switched` is the first event a pane has to report itself (see §9). Everything else below is otherwise as written.

### 1. One queue reducer, shared by the browser and the daemon

The daemon forwarder and the browser queue are the same algorithm: batch, one send in flight, back off, retry, drop, stop. So `reduce-telemetry-queue.ts` is parameterized by a `TelemetryQueueConfig` (`flushEventCount`, `flushIntervalMs`, `maxEvents`, `maxBatchEvents`, and `beaconMaxBytes`, which is null for the daemon). `create-telemetry-queue.ts` is its imperative shell, with an injected `TelemetryTransport` and no reference to `fetch` or `navigator`, so the daemon bundles it too.

The actions are `Enqueued`, `Ticked`, `SendSettled`, `FlushRequested` and `PageUnloading`:
- `SendSettled` carries a classified `TelemetrySendOutcome` (`accepted`, `retry`, `drop`, `stop`) and the jitter value, so the reducer stays pure. A 401 stops the queue and discards everything; a 400, 404 or 413 drops that one batch.
- `PageHidden` is `FlushRequested` with `TelemetrySendMode.Keepalive`.

Batch ids come from a counter. `track(draft, occurredAt?)` takes an optional time, because idle and terminal events happened at a time other than now.

The browser's flush and beacon constants land in `04b` with their only caller.

### 2. The daemon's `telemetry/` module did not exist, and IPC had no subscribers

`03a` never committed an empty `telemetry/`, and `POST /events` read the body and dropped it. It now parses with `daemonIpcEventSchema`: a 400 if invalid, otherwise a 204 after handing the event to an injected `onIpcEvent`, which only queues. The consumers are `telemetry/ipc-event-handler.ts` and `telemetry/read-branch-push-draft.ts`, not `terminal-command-events.ts` and `branch-push-events.ts`. The pure halves are in `src/lib/helpers/workbench/` and have tests: `to-terminal-command-draft`, `read-push-reflog-entry` and `to-branch-push-draft`.

### 3. The git hook fires on fetch and pull, so a push is confirmed from the reflog

The hook reports `{ ref, oldSha, newSha }` for every move of `refs/remotes/origin/*`, including `git fetch`, `git pull`, and the daemon's own `fetch --prune` on restart. The daemon reads `git reflog show --format=%H%x00%gs <ref>` and emits only when the newest entry for `newSha` has the subject `update by push`. `previousRemoteSha` is the next-older reflog entry, or null, and never the hook's `oldSha`: the guess that `oldSha` is all zeros on push is still unverified. `pushedShas` comes from:
- `git rev-list newSha ^previous` for an existing branch;
- `git rev-list newSha --not --exclude=origin/<branch> --remotes=origin` for a new branch, so baseline history stays out.

### 4. Server events are written inside the `markSandbox*` helpers

The helpers ran outside any transaction, and every call site ignored the returned row. Now each of `markSandboxRunning`, `markSandboxPaused` and `markSandboxTerminated` opens a transaction, a savepoint when handed one, and writes its event only when its guarded update returned a row. Every emitting transition is therefore atomic and recorded once. `pause-sandbox.ts` and `terminate-sandbox.ts` needed no change.

`markSandboxRunning` now takes an `expectedStatus` rather than guarding on any live status, so two tabs resuming at once cannot both write `sandbox_resumed`. `markSandboxFailed` still emits nothing.

### 5. `sandbox_resumed.pausedMs` is nullable

The Verify path resumes a row that is `running` in the database but that E2B auto-paused (`onTimeout: "pause"`). `pausedAt` is null there, so `pausedMs` is `int | null`, and `resumeSandbox` expects the row's current status rather than `paused`. `sandbox_created.replacedSandboxId` is threaded in from `replaceGoneSandbox`.

### 6. `panel_toggled.panel` reuses `WorkbenchPane`

There is no `WorkbenchPanel`: `02` shipped `WorkbenchPane` (`worktree_rail`, `terminal`, `diff_panel`), and the payload accepts its two non-terminal values. The `paneLayout` slice already exists, and panes toggle by conditional render rather than `react-resizable-panels` callbacks, so `04b` subscribes to the slice with no store change.

### 7. A NUL and well-formedness guard on every payload string

Postgres `jsonb` refuses U+0000 and unpaired surrogates, so one forged `path` or `command` would fail the whole multi-row insert with a 500, and the daemon would retry it forever. Every payload string rejects both, and `path` also rejects a leading `/` or a `..` segment. The terminal draft strips NUL before redacting. Payload schemas stay inline in `sessionEventInputSchema` and are not exported; `SessionEventInput` and `SessionEventDraft` are the public types.

### 8. Smaller corrections

- `readRuntimeStatus` is `readRuntimeState`.
- There is no `closed` assessment status. The ingest window is open while `in_progress`, and for fifteen minutes after `max(submittedAt, closedAt)`. That rule lives in the tested `is-telemetry-ingest-open.ts`.
- The daemon's Hono client retried and threw on 429. `postTelemetry` makes one attempt, reads the status before any body, and throws only when nothing answered.
- The daemon edge has a 2 MiB `bodyLimit` and a per-sandbox in-memory rate limit, both file-local like `HEARTBEAT_BODY_LIMIT_BYTES`.
- `sandbox_booted` is emitted after `runBootstrap` returns, with `bootMs` measured from process start. The daemon's first signal handling drains the forwarder on `SIGTERM` or `SIGINT`.
- Nothing supervises the daemon, so a new `sandbox_booted` means a create or recreate, not an automatic restart.

### 9. `04b`: an emitter, not a provider

Every `04b` event comes from the DOM, a timer or the store, so nothing in a pane calls `track` yet, and a context with no consumers would be dead code. `workbench-telemetry.tsx` is therefore `WorkbenchTelemetry`, which renders `null` beside the header. `06` renames it `WorkbenchTelemetryProvider`, exposes `track` through context, and adds `src/hooks/use-telemetry.ts` as described below.

- The queue gained `flushKeepalive` (`FlushRequested` with `Keepalive`) and `unload` (`PageUnloading`). The reducer already handled both. `unload` does not stop the queue, so a page restored from the back-forward cache keeps sending.
- The transport is its own helper, `create-browser-telemetry-transport.ts`. It sends a `text/plain` body through `fetch` or `sendBeacon`, so neither needs a preflight. The body type is `BrowserTelemetryBatch`, inferred from the edge's schema.
- `data-telemetry-surface` sits on the agent, terminal and diff `ResizablePanel`s, so it covers both the Preparing and Ready states of each drawer. There is no editor surface until `08` adds the pane.
- The component unmounts with a keepalive flush, then disposes the queue. `dispose` is what stops the queue's tick interval, which would otherwise leak on a strict-mode double mount.
- A temporary org page, `/org/[orgSlug]/assessments/[assessmentId]/events`, lists one workbench's raw rows, newest first, with split counts by source and kind that filter the table. `AssessmentBusinessDetail` gained `environment` so the detail page links to it only for workbench assessments. `09`'s rollups replace the page. Deleting it means removing `events/`, `list-business-session-events.ts`, `sessionEventLogSearchParamsSchema`, the `AssessmentView` param and the link.

---

## Principles

- **One row per fact, never updated.** No row is edited after insert; corrections are new events. The table has `receivedAt` and no `updatedAt`, like `webhook_delivery`.
- **The emitter names the event; the edge names the source.** An event carries a `clientEventId` generated where the fact happened, so every retry, beacon, and replay is idempotent through the `(assessmentId, clientEventId)` unique index. `source` is never in the input — the edge that received the event stamps it, and a kind posted through the wrong edge is rejected.
- **Emitters are ours; inputs are still hostile.** The browser is the candidate's, and the daemon lives in the candidate's sandbox. Both edges validate everything, bound everything, and treat the result as signal, not proof (see Integrity).
- **Drop the bad event, keep the batch.** A malformed or unauthorized event is counted and dropped; its fifty neighbours still land. Version skew between a freshly deployed server and a daemon baked into an older template must degrade to "one kind missing," never "all telemetry lost."
- **No keystroke content, ever.** Counts and durations only. The terminal command line is the single deliberate exception: it is captured by the shell hook after the command runs, secret-shaped substrings are redacted first, and disclosure V2 names it.

---

## The event taxonomy

`AssessmentSessionEventKind` and `SessionEventSource` in `src/lib/enums/workbench.ts`, mirrored by `assessment_session_event_kind` and `session_event_source` pgEnums. All thirty kinds ship now so that `05`–`08` add emitters without a migration.

```ts
/** Every behavioral fact the workbench records, by the PR that wires its emitter. */
export enum AssessmentSessionEventKind {
  // server (04, retro-wired into 02)
  SandboxCreated = "sandbox_created",
  SandboxResumed = "sandbox_resumed",
  SandboxPaused = "sandbox_paused",
  SandboxTerminated = "sandbox_terminated",
  // daemon
  SandboxBooted = "sandbox_booted", // 04
  TerminalCommandExecuted = "terminal_command_executed", // 04
  BranchPushed = "branch_pushed", // 04
  AgentCredentialConnected = "agent_credential_connected", // 05
  AgentSessionStarted = "agent_session_started", // 06
  AgentSessionClosed = "agent_session_closed", // 06
  PromptSubmitted = "prompt_submitted", // 06
  AgentTurnCompleted = "agent_turn_completed", // 06
  AgentTurnInterrupted = "agent_turn_interrupted", // 06
  AgentTurnFailed = "agent_turn_failed", // 06
  AgentToolUsed = "agent_tool_used", // 06
  WorktreeCreated = "worktree_created", // 07
  WorktreeDeleted = "worktree_deleted", // 07
  FileSaved = "file_saved", // 08
  // browser
  WorkbenchOpened = "workbench_opened", // 04
  WorkbenchHeartbeat = "workbench_heartbeat", // 04
  VisibilityChanged = "visibility_changed", // 04
  IdleStarted = "idle_started", // 04
  IdleEnded = "idle_ended", // 04
  PanelToggled = "panel_toggled", // 04
  TerminalToggled = "terminal_toggled", // 04
  TabSwitched = "tab_switched", // 06
  WorktreeSwitched = "worktree_switched", // 07
  FileOpened = "file_opened", // 08
  DiffPanelDwell = "diff_panel_dwell", // 08
  DiffFileViewed = "diff_file_viewed", // 08
}

/** Which ingest edge an event arrived through; stamped by the edge, never sent. */
export enum SessionEventSource {
  Browser = "browser",
  Daemon = "daemon",
  Server = "server",
}
```

(The inline PR comments above are for this doc; the shipped enum keeps only the three source-group comments.)

### Envelope columns and payloads

Every event carries `clientEventId`, `occurredAt`, `worktreeId`, `agentSessionId`, `kind`, `payload`. The envelope `worktreeId` is the *only* home for a worktree reference — where the contract lists `worktreeId` inside a payload (`terminal_command_executed`, `diff_panel_dwell`), this doc moves it to the envelope and makes it required for that kind, so there are never two sources of truth for the same fact. Column "WT" says whether `worktreeId` is required (R), optional (O), or must be null (–); "AS" says the same for `agentSessionId`.

| Kind | Src | WT | AS | Payload | Wired |
|---|---|---|---|---|---|
| `sandbox_created` | server | – | – | `{ provider: SandboxProviderKind, replacedSandboxId: string \| null }` | 04 |
| `sandbox_resumed` | server | – | – | `{ pausedMs: int }` | 04 |
| `sandbox_paused` | server | – | – | `{ idleMs: int }` | 04 |
| `sandbox_terminated` | server | – | – | `{ reason: SandboxTerminationReason }` | 04 |
| `sandbox_booted` | daemon | – | – | `{ daemonVersion: string, bootMs: int, stage: WorkbenchBootstrapStage }` (`ready` or `failed`) | 04 |
| `terminal_command_executed` | daemon | R | – | `{ command: string, commandTruncated: bool, exitCode: int \| null, durationMs: int }` | 04 |
| `branch_pushed` | daemon | R | – | `{ branch, headSha, previousRemoteSha: string \| null, pushedShas: string[], shasTruncated: bool }` | 04 |
| `agent_credential_connected` | daemon | – | – | `{ provider: AgentProviderKind }` | 05 |
| `agent_session_started` | daemon | R | R | `{ provider: AgentProviderKind, resumed: bool }` | 06 |
| `agent_session_closed` | daemon | R | R | `{ turnCount: int }` | 06 |
| `prompt_submitted` | daemon | R | R | `{ text, textTruncated: bool, charCount, wordCount, composeMs, pastedCharCount }` (ints) | 06 |
| `agent_turn_completed` | daemon | R | R | `{ durationMs, msToFirstToken: int \| null, inputTokens, outputTokens, reportedCostNanoUsd: int \| null, toolUseCount }` | 06 |
| `agent_turn_interrupted` | daemon | R | R | `{ durationMs }` | 06 |
| `agent_turn_failed` | daemon | R | R | `{ errorKind: AgentTurnErrorKind, durationMs }` | 06 |
| `agent_tool_used` | daemon | R | R | `{ toolName, toolKind: WorkbenchToolKind, path: string \| null, durationMs, isError: bool }` | 06 |
| `worktree_created` | daemon | R | – | `{ slug, branchName, createdFromSha }` | 07 |
| `worktree_deleted` | daemon | R | – | `{ slug, branchName }` | 07 |
| `file_saved` | daemon | R | – | `{ path, linesAdded, linesRemoved }` | 08 |
| `workbench_opened` | browser | O | – | `{ viewportWidth, viewportHeight }` | 04 |
| `workbench_heartbeat` | browser | O | – | `{ visible: bool, focused: bool, activeSurface: TelemetrySurface \| null }` | 04 |
| `visibility_changed` | browser | O | – | `{ visible: bool }` | 04 |
| `idle_started` | browser | O | – | `{ thresholdMs }` | 04 |
| `idle_ended` | browser | O | – | `{ idleMs }` | 04 |
| `panel_toggled` | browser | O | – | `{ panel: WorkbenchPanel, open: bool }` | 04 |
| `terminal_toggled` | browser | O | – | `{ open: bool }` | 04 |
| `tab_switched` | browser | R | O | `{ tabKind: WorkbenchTabKind }` | 06 |
| `worktree_switched` | browser | R | – | `{}` (the envelope names the worktree switched *to*; the previous one is the prior event's) | 07 |
| `file_opened` | browser | R | – | `{ path }` | 08 |
| `diff_panel_dwell` | browser | R | – | `{ ms, startedAfter: DiffRefreshReason \| null }` | 08 |
| `diff_file_viewed` | browser | R | – | `{ path, ms }` | 08 |

New TS-only enums this PR adds to `src/lib/enums/workbench.ts` (payload values, so no pgEnum): `WorkbenchPanel` (`worktree_rail`, `diff_panel`) and `AgentTurnErrorKind` (`credential_invalid`, `rate_limited`, `turn_limit`, `provider_crashed`, `execution_error`, `unknown`) — the latter owned here and consumed by `06`, which adds no values. `SandboxTerminationReason` (`assessment_frozen`, `assessment_closed`, `provider_gone`) is declared by `02` (it ships first and needs it for its terminate paths); `04` reuses it. `05` relies on `AgentTurnErrorKind.credential_invalid` meaning "the credential is bad".

Bounds, all from `src/lib/constants/workbench.ts`: every `*Ms` field is a non-negative int ≤ `WORKBENCH_TELEMETRY_MAX_DURATION_MS` (24 h); counts are non-negative ints; `path` ≤ `WORKBENCH_FILE_PATH_MAX_CHARS` (1,024) and relative to the worktree root; `command` ≤ `WORKBENCH_TERMINAL_COMMAND_MAX_CHARS` (2,000); `text` ≤ `WORKBENCH_PROMPT_TEXT_MAX_CHARS` (32,000); `pushedShas` ≤ `WORKBENCH_BRANCH_PUSH_MAX_SHAS` (250), each a 40-hex SHA. Emitters truncate and set the `*Truncated` flag — the schema rejects oversize values rather than truncating, because silent server-side truncation would make `charCount` disagree with `text` without saying so.

### Schemas

All in `src/lib/schemas.ts`. One branch per kind, each declaring its own envelope requirements, composed into a discriminated union on `kind`:

```ts
const sessionEventEnvelopeSchema = z.object({
  clientEventId: z.uuid(),
  occurredAt: z.iso.datetime(),
});

const workbenchDurationMsSchema = z
  .number()
  .int()
  .nonnegative()
  .max(WORKBENCH_TELEMETRY_MAX_DURATION_MS);

/** A terminal command reported by the shell hook after it finished. */
export const terminalCommandExecutedPayloadSchema = z.object({
  command: z.string().max(WORKBENCH_TERMINAL_COMMAND_MAX_CHARS),
  commandTruncated: z.boolean(),
  exitCode: z.number().int().nullable(),
  durationMs: workbenchDurationMsSchema,
});

/** One behavioral fact as an emitter posts it; the edge adds source and receivedAt. */
export const sessionEventInputSchema = z.discriminatedUnion("kind", [
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.TerminalCommandExecuted),
    worktreeId: z.string().min(1),
    agentSessionId: z.null(),
    payload: terminalCommandExecutedPayloadSchema,
  }),
  // ...one branch per kind, as tabled above
]);

/** A batch from the workbench page, sent by fetch or sendBeacon. */
export const browserTelemetryBatchSchema = z.object({
  assessmentId: z.string().min(1),
  sentAt: z.iso.datetime(),
  events: z.array(z.unknown()).max(WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS),
});

/** A batch from the sandbox daemon; 06 adds `transcript`. */
export const daemonTelemetryBatchSchema = z.object({
  sentAt: z.iso.datetime(),
  events: z.array(z.unknown()).max(WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS),
});

export type SessionEventInput = z.infer<typeof sessionEventInputSchema>;
export type SessionEventPayload = SessionEventInput["payload"];
```

The batch schemas deliberately type `events` as `unknown[]`. Per-event parsing happens in the pure helper `src/lib/helpers/workbench/partition-session-events.ts`, which runs `sessionEventInputSchema.safeParse` on each element and returns `{ events: SessionEventInput[], rejectedCount }` — the "drop the event, keep the batch" rule in one tested place both edges share. Each kind's payload schema is exported so emitters (`05`–`08`, the daemon) build payloads against it.

`SessionEventDraft` in `src/lib/types/workbench.ts` is `SessionEventInput` without `clientEventId`/`occurredAt`, written as a distributive `Omit` so the `kind`↔`payload` pairing stays checked at every `track()` call.

### `agentSessionId`: plain text now, reference in 06

The column ships as nullable `text` with no foreign key; `06` adds `.references(() => assessmentAgentSession.id, { onDelete: "set null" })` when its table exists. Until then `recordSessionEvents` drops any event whose `agentSessionId` is non-null — no emitter sends one before `06`, and nothing can validate one. That guarantee is what makes `06`'s migration safe: adding the constraint over a column that is null in every row cannot fail on orphans. `06` replaces the drop with a membership check against `assessment_agent_session` (same shape as the worktree check below). Omitting the column and letting `06` add it was the alternative; it would work, but shipping it now keeps the full envelope stable from the first row and lets `09`'s queries be written once.

### Which edge may post which kind

`SESSION_EVENT_SOURCES_BY_KIND: Record<AssessmentSessionEventKind, SessionEventSource>` in `src/lib/constants/workbench.ts` — exhaustive, so adding a kind forces a decision about who may emit it. The service drops any event whose kind maps to a different source than the edge's. This is what stops a browser from posting `branch_pushed` or `prompt_submitted`, and a daemon from posting `sandbox_terminated`. Server kinds are never accepted from either edge.

---

## The ingest service

`src/server/services/workbench/record-session-events.ts` exports `recordSessionEvents`. Framework-agnostic: no Zod, no `getUser()`; the edges hand it parsed events and an emitter identity.

```ts
type SessionEventEmitter =
  | { source: SessionEventSource.Browser; userId: string; assessmentId: string }
  | {
      source: SessionEventSource.Daemon;
      sandboxId: string;
      assessmentId: string;
    };

type RecordSessionEventsInput = {
  emitter: SessionEventEmitter;
  events: SessionEventInput[];
  /** The emitter's clock when it sent the batch, for skew correction. */
  sentAt: Date;
  receivedAt: Date;
  /** Events the edge already rejected at parse time, folded into the result. */
  preRejectedCount: number;
  database?: DbOrTransaction;
};

/** Counts only; the daemon logs them, the browser ignores them. */
type SessionEventIngestResult = {
  acceptedCount: number;
  duplicateCount: number;
  rejectedCount: number;
};
```

`SessionEventIngestResult` lives in `src/lib/types/workbench.ts` because the daemon reads it.

```text
recordSessionEvents(input)
  1. resolve the assessment
       browser: findAssessmentForCandidate({ userId, assessmentId })   // the join IS the authorization
       daemon:  assessment by id (sandbox-auth already tied sandboxId → assessmentId)
     null, or environment ≠ workbench              → throw AssessmentNotFoundError (edge: 404)
  2. ingest window
       status = in_progress                        → open
       submitted/cancelled/expired and receivedAt ≤ max(submittedAt, closedAt) + WORKBENCH_TELEMETRY_LATE_GRACE_MS
                                                   → open (the final beacon and last daemon flush)
       otherwise                                   → every event rejected; return counts (not an error)
  3. per event, drop (rejectedCount++) when
       SESSION_EVENT_SOURCES_BY_KIND[kind] ≠ emitter.source
       JSON length of payload > WORKBENCH_TELEMETRY_MAX_PAYLOAD_CHARS
       agentSessionId ≠ null                       (until 06)
       worktreeId ∉ this assessment's worktrees    (one query: ids IN batch's distinct worktreeIds
                                                    AND assessmentId = X; deleted worktrees still count)
  4. correct the clock (pure helper correct-event-occurred-at.ts)
       skewMs = receivedAt − sentAt
       |skewMs| ≥ WORKBENCH_TELEMETRY_SKEW_CORRECTION_MIN_MS → shift every occurredAt by skewMs
       then clamp into [assessment.acceptedAt, receivedAt]
  5. insert all survivors in one statement
       values: assessmentId, sandboxId (daemon only), worktreeId, agentSessionId, kind,
               source = emitter.source, payload, clientEventId, occurredAt, receivedAt
       .onConflictDoNothing({ target: [assessmentId, clientEventId] }).returning({ id })
  6. return { acceptedCount: inserted, duplicateCount: survivors − inserted, rejectedCount }
```

Why each step is shaped this way:

- **Authorization lives in the service**, not the route, so both edges share one rule and the rule is testable. A candidate asking about someone else's assessment, an assessment that does not exist, and a local-mode assessment all produce the same `AssessmentNotFoundError` → 404. That is the `search/stream` posture ("a non-member gets the same 404 as a workspace that does not exist"). `findAssessmentForCandidate` is imported across domains from `src/server/services/assessments/helpers.ts`; it is the existing, documented ownership join and duplicating it would be worse.
- **The late-grace window** exists because the two most valuable flushes happen *after* the candidate presses Submit: the `pagehide` beacon as they leave, and the daemon's last batch before `terminate-sandbox` kills it. Fifteen minutes (`WORKBENCH_TELEMETRY_LATE_GRACE_MS`) covers both without letting a stale tab write into a closed assessment for days. Closed-window batches return 200 with everything rejected, so emitters stop retrying instead of looping on a 4xx.
- **Skew correction over clamping.** The daemon's clock is E2B's and trustworthy; the browser's is the candidate's laptop and can be minutes off. Stamping `sentAt` on every send lets the server translate the whole batch onto its own clock while preserving intra-batch order — a clamp alone would pile every skewed event onto `receivedAt` and destroy the ordering `09` depends on. Below two seconds the offset is indistinguishable from network latency and is ignored. The lower clamp is `acceptedAt` (non-null for any assessment that could have a workbench); nothing legitimately happened before it.
- **Past events are legitimate.** A daemon paused mid-backlog resumes days later with its memory intact and flushes events whose `occurredAt` is days old. No "max age" rule; the window check is on `receivedAt`, the clamp on `acceptedAt`.
- **One multi-row insert**, not a transaction of single inserts. `WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS` (200) × 10 columns stays far inside Postgres's parameter limit, and `.returning()` gives the duplicate count for free.

### Seams for 06 and 09

- **06 (transcript).** `POST /api/workbench/daemon/telemetry` parses `daemonTelemetryBatchSchema`; `06` adds `transcript: z.array(agentTranscriptEntryInputSchema)` to it and calls `recordAgentTranscript` beside `recordSessionEvents` in the same handler. `recordSessionEvents` takes `database` so `06` can wrap both in one transaction if it wants turn events and transcript rows to land together. `06` also swaps step 3's `agentSessionId` drop for a membership check.
- **09 (rollup trigger).** `09` adds exactly one statement at the end of `recordSessionEvents`: when `acceptedCount > 0`, `inngest.send` `INNGEST_EVENT_WORKBENCH_METRICS_ROLLUP` with `{ assessmentId }`, debounced per assessment in `workbench-rollup-metrics`. Services already send from inside (`src/server/services/assessments/submit-assessment.ts`), so the trigger sits beside the write rather than being duplicated in two edges. `04` ships no Inngest event and no dead hook.

### Server-emitted events

`src/server/services/workbench/record-server-session-event.ts` exports `recordServerSessionEvent({ assessmentId, sandboxId, kind, payload, database })`. It bypasses the edge rules (source map, window, skew): the server is its own clock and its own authority. `clientEventId` is a server-side `crypto.randomUUID()`; idempotency comes from the rule that **the event is written in the same transaction as the guarded status update that makes it true, and only when that update returned a row** — a retried Inngest step whose update already committed matches no row and writes no event.

| Kind | Emitted by (02's code) | At |
|---|---|---|
| `sandbox_created` | `openWorkbench`'s create path | the `creating → running` update after `provider.create()` and daemon start; `replacedSandboxId` set when the previous row was just marked `terminated` as gone |
| `sandbox_resumed` | `openWorkbench`'s resume path | the `paused → running` update; `pausedMs = now − pausedAt` |
| `sandbox_paused` | the `workbench-pause-idle-sandboxes` cron's pause activity | the `running → paused` update; `idleMs = now − lastActiveAt` |
| `sandbox_terminated` | the `terminate-sandbox` step in `freeze-repository.ts` (`assessment_frozen`); the cron's terminal-status sweep (`assessment_closed`); `openWorkbench` when `readRuntimeStatus` says `gone` (`provider_gone`) | the `→ terminated` update |

A failed create (`→ failed`) emits nothing: there was never a sandbox to have behavior in, and `failureReason` on the row already records it.

---

## The two edges

### Browser: `src/app/api/workbench/telemetry/route.ts`

A Next route handler, not Hono, for the reason `src/app/api/search/stream/route.ts` gives: the Better Auth cookie is host-scoped to the web app, and `sendBeacon` cannot attach a bearer header. `src/middleware.ts` does not gate `/api/*`, so the handler does its own check.

```text
POST /api/workbench/telemetry            (export const dynamic = "force-dynamic")
  getUser()                               → null: 401 { error: UNAUTHORIZED }
  content-length > WORKBENCH_TELEMETRY_MAX_BODY_BYTES (256 KiB)   → 413
  rate limit (key userId)                 → spent: 429; Redis down: insurance limiter decides
  body = await request.text(); JSON.parse → browserTelemetryBatchSchema.safeParse
                                          → fail: 400 { error: INVALID_TELEMETRY_BATCH }
  partitionSessionEvents(batch.events)
  recordSessionEvents({ emitter: { source: Browser, userId, assessmentId }, ... })
                                          → AssessmentNotFoundError: 404 { error: NOT_FOUND }
  200 { data: SessionEventIngestResult }
```

- **Body as text.** `navigator.sendBeacon(url, string)` sends `text/plain;charset=UTF-8` — the one content type that needs no preflight and keeps the beacon a "simple" request. The route reads `request.text()` and parses JSON regardless of `Content-Type`, so `fetch` and beacon share one path.
- **Rate limit.** `RateLimiterRedis` on `@/server/redis` with a `RateLimiterMemory` insurance limiter and the `RateLimiterRes` check that tells a spent budget from a Redis outage — copied from the search route, keyed by `userId`, `WORKBENCH_TELEMETRY_RATE_LIMIT` (120) per `WORKBENCH_TELEMETRY_RATE_LIMIT_WINDOW_SECONDS` (60). A normal page flushes at most six times a minute; 120 is headroom for reconnect bursts and multiple tabs, not a target.

### Daemon: `POST /api/workbench/daemon/telemetry`

Added to `server/routes/workbench-daemon.ts` (`03`), behind `sandbox-auth`.

```text
POST /api/workbench/daemon/telemetry     Authorization: Bearer <daemonToken>
  sandbox-auth                            → no live sandbox row: 401
  bodyLimit(WORKBENCH_DAEMON_TELEMETRY_MAX_BODY_BYTES = 2 MiB)   → 413
  rate limit (key sandboxId, in-memory)   → 429 with Retry-After
  zValidator("json", daemonTelemetryBatchSchema)                 → 400
  partitionSessionEvents → recordSessionEvents({ emitter: { source: Daemon, sandboxId, assessmentId } })
  200 { data: SessionEventIngestResult }
```

- The body cap is larger than the browser's because `06` adds transcripts (tool output truncated to `WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS`) and prompt text to the same request. Hono's `bodyLimit` middleware (`hono/body-limit`) — verify against the pinned `hono` 4.12.
- **The rate limiter is `RateLimiterMemory`, file-local to the route.** `src/server/redis.ts` begins with `import "server-only"`, which throws outside a React Server Component environment, so the Hono process cannot import it (the same reason the search route gives for living in Next). A per-process in-memory limit keyed by `sandboxId` is enough for an authenticated client we wrote: it exists to stop a candidate who extracted the daemon token from hammering the endpoint, not to meter a shared budget. `WORKBENCH_DAEMON_TELEMETRY_RATE_LIMIT` (120) per 60 s.
- `sandboxId` is taken from the authenticated sandbox row, never from the body.

---

## Daemon: the forwarder

`sandbox-daemon/telemetry/`:

| File | Role |
|---|---|
| `telemetry-forwarder.ts` | `createTelemetryForwarder({ honoClient, now })` → `{ emit(draft), flush(), stop() }`. Stamps `clientEventId` (`crypto.randomUUID()`) and `occurredAt` at `emit`, buffers, batches, retries. |
| `terminal-command-events.ts` | Subscribes to `03`'s shell-hook IPC and emits `terminal_command_executed`. |
| `branch-push-events.ts` | Subscribes to `03`'s git-hook IPC and emits `branch_pushed`. |

The rest of the daemon receives `emit` by injection; `05`–`08` call it the same way.

**Batching.** Flush when the buffer reaches `WORKBENCH_DAEMON_TELEMETRY_FLUSH_EVENT_COUNT` (50) or `WORKBENCH_DAEMON_TELEMETRY_FLUSH_INTERVAL_MS` (5 s) after the oldest unsent event, whichever first. One request in flight at a time; events emitted meanwhile wait for the next batch.

**Retry.** Network error, 5xx, or 429 → the same batch, byte-for-byte the same `clientEventId`s, retried with exponential backoff and jitter from `WORKBENCH_TELEMETRY_RETRY_BASE_MS` (1 s) to `WORKBENCH_TELEMETRY_RETRY_MAX_MS` (60 s), honoring `Retry-After`. Duplicates after an ambiguous failure (request landed, response lost) are absorbed by the unique index. 400/413 → the batch is logged and dropped (a poison batch must not wedge the queue). 401 → the sandbox row is no longer live; the forwarder stops for good.

**No disk spool.** The buffer is in memory, capped at `WORKBENCH_DAEMON_TELEMETRY_BUFFER_MAX_EVENTS` (5,000, drop-oldest with a logged count). The interruptions that actually happen are pause/resume, and E2B's pause snapshots process memory, so a paused backlog resumes intact. `stop()` flushes on `SIGTERM`/`SIGINT`. What memory-only loses is a daemon *crash* during a Hono outage — rare times rare — and a spool would add fsync discipline, compaction, and a candidate-writable file of events to the attack surface for it.

**What it does not forward.** Agent `Bash` tool calls are `agent_tool_used` (`06`), not terminal commands: the shell hook lives only in the interactive PTY shells `03` spawns, and the agent's subprocesses do not source it.

### `sandbox_booted`

Emitted once per daemon process start, when bootstrap reaches `ready` or `failed`: `{ daemonVersion, bootMs, stage }`, where `bootMs` runs from process start. E2B resume restores the process rather than restarting it, so `sandbox_booted` marks create, recreate-after-gone, and daemon restarts — exactly the moments `09` needs to explain gaps. Paired with the server's `sandbox_created`/`sandbox_resumed`, it separates "the platform made a sandbox" from "the sandbox became usable."

### `terminal_command_executed`

`03`'s shell hook reports `{ kind: "terminal_command", ptyId, commandBase64, exitCode, startedAt, endedAt }` over its IPC after each interactive command returns to the prompt. Two corrections from `03b` as built: the command arrives **base64-encoded**, because JSON-escaping arbitrary shell text in bash cannot be done safely (any control character or invalid UTF-8 costs the whole line), so the forwarder decodes before step 2; and `ptyId` **is** the `worktreeId`, so step 1 is an identity and needs no lookup table. `startedAt`/`endedAt` are epoch-millisecond numbers, not ISO strings.

1. decodes `commandBase64`, and reads `ptyId` as the `worktreeId` (one PTY per worktree, `03b` deviation 3);
2. runs `redactSecrets(command)` — `src/lib/helpers/workbench/redact-secrets.ts` replaces every match of `WORKBENCH_SECRET_PATTERNS` (Anthropic `sk-ant-` keys and OAuth tokens, GitHub `ghp_`/`gho_`/`ghs_`/`ghu_`/`github_pat_` tokens, `AKIA` AWS key ids, `Authorization: Bearer …`) with `[redacted]`. A candidate typing `export ANTHROPIC_API_KEY=sk-ant-…` would otherwise hand their own secret to the company; `05` reuses the same helper for its PTY scrubbing;
3. truncates to `WORKBENCH_TERMINAL_COMMAND_MAX_CHARS` with `commandTruncated`;
4. `durationMs = endedAt − startedAt`, `exitCode` null when the shell could not report one (killed by pause, signal).

The hook must never block the shell: a dead daemon means a dropped event, not a hung prompt (`03`'s IPC is fire-and-forget). A long-running command (a dev server) is reported when it ends; one still running at terminate is never reported. Commands are the command *line* only — never output.

### `branch_pushed`

`03` owns the hook and its IPC; this PR owns the event and requires one thing of the hook: **the event means the remote accepted the push.** If `03` chose `pre-push`, the daemon must confirm success (the remote-tracking ref moved, or `git ls-remote`) before emitting; if `03` chose `reference-transaction` on `refs/remotes/origin/*`, the `committed` phase already means that. From `{ branch, previousRemoteSha, headSha }` the daemon runs `git rev-list <previousRemoteSha>..<headSha>` (all of `headSha`'s history when the branch is new) for `pushedShas`, capped at `WORKBENCH_BRANCH_PUSH_MAX_SHAS` newest-first with `shasTruncated`. Branch deletions (all-zero `headSha`) and tag pushes emit nothing. `worktreeId` is the worktree whose branch was pushed.

`pushedShas` is what `09`'s `workbenchCommitShare` intersects with `assessment_commit.sha` — the webhook pipeline already records every commit GitHub saw (`workers/activities/assessment-activity/apply-push-webhook.ts` → `ingest-assessment-commits.ts`); this event only says which of them came through the sandbox.

---

## Browser: the telemetry layer

```text
 DOM listeners ─┐                          ┌─ compute-idle-transitions (pure)
 store subscriptions ─┤ WorkbenchTelemetryProvider ─┤
 heartbeat interval ──┘        │                  └─ builds drafts
                               ▼
 panes ── useTelemetry().track(draft)  ──►  create-telemetry-queue (runtime: timers, fetch, beacon)
 diff panel ── useDwellTelemetry(...)            │  wraps
                  └─ compute-dwell-transitions   ▼
                     (pure)                reduce-telemetry-queue (pure)
                                                 │
                                    POST /api/workbench/telemetry  (fetch | sendBeacon)
```

**The rule:** components never import the queue. Panes call `useTelemetry()` or `useDwellTelemetry()`; anything derivable from store state (pane toggles) is emitted by the provider's store subscription, not by the component that flipped the state. That keeps emission in two files a reviewer can audit for keystroke leakage, and it means a pane refactor cannot silently drop an event.

### The queue

`src/lib/helpers/workbench/reduce-telemetry-queue.ts` is a pure reducer; `create-telemetry-queue.ts` is the imperative shell around it (timers, `fetch`, `navigator.sendBeacon`), returned as a plain object — not React state, so a pointer-move storm never re-renders anything.

```ts
type TelemetryQueueState = {
  pending: SessionEventInput[];
  inFlight: TelemetryQueueBatch | null;
  retryAttempt: number;
  nextAttemptAt: number | null;
  oldestPendingAt: number | null;
};

type TelemetryQueueAction =
  | { kind: TelemetryQueueActionKind.Enqueued; event: SessionEventInput; at: number }
  | { kind: TelemetryQueueActionKind.Ticked; at: number }
  | { kind: TelemetryQueueActionKind.SendSucceeded; batchId: string }
  | { kind: TelemetryQueueActionKind.SendFailed; batchId: string; at: number }
  | { kind: TelemetryQueueActionKind.PageHidden; at: number }
  | { kind: TelemetryQueueActionKind.PageUnloading; at: number };

type TelemetryQueueStep = {
  state: TelemetryQueueState;
  effect: TelemetryQueueEffect | null; // send (fetch keepalive) | beacon (list of chunks)
};
```

`TelemetryQueueActionKind` and `TelemetryQueueEffectKind` are TS-only enums in `src/lib/enums/workbench.ts`. The `clientEventId` and `occurredAt` are stamped by the runtime at `track()` time, before the reducer ever sees the event, so every retry carries the identical ids. Batch ids come from the reducer's own counter, so the reducer stays deterministic (the `reduce-search-terminal.ts` precedent).

- **Flush** when `pending` reaches `WORKBENCH_TELEMETRY_FLUSH_EVENT_COUNT` (25) or `WORKBENCH_TELEMETRY_FLUSH_INTERVAL_MS` (10 s) after `oldestPendingAt`. One batch in flight.
- **Failure** puts the in-flight events back at the head of `pending` and sets `nextAttemptAt` by the same backoff constants as the daemon. 429 and 5xx retry; 400/404 drop (the page is wrong about its own assessment; retrying cannot fix it); 401 drops and stops (signed out).
- **Overflow** past `WORKBENCH_TELEMETRY_QUEUE_MAX_EVENTS` (1,000) — the network has been down for a long time — drops the oldest heartbeat first, then the oldest event. Heartbeats are the most redundant facts in the table.
- **`visibilitychange → hidden`** flushes immediately with `fetch(..., { keepalive: true })`. On mobile this is the last reliable moment.
- **`pagehide`** turns everything (in-flight included — a duplicate is free) into `sendBeacon` chunks under `WORKBENCH_TELEMETRY_BEACON_MAX_BYTES` (60,000; browsers cap queued beacon bytes around 64 KiB per page), newest first. What does not fit is lost; at 25-event flushes that is never more than a few seconds of events.
- **Provider unmount** (client navigation back to the dashboard) flushes with `keepalive` and tears down timers.

### `WorkbenchTelemetryProvider`

`src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/components/workbench-telemetry-provider.tsx`, mounted by the workbench layout inside `02`'s gate. It creates one queue per mount and provides `track` through context. It emits:

| Kind | How |
|---|---|
| `workbench_opened` | once on mount |
| `workbench_heartbeat` | every `WORKBENCH_HEARTBEAT_INTERVAL_MS` (15 s) **while the document is visible**; `focused = document.hasFocus()`; `activeSurface` from `document.activeElement.closest("[data-telemetry-surface]")` |
| `visibility_changed` | `visibilitychange` |
| `idle_started` / `idle_ended` | the idle machine, fed by `pointermove`/`pointerdown`/`keydown`/`wheel` (passive listeners on `window`) and visibility, ticked every `WORKBENCH_IDLE_CHECK_INTERVAL_MS` (5 s) |
| `panel_toggled` | `useWorkbenchStore.subscribe` on the worktree rail / diff panel open flags |
| `terminal_toggled` | the same subscription, on the terminal drawer open flag |

Every browser event takes `worktreeId` from the store's `activeWorktreeId` (null before bootstrap).

Heartbeats pause while hidden because hidden tabs get their timers throttled to roughly once a minute: they would produce sparse, misleading rows, and `visibility_changed` already bounds hidden time exactly. `visible` stays in the payload per the contract so every heartbeat is self-describing if the cadence policy changes. `keydown` is used only as "input happened" — the listener reads no `key`, no `code`, no target value.

`activeSurface` uses a `data-telemetry-surface={TelemetrySurface.X}` attribute on each pane root (agent tab content, editor tab content, terminal drawer, diff panel) rather than a focus subscription: it costs one DOM query per 15 s and no pane has to know telemetry exists.

**Pane flags.** Pane collapse state comes from `react-resizable-panels` callbacks. For the provider to subscribe, `02`'s pane `onCollapse`/`onExpand` handlers write `isWorktreeRailOpen`, `isTerminalOpen`, and `isDiffPanelOpen` into a `paneLayout` slice of `workbench-store` (this PR adds it, reusing `03`'s terminal-drawer flag if `03` already put one there). The dwell hook reads `isDiffPanelOpen` for its hard stop.

### `useTelemetry` and `useDwellTelemetry`

- `src/hooks/use-telemetry.ts` — returns `{ track(draft: SessionEventDraft) }` from the provider's context; throws when used outside it, so a pane rendered outside the workbench fails loudly in development rather than silently dropping events.
- `src/hooks/use-dwell-telemetry.ts` — `useDwellTelemetry({ surface, worktreeId, isOpen, lastRefresh })` returns a ref callback for the surface's root element. Internally: an `IntersectionObserver` (visible when the intersection ratio ≥ `WORKBENCH_DWELL_VISIBLE_RATIO`, 0.5, and the document is visible), `pointerenter`/`pointerleave`, `focusin`/`focusout`, a 1 s tick while a segment is open, and `compute-dwell-transitions`. `04` wires only `TelemetrySurface.DiffPanel → diff_panel_dwell`; `08` attaches it to the diff panel and passes `lastRefresh` (`{ reason: DiffRefreshReason, at }`) from the diff store, and decides whether `diff_file_viewed` uses the same machine keyed per file.

### The idle machine: `compute-idle-transitions.ts`

```ts
type IdleMachineState = {
  lastInputAt: number;
  idleSince: number | null;
};

type IdleMachineInput =
  | { kind: IdleMachineInputKind.Input; at: number }
  | { kind: IdleMachineInputKind.BecameVisible; at: number }
  | { kind: IdleMachineInputKind.Tick; at: number };

type IdleMachineStep = {
  state: IdleMachineState;
  transition: IdleTransition | null; // { started, at, thresholdMs } | { ended, at, idleMs }
};
```

- Idle begins when no input arrived for `WORKBENCH_IDLE_THRESHOLD_MS` (60 s). The transition's time is **`lastInputAt + threshold`, not the tick's time** — a throttled tick that arrives four minutes late still stamps `idle_started` at the true moment.
- Any input while idle ends it at the input's time, `idleMs = at − idleSince`.
- Becoming visible counts as input (they came back). Becoming hidden changes nothing here: visibility is its own event, and conflating the two would double-count hidden time in `09`.
- Ticks while idle, or before the threshold, are no-ops.

### The dwell machine: `compute-dwell-transitions.ts`

```ts
type DwellMachineState = {
  isVisible: boolean;
  isPointerOver: boolean;
  hasFocusWithin: boolean;
  segment: DwellSegmentState | null; // { startedAt, accruedMs, attentiveSince | null, graceUntil | null, startedAfter }
  pendingRefreshReason: DiffRefreshReason | null;
};

type DwellMachineInput =
  | { kind: DwellMachineInputKind.VisibilityChanged; isVisible: boolean; at: number }
  | { kind: DwellMachineInputKind.PointerChanged; isPointerOver: boolean; at: number }
  | { kind: DwellMachineInputKind.FocusChanged; hasFocusWithin: boolean; at: number }
  | { kind: DwellMachineInputKind.Refreshed; reason: DiffRefreshReason; at: number }
  | { kind: DwellMachineInputKind.HardStopped; at: number }
  | { kind: DwellMachineInputKind.Tick; at: number };
```

- **Attentive** = visible AND (pointer over OR focus within). Only attentive time accrues.
- When attention drops, a trailing grace of `WORKBENCH_DWELL_GRACE_MS` (2 s) opens. Attention returning inside it continues the same segment (the gap itself does not accrue); grace expiring closes the segment. This is what stops a reviewer nudging the mouse across the panel border from producing twenty two-second segments.
- **Hard stops close immediately, no grace:** panel collapsed, worktree switched (the segment belongs to the old worktree), document hidden, unmount, `pagehide`.
- A closed segment emits `diff_panel_dwell` when `accruedMs ≥ WORKBENCH_DWELL_MIN_SEGMENT_MS` (500 ms), with `occurredAt = segment.startedAt` so the event sorts where the reading began, next to the turn that prompted it.
- **`startedAfter`** is the most recent `Refreshed` reason received since the previous segment closed, consumed by the next segment that opens; otherwise null. That is how `09` computes `reviewAfterTurnRate` without joining timestamps: a segment that opened after a `turn_completed` refresh *is* a review of that turn.

### Tests (all under `tests/unit/workbench/`, node environment, no timers, no DOM)

Every machine is driven by arrays of timestamped inputs and asserted on the emitted transitions.

- `compute-idle-transitions.test.ts` — input at 0 then ticks at 59 s / 61 s (idle stamped at exactly 60 s); a single tick at 300 s still stamps 60 s; input while idle yields `idleMs`; `BecameVisible` ends idle; repeated ticks while idle emit nothing; input exactly at the threshold does not go idle.
- `compute-dwell-transitions.test.ts` — attentive 5 s then pointer leaves, tick past grace → one 5,000 ms segment; leave and return within grace → one segment excluding the gap; focus-within without pointer accrues; pointer over while not visible does not; collapse closes with no grace; sub-500 ms segment emits nothing; `Refreshed(turn_completed)` then attention → `startedAfter = turn_completed`, the following segment → null; hard stop mid-grace emits the pre-grace total.
- `reduce-telemetry-queue.test.ts` — 24 enqueues produce no effect, the 25th a send of 25; a tick at 10 s sends a partial batch; nothing sends while a batch is in flight; failure requeues at the head with identical `clientEventId`s and a later `nextAttemptAt`; success clears; overflow drops a heartbeat before anything else; `PageUnloading` produces beacon chunks each under the byte budget, including the in-flight batch.
- `partition-session-events.test.ts` — valid and invalid kinds mixed; a `terminal_command_executed` with null `worktreeId` rejected; an oversize `command` rejected, not truncated.
- `correct-event-occurred-at.test.ts` — 10-minute-fast client shifted back; sub-threshold skew ignored; future and pre-acceptance events clamped; order within a batch preserved.
- `redact-secrets.test.ts` — each pattern redacted in context, benign look-alikes untouched.

---

## Integrity posture

Every event except the four server kinds is **candidate-forgeable**, and the design says so rather than pretending otherwise:

- Browser events are posted with the candidate's own cookie to their own assessment. Anyone with DevTools can post a plausible diff dwell.
- The daemon's per-sandbox token is in the daemon's process env inside a sandbox where the candidate has a shell and an unconstrained agent (README Constraint 3). The shell hook and git hook run in the candidate's context and report over a local IPC anyone in the sandbox can write to.

So telemetry is **signal, not proof**, and `09` must present it as observed behavior, never as attested fact. What makes forgery expensive rather than impossible is that the facts cross-check against sources the candidate does not control:

| Cross-check | Against | Catches |
|---|---|---|
| `branch_pushed.pushedShas` | `assessment_commit.sha` from GitHub webhooks | invented pushes; `workbenchCommitShare` only counts SHAs present in both |
| turn events (`agent_turn_*`, `prompt_submitted`) | `06`'s transcript rows and SDK usage | turns or prompts that never reached the model; token counts that disagree |
| browser heartbeats | `assessment_sandbox.lastActiveAt` from the daemon heartbeat (`connectedClients`) | "active in the workbench" while no browser was connected |
| `file_saved` line counts | the final diff size | manual-work claims larger than the change itself |
| rate | human limits | dwell or heartbeat density no browser produces |

The server-side bounds (duration caps, source map, worktree membership, skew correction) make the cheapest forgeries — absurd durations, wrong-edge kinds, foreign ids, time travel — fail at the door. `09` owns whether mismatches surface as flags.

---

## Volume, retention, and indexes

Estimate for one agent-heavy active hour:

| Kinds | Rate | Events / h |
|---|---|---|
| `workbench_heartbeat` | 1 / 15 s while visible | ~240 |
| visibility, idle, pane, tab, worktree switches | | 30–80 |
| `terminal_command_executed` | | 20–80 |
| `prompt_submitted` + turn events | 10–20 prompts | 20–60 |
| `agent_tool_used` | 10–30 per turn | 150–500 |
| files and diff (`file_*`, `diff_*`) | | 40–150 |
| **Total** | | **~500–1,100** |

At a median payload around 150 bytes, a row plus its three indexes is roughly 0.5–1 KB, with prompt text TOASTed out of line. An assessment with eight active hours is 5–9k events and under 10 MB; a thousand of them is on the order of 10 GB. Write load is one multi-row insert per flush — about eighteen requests a minute per active candidate across both edges.

**Retention:** events live as long as the assessment (cascade from `assessment`, which cascades from `candidate_profile`). No TTL in this PR; heartbeat compaction after `09`'s final rollup is an open question.

**Indexes**, each justified by a reader:

- unique `(assessmentId, clientEventId)` — idempotent ingest.
- `(assessmentId, occurredAt)` — `09`'s full recompute reads one assessment's events in time order; also the recruiter timeline.
- `(assessmentId, kind, occurredAt)` — `09`'s per-kind passes (prompts for scoring, pushes for commit share, dwell for review metrics) without scanning heartbeats.

No `receivedAt` index: `09`'s `computedThroughReceivedAt` watermark is a per-assessment `max(receivedAt)` over a few thousand rows already narrowed by the `assessmentId` prefix. `09` adds one if its debounce path needs it.

---

## Schema changes

In `src/server/db/schema.ts`, beside `assessment_sandbox` and `assessment_worktree`:

```ts
export const assessmentSessionEventKindEnum = pgEnum(
  "assessment_session_event_kind",
  [
    "sandbox_created", "sandbox_resumed", "sandbox_paused", "sandbox_terminated",
    "sandbox_booted", "terminal_command_executed", "branch_pushed",
    "agent_credential_connected", "agent_session_started", "agent_session_closed",
    "prompt_submitted", "agent_turn_completed", "agent_turn_interrupted",
    "agent_turn_failed", "agent_tool_used", "worktree_created", "worktree_deleted",
    "file_saved", "workbench_opened", "workbench_heartbeat", "visibility_changed",
    "idle_started", "idle_ended", "panel_toggled", "terminal_toggled",
    "tab_switched", "worktree_switched", "file_opened", "diff_panel_dwell",
    "diff_file_viewed",
  ],
);

export const sessionEventSourceEnum = pgEnum("session_event_source", [
  "browser",
  "daemon",
  "server",
]);

// Append-only: rows are never updated, so there is no updatedAt, and
// receivedAt (server clock) is the creation time, as on webhook_delivery.
export const assessmentSessionEvent = pgTable(
  "assessment_session_event",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    sandboxId: text("sandbox_id").references(() => assessmentSandbox.id, {
      onDelete: "set null",
    }),
    worktreeId: text("worktree_id").references(() => assessmentWorktree.id, {
      onDelete: "set null",
    }),
    // A reference to assessment_agent_session arrives with that table; until
    // then ingest refuses non-null values so the constraint lands on nulls.
    agentSessionId: text("agent_session_id"),
    kind: assessmentSessionEventKindEnum("kind").notNull(),
    source: sessionEventSourceEnum("source").notNull(),
    payload: jsonb("payload").$type<SessionEventPayload>().notNull(),
    clientEventId: text("client_event_id").notNull(),
    occurredAt: timestamp("occurred_at").notNull(),
    receivedAt: timestamp("received_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("assessment_session_event_client_event_idx").on(
      table.assessmentId,
      table.clientEventId,
    ),
    index("assessment_session_event_occurred_idx").on(
      table.assessmentId,
      table.occurredAt,
    ),
    index("assessment_session_event_kind_occurred_idx").on(
      table.assessmentId,
      table.kind,
      table.occurredAt,
    ),
  ],
);
```

Matching TS enums `AssessmentSessionEventKind` and `SessionEventSource` in `src/lib/enums/workbench.ts`, identical values, same change. After the schema edit, tell the user to run `bun run db:generate` and then `bun run db:migrate`.

---

## UI

Nothing visible. The provider renders its children; the only DOM change is `data-telemetry-surface` attributes on four pane roots. What is captured is disclosed by `02`'s V2 text, which must name: time in the workbench, idle and tab-visibility periods, pane usage, diff review time, and terminal command lines (with secrets redacted).

---

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts` | `assessment_session_event`, `assessment_session_event_kind`, `session_event_source` |
| `src/lib/enums/workbench.ts` | `AssessmentSessionEventKind`, `SessionEventSource`; TS-only `WorkbenchPanel`, `AgentTurnErrorKind`, `TelemetryQueueActionKind`, `TelemetryQueueEffectKind`, `IdleMachineInputKind`, `DwellMachineInputKind` (reuses `SandboxTerminationReason` declared by `02`) |
| `src/lib/constants/workbench.ts` | Every `WORKBENCH_TELEMETRY_*`, `WORKBENCH_DAEMON_TELEMETRY_*`, heartbeat/idle/dwell constant named above; `SESSION_EVENT_SOURCES_BY_KIND`; `WORKBENCH_SECRET_PATTERNS` |
| `src/lib/schemas.ts` | Per-kind payload schemas, `sessionEventInputSchema`, `browserTelemetryBatchSchema`, `daemonTelemetryBatchSchema` and inferred types |
| `src/lib/types/workbench.ts` | `SessionEventDraft`, `SessionEventIngestResult`, queue/idle/dwell machine types |
| `src/lib/helpers/workbench/partition-session-events.ts` | **new** — per-event parse, shared by both edges |
| `src/lib/helpers/workbench/correct-event-occurred-at.ts` | **new** — skew shift + clamp |
| `src/lib/helpers/workbench/redact-secrets.ts` | **new** — secret-pattern redaction (also used by `05`) |
| `src/lib/helpers/workbench/reduce-telemetry-queue.ts` | **new** — pure queue reducer |
| `src/lib/helpers/workbench/create-telemetry-queue.ts` | **new** — timers, fetch, beacon around the reducer |
| `src/lib/helpers/workbench/compute-idle-transitions.ts` | **new** — idle machine |
| `src/lib/helpers/workbench/compute-dwell-transitions.ts` | **new** — dwell machine |
| `src/server/services/workbench/record-session-events.ts` | **new** — the ingest service |
| `src/server/services/workbench/record-server-session-event.ts` | **new** — server-kind insert inside a caller's transaction |
| `src/server/services/workbench/*` (02's lifecycle services), `workers/activities/workbench/*` (pause), `workers/workflows/assessments/freeze-repository.ts` (terminate step) | call `recordServerSessionEvent` beside each guarded status update |
| `src/app/api/workbench/telemetry/route.ts` | **new** — browser edge |
| `server/routes/workbench-daemon.ts` | `POST /telemetry` |
| `sandbox-daemon/telemetry/telemetry-forwarder.ts`, `terminal-command-events.ts`, `branch-push-events.ts` | **new** — forwarder and the two hook consumers |
| `sandbox-daemon/` bootstrap | emit `sandbox_booted` at `ready`/`failed` |
| `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/components/workbench-telemetry-provider.tsx` | **new** |
| `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/layout.tsx` | mount the provider |
| workbench pane components (`02`/`03`) | `data-telemetry-surface`; pane collapse callbacks write `paneLayout` |
| `src/stores/workbench-store.ts` | `paneLayout` slice |
| `src/hooks/use-telemetry.ts`, `src/hooks/use-dwell-telemetry.ts` | **new** |
| `tests/unit/workbench/*.test.ts` | six test files above |

No new packages. No new env vars.

---

## Key decisions

- **`agentSessionId` ships as plain nullable text; `06` adds the FK.** Ingest drops non-null values until then, so the constraint lands on an all-null column.
- **Source is stamped, not sent**, and an exhaustive kind→source map rejects wrong-edge kinds.
- **Per-event rejection, not per-batch.** Survives daemon/server version skew and one bad emitter.
- **Envelope `worktreeId` is the single home for worktree references**, required per kind; the contract's payload-level `worktreeId` fields move there.
- **Skew correction from `sentAt`**, then clamp to `[acceptedAt, receivedAt]`.
- **A fifteen-minute late-grace window** after submit/close; closed-window batches get 200 with all events rejected so emitters stop retrying.
- **Authorization inside the service** via `findAssessmentForCandidate`; non-owner, missing, and local-mode all 404.
- **In-memory rate limiter on the Hono edge**, because `@/server/redis` is `server-only`.
- **No daemon disk spool**; E2B pause preserves memory, and a spool adds a candidate-writable surface for a rare-times-rare case.
- **Server events written in the same transaction as the guarded status update**, only when the update matched.
- **Heartbeats only while visible.**
- **Secret redaction on terminal command lines** before they leave the sandbox.
- **Dwell `occurredAt` is the segment start**, and `startedAfter` is a consumed refresh reason, so `09` needs no timestamp joins for review-after-turn.

## Rejected alternatives

- **Whole-batch validation with `zValidator` over `sessionEventInputSchema[]`.** Simpler, and one unknown kind from a newer daemon would 400 every batch it sends until the server catches up.
- **`source` in the input.** A field the server must overwrite anyway is a field someone will one day forget to overwrite.
- **Clamping `occurredAt` without skew correction.** Collapses a skewed batch onto one instant and destroys ordering.
- **A timer-on-mount dwell (`useEffect` start, cleanup stop).** Counts time behind other windows, in collapsed panels, and on a monitor the candidate is not looking at — exactly the inflation the metric exists to avoid.
- **Idle from `requestIdleCallback` or the Idle Detection API.** The former is about CPU, not people; the latter needs a permission prompt and is Chromium-only.
- **Routing browser telemetry through the WebSocket to the daemon.** One fewer edge, but browser facts would then depend on a sandbox being up, and the `pagehide` beacon has no WebSocket equivalent.
- **A Redis client for the Hono process now.** Worth it the day Hono needs a shared budget; not for a limiter whose job is stopping one extracted token.
- **Storing heartbeats as a running counter on the sandbox row.** Mutable, unauditable, and loses exactly the time structure `09` computes idle and active spans from.

## Verification

1. `bun run check` passes; the six unit test files above pass.
2. After the user runs `bun run db:generate` and `bun run db:migrate`: the migration creates `assessment_session_event`, both enums with thirty and three values, the unique index, and two secondary indexes; `agent_session_id` has no constraint.
3. Open a workbench, idle for 90 s: rows for `workbench_opened`, a heartbeat every ~15 s, one `idle_started` whose `occurredAt` is 60 s after the last input; move the mouse → `idle_ended` with a plausible `idleMs`. All `source = browser`, `worktreeId` = the default worktree.
4. Switch to another browser tab for 2 minutes: `visibility_changed(false)`, no heartbeats in the gap, `visibility_changed(true)` on return.
5. Collapse and expand the diff panel and the terminal: `panel_toggled { panel: diff_panel }` and `terminal_toggled` pairs.
6. Close the tab: the network log shows a beacon (`text/plain`) to `/api/workbench/telemetry`; its events are in the table.
7. DevTools offline for a minute while interacting, then online: every event lands once (`count(*) = count(distinct client_event_id)`).
8. Replay a captured request body with `curl` and the candidate's cookie: `duplicateCount` equals the event count; no new rows.
9. Without a cookie → 401. With another candidate's cookie → 404. A local-mode assessment id → 404. A 300 KiB body → 413. 201 events → 400. A batch containing a `branch_pushed` → that event rejected, the rest accepted. A `worktreeId` from another assessment → rejected.
10. Set the laptop clock ten minutes fast and reload: new rows' `occurredAt` are within seconds of `receivedAt`, still in emission order.
11. In the terminal: `ls`, `false`, `sleep 3` → three `terminal_command_executed` rows with exit codes 0, 1, 0 and `durationMs ≥ 3000` on the last. `echo ghp_` followed by 36 characters → the stored `command` shows `[redacted]`. Agent-run shell commands produce no terminal rows.
12. Commit and push from the terminal: one `branch_pushed` with the new SHAs; the same SHAs appear in `assessment_commit` once the webhook lands (`select sha from assessment_commit where sha = any(...)`). A rejected push (non-fast-forward) produces no event.
13. Kill the daemon process: its restart produces a new `sandbox_booted`.
14. Set `lastActiveAt` back past the idle threshold and let the cron run: `sandbox_paused` with `source = server`. Reopen: `sandbox_resumed`. Submit: `sandbox_terminated { reason: assessment_frozen }`. Re-run the terminate step by hand: no second event.
15. Stop the Hono server for a minute while using the terminal, restart it: the daemon's backlog lands with no duplicates. `curl` the daemon endpoint with a wrong token → 401.
16. Twenty minutes after submitting, replay a browser batch: 200, `acceptedCount = 0`.
17. `rg "create-telemetry-queue" src/app src/shared-components src/hooks` matches only the provider.

## Open questions

- **Hardening the daemon token.** Running the daemon as a separate Unix user and spawning PTYs and the agent CLI as `user` with a scrubbed env would stop a candidate (or their agent) reading the token from `/proc`. It raises the bar for daemon-source forgery without closing it (the hooks still report from candidate context). `03`'s call; this doc assumes nothing.
- **Heartbeat compaction.** Heartbeats are about a third of all rows and carry nothing after `09`'s final rollup. Delete them some days after the final rollup, or keep the raw audit trail forever? Deferred until volume is real.
- **Integrity flags.** Should `09` surface cross-check mismatches (pushed SHAs GitHub never saw, heartbeats with no connected daemon client) to recruiters, or only to platform admins? Showing them invites over-reading noise; hiding them wastes the checks.
- **Contract divergences to reconcile.** (a) `worktreeId` moved from the `terminal_command_executed` and `diff_panel_dwell` payloads to the envelope. (b) Payload fields beyond the contract: `commandTruncated`, `textTruncated`, `previousRemoteSha`, `shasTruncated`, `replacedSandboxId`, `pausedMs`, `idleMs`, `thresholdMs`. (c) New TS-only enums `WorkbenchPanel` and `AgentTurnErrorKind` are owned here (`06` consumes `AgentTurnErrorKind`, adds no values); `SandboxTerminationReason` is owned by `02` and reused here. (d) A `paneLayout` slice in `workbench-store`, which `02`/`03` must write from their pane callbacks.
- **Beacon loss.** A large backlog at `pagehide` beyond ~60 KB is dropped. Acceptable at normal flush rates; worth measuring once real sessions exist.
- **Commands visible to companies.** README leaves raw-command visibility to `09`. Redaction here reduces the harm; it does not settle whether recruiters should read command lines or only counts.
