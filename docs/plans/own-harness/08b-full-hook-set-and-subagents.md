# 08b — Committed capture: full hook set and sub-agents

## Context

This is the second PR of [08](08-committed-claude-capture.md). It widens the committed hook table from the doc-02 set to every Claude Code hook worth recording. It also records sub-agents as child sessions instead of dropping them. That ships doc 07's dimension 4 (the sub-agent tree) on the zero-install path.

After this PR:
- the recruiter sees compaction, permission prompts, model and mode switches, slash-command and skill use, instruction files loaded, the agent's task list, and a sub-agent tree with each child's model and token totals;
- the rollup excludes child sessions from the candidate's turn and prompt counts, and gains sub-agent, permission, compaction and plan-mode metrics.

Shipped against Claude Code 2.1.280. The `claude -p` fixtures in `tests/unit/harness/claude-hook-fixtures.ts` are real captures, anonymized.

What it does **not** ship:
- The `PreToolUse` registration on edit tools and the edit ledger → [08c](08c-per-edit-ai-diffs.md). The `PreToolUse` row in the table below is registered by 08c, not here.
- Git context, and one worktree per real git worktree → [08d](08d-working-tree-snapshots.md). Every sub-agent inherits its parent's worktree. Top-level sessions keep 01's single default worktree until 08d.
- Top-level token totals → transcript sync ([agentic-data 10](../agentic-data/10-claude-code-transcript.md)) or [08f](08f-opentelemetry-export.md). This PR fills the token columns for children only, from the parent's `Agent` tool response.
- `rejectedEditCount` → [08c](08c-per-edit-ai-diffs.md), which adds it with the ledger that feeds it. A column that is always null until then would be dead code.
- Absent-metric *reasons*. No reason mechanism exists yet, so a metric the harness cannot observe is stored as null and renders "—". Reasons stay doc-06 work.

08b and 08c can ship in either order after 08a.

## Depends on

- **[08a](08a-committed-settings-provisioning.md):**
  - `HARNESS_CLAUDE_HOOK_EVENTS`;
  - `renderCommittedClaudeSettings` and its `disclosureVersion` selection;
  - `HARNESS_COMMITTED_SETTINGS_VERSION`;
  - V4.
- **02:**
  - `claudeHookEventSchema`;
  - `map-claude-hook-event.ts`;
  - `ingest-claude-hook-event.ts`;
  - the http route.
- **07 §2 and §5:** the sub-agent schema and the `ensureHarnessAgentSession` changes. They ship here verbatim, apart from 07's `gitContext` path, which ships in 08d.
- **Workbench 09a:** `src/lib/helpers/workbench/compute-workbench-metrics.ts` and `src/server/services/workbench/recompute-workbench-metrics.ts`.

## Reconciliation with what shipped (read before coding)

- **The sub-agent drop** was the unconditional `if (event.agent_id) return c.json({}, 200)` in `server/routes/harness.ts`, not at `:125` as 07 §5 says. This PR moves the decision into the ingest (Version gating, below).
- **The compact early-return** is in `src/lib/helpers/harness/map-claude-hook-event.ts`'s `SessionStart` case.
- **There is no `isOwnHarnessDisclosureVersion`.** `AssessmentDisclosureVersion` is numeric, so every gate is written `>= AssessmentDisclosureVersion.V5`.
- **The 08a hook rows are tagged `V3`**, not V4: the doc-02 set shipped with the V3 disclosure.
- **The committed settings renderer** is `src/lib/helpers/harness/render-committed-claude-settings.ts`, which builds on `build-claude-capture-settings.ts`. There is no copy under `server/lib/helpers/harness/`.
- **`ClaudeHookRegistration` had no `matcher`.** This PR adds an optional one, emitted on the matcher group.
- **The ingest did not know the assessment's `disclosureVersion`.** `authenticateHarness` now returns it.
- **Two legacy writers render every row.** The one-liner (`server/lib/helpers/harness/render-claude-setup-script.ts`) now filters rows by the assessment's `disclosureVersion`. `harness-cli/settings/write-hook-settings.ts` keeps an exhaustive timeout map over the V3 events only. Both keep the doc-02 set.
- **`ensure-harness-agent-session.ts`** is at `src/server/services/harness/`. (08's older "Depends on" put it in `src/lib/helpers/workbench/`.) 07's line references into it may have drifted, so re-read before editing.
- **`assessment_agent_session` already has `input_tokens` and `output_tokens`** (`bigint`, `NOT NULL DEFAULT 0`, from workbench 06a), plus `reported_cost_nano_usd`.
  - This PR **reuses** them for child totals and adds only the missing nullable columns (below).
  - A zero in `input_tokens` on a harness session therefore means "not observed" until transcript sync ([agentic-data 10](../agentic-data/10-claude-code-transcript.md)) or 08f. Rollups must read child totals only from sessions whose `model` is set, and must never average zeros.
- **The existing partial unique index** `assessment_agent_session_provider_session_idx` is on `(assessment_id, provider_session_id)` where `provider_session_id is not null`. The migration drops and recreates it (07 §2).
- **`HARNESS_MAX_SESSIONS_PER_ASSESSMENT = 50`** is in `src/lib/constants/harness.ts`.
- **`compute-workbench-metrics.ts`** is a pure helper in `src/lib/helpers/workbench/`, not a service. It counts `promptCount` from `prompt_submitted` events keyed by `agentSessionId`. The child-session exclusion needs the session's parent link passed in, so the recompute service loads it.

---

## Every hook we register, and why

Transport is http unless the event forbids it, or unless it blocks the loop. Timeouts are 3 s unless stated. Client event ids come from `toHarnessClientEventId`; an event with no natural key (permission, notification, compaction, config, cwd, batch) gets a random id.

| Event | Matcher | Transport | What we record |
|---|---|---|---|
| `SessionStart` | — | command, async | `agent_session_started { provider, source, model, resumed, sessionTitle }`. On `resume`/`fork`: `secondsSinceLastResponse`, `contextTokens`, `estimatedCacheWriteUsd`. `compact` → no new session (below) |
| `UserPromptSubmit` | — | http | As 02, plus `permissionMode` and `effort` on the `prompt_submitted` payload (plan-mode use is a signal) |
| `UserPromptExpansion` | — | http | `agent_command_expanded { expansionType, commandName, commandSource }`: which slash commands, skills and MCP prompts the candidate used. `command_args` is redacted and capped |
| `PreToolUse` | `Edit\|MultiEdit\|Write\|NotebookEdit` | http | **08c only**: a `proposed` edit row. Edit tools only, so no RTT is added to reads, searches or shell |
| `PermissionRequest` | — | http, replies `{}` | `agent_permission_requested { toolName, toolKind }`. It carries no `tool_use_id`, and is not correlated to a tool call |
| `PermissionDenied` | — | http | `agent_permission_denied { toolName, toolKind, reason }`, auto mode only. `reason` is redacted and capped |
| `PostToolUse` | — | http | As 02, with `durationMs = duration_ms` at every version. For `Agent` it also patches the child session (below) |
| `PostToolUseFailure` | — | http | As 02, with `durationMs` and `isInterrupt` |
| `PostToolBatch` | — | command, async | `agent_tool_batch_completed { size }`: parallel tool fan-out per model call. It blocks the next model call until it answers, so it rides the async command hook |
| `Notification` | `permission_prompt\|idle_prompt\|elicitation_dialog\|agent_needs_input` (`ClaudeNotificationType`) | http | `agent_notification { notificationType }`: the agent waited on the human. `message` is not stored |
| `Stop` | — | http | As 02. `background_tasks` and `session_crons` counts go on `agent_turn_completed` as `backgroundTaskCount` / `sessionCronCount` |
| `StopFailure` | — | http | As 02, reading `error` (08a) |
| `SubagentStart` | — | http | Ensure the child session (below) and `agent_session_started { isSubagent: true, agentType }` |
| `SubagentStop` | — | http | Child `assistant_text` (`last_assistant_message`), `agent_turn_completed` plus a turn-result row, and `agent_session_closed`. Dropped when `agent_type` is empty (internal agents) |
| `PreCompact` | — | http | `context_compacted { phase: started, trigger, hadCustomInstructions }`. `custom_instructions` is not stored |
| `PostCompact` | — | http | `context_compacted { phase: completed, trigger, durationMs, summaryChars }`, plus a `system_note` transcript row. `compact_summary` is stored redacted and capped as the note's detail: it is the agent's own summary of the work so far |
| `InstructionsLoaded` | — | http | `agent_instructions_loaded { memoryType, loadReason, path }`. `path` is cwd-relative for project files and null for user or managed files, so no home-directory path is stored. Shows whether the candidate wrote a `CLAUDE.md` or rules |
| `ConfigChange` | — | http | `agent_config_changed { source, path }`. `project_settings`/`local_settings` changes mid-session are a tamper signal (below) |
| `PostModelSwitch` | — | http | `agent_model_switched { fromModel, toModel }`, and the session's `model` column updates |
| `CwdChanged` | — | http | `agent_cwd_changed { path }`, cwd-relative or null when outside the repo |
| `TaskCreated`, `TaskCompleted` | — | http | `agent_task_created` / `agent_task_completed { taskId, subject, teammateName }`. `task_subject` is redacted and capped: the agent's planning |
| `SessionEnd` | — | http, timeout 2 | As 02 |

**Deliberately not registered:**
- `WorktreeCreate`, `WorktreeRemove` and `PreModelSwitch` ([08 §1](08-committed-claude-capture.md#1-verified-facts-and-corrections-to-shipped-code)).
- `Setup`: `--init` only.
- `FileChanged`: needs literal filenames; 08d covers file changes.
- `DirectoryAdded`: rare; revisit if `/add-dir` shows up in fixtures.
- `Elicitation` and `ElicitationResult`: MCP-internal, carrying server-supplied content we do not want.
- `MessageDisplay`: it holds display "until your hook returns", and an async command hook per streamed batch is heavy. Transcript sync ([agentic-data 10](../agentic-data/10-claude-code-transcript.md)) gets intermediate text from the transcript instead.
- `TeammateIdle`: agent teams are rare in an assessment. Teammates are separate sessions and captured as such.

**Enums and schemas.**
- Every new event kind is a value in the `assessment_session_event_kind` pgEnum and in `AssessmentSessionEventKind` (`src/lib/enums/workbench.ts`), edited together.
- Each gets a payload member in the session-event union in `src/lib/schemas.ts`, with an allowed-source list of `[Harness]`.
- The new kinds:
  - `context_compacted`, `agent_command_expanded`;
  - `agent_permission_requested`, `agent_permission_denied`;
  - `agent_tool_batch_completed`, `agent_notification`;
  - `agent_instructions_loaded`, `agent_config_changed`;
  - `agent_model_switched`, `agent_cwd_changed`;
  - `agent_task_created`, `agent_task_completed`.
- `agent_session_started`'s payload gains optional `source`, `model`, `agentType`, `isSubagent`, and the resume fields `secondsSinceLastResponse` and `contextTokens`. The fixtures show no `estimatedCacheWriteUsd`, so it is not stored.
- `context_compacted` carries a `phase` (`ContextCompactionPhase`: `started`/`completed`). There is no state store to remember a `PreCompact`, so the ingest computes the duration from the latest `started` row, as `computeStopMetrics` does for turns.
- `ClaudeHookEventName` gains the new names. The values we branch on get enums (`ClaudePermissionMode`, `ClaudeConfigChangeSource`, `ClaudeNotificationType`, `ClaudeAgentToolStatus`); values we only store stay free text, because Claude Code adds them.
- `claudeHookEventSchema` gains one `.loose()` member per event.
- The base schema gains `agent_type`, `permission_mode` and `effort`, and the `agent_id` comment changes as 07 §3 specifies.

`HARNESS_CLAUDE_HOOK_EVENTS` gains the rows above (all but `PreToolUse`), each tagged with the first disclosure version it belongs to (V5). `HARNESS_COMMITTED_SETTINGS_VERSION` becomes `2`. `PreCompact`/`PostCompact` need no matcher: `manual|auto` is every trigger.

## Sub-agents, compaction and sessions

**Sub-agent tree.** This PR ships doc 07 §2's `assessment_agent_session` columns verbatim:
- `agent_id`, `agent_type`;
- `parent_agent_session_id`, a self-FK;
- the rewritten partial unique index on `(assessment_id, provider_session_id, coalesce(agent_id, ''))`.

It also ships 07 §5's `ensureHarnessAgentSession` changes:
- a composite advisory-lock key;
- parent-first ensure;
- worktree inheritance;
- a sub-agent cap of `HARNESS_MAX_SUBAGENTS_PER_SESSION = 200`, with top-level rows only counting toward the 50-session cap;
- reopen-on-closed kept, which is what an in-process teammate's per-message `SubagentStart` needs.

07 §5's `ensureHarnessWorktree(gitContext)` branch is **not** here. The http path carries no git context until 08d, so top-level sessions keep 01's default-worktree path.

**The http route** deletes the `agent_id` drop:
- `SubagentStart` ensures the child.
- Every `PostToolUse`/`PostToolUseFailure` carrying `agent_id` lands on the child session.
- `SubagentStop` closes it. Its turn metrics anchor on the child session's `createdAt` rather than a prompt row.
- The parent's `PostToolUse` for the `Agent` tool (`tool_response.agentId`) finds or ensures the child and writes, via `toSubagentSessionPatch`:
  - `parent_tool_use_id`, a column rather than a payload field, because events are append-only and `SubagentStart` has no `tool_use_id`;
  - `model` from `resolvedModel`;
  - input, output and cache tokens from `usage`, and `total_duration_ms`.

  Background agents return `async_launched` before they have run, so only the id and model are trusted; the totals stay null.

**Metrics.** Child sessions must not inflate the candidate's turn and prompt metrics:
- `recompute-workbench-metrics.ts` loads each session's parent link and type, and the assessment's `disclosureVersion`. `sessionCount` counts top-level sessions only.
- `compute-workbench-metrics.ts` excludes events on child sessions from every candidate count.
- It adds, on `assessment_workbench_metrics`:
  - `subagentCount`, `subagentToolCallCount` and `subagentTypeCounts` (a jsonb map of type to count);
  - `permissionPromptCount`, `compactionCount` (completed phase only) and `planModePromptCount`.
- All six are nullable. They are null unless `Harness` is among the present sources and the disclosure is V5 or later, and a null renders "—".

**Compaction.** `SessionStart` with `source = compact` stays "same session, no new row". The event is now recorded from `PreCompact`/`PostCompact` instead, which carry:
- the trigger: `manual` is a deliberate `/compact`, `auto` means the context filled;
- the duration;
- the summary.

The `SessionStart` case's empty return for compact is kept, and the comment there points at `PostCompact`.

**Session columns.** `assessment_agent_session` gains `model`, `permission_mode` and `effort_level`: the latest seen, updated on every event that carries them. These are free text rather than enums because Claude Code adds values.

**Agent teams.** A split-pane teammate is a separate Claude Code process with its own `session_id` in the same cwd, so it is a top-level session. `TaskCreated`/`TaskCompleted` carry `teammate_name`, stored on the payload. Whether an in-process teammate's tool hooks carry `agent_id` is a fixture question.

**Version gating.** Sub-agent routing, the `Agent` tool-response patch, and `permissionMode`/`effort` on `prompt_submitted` are all derived from events that V4 repositories already send. `shouldIngestClaudeHookEvent` (`src/lib/helpers/harness/`) decides, from the assessment's `disclosureVersion`:
- an event whose registration is newer than the disclosure is dropped, so a hand-edited settings file cannot collect beyond the promise;
- below V5, any event carrying `agent_id` is dropped (today's behavior);
- an event with `agent_id` and an empty `agent_type` (Claude Code's own agents, such as `/btw`) is dropped at every version.

The mapper takes `disclosureVersion` too, and leaves `permissionMode`/`effort` off `prompt_submitted` below V5. See [08 §6](08-committed-claude-capture.md#6-disclosure-versioning).

## Tamper signal

**`ConfigChange` with `project_settings`/`local_settings` mid-session** is recorded as `agent_config_changed`. `load-workbench-disclosure.ts` loads the earliest one as `coverage.midSessionSettingsChange`, and `workbench-coverage-note.tsx` renders it as a line next to 08a's committed-config signal.

## UI

Minimal, on the recruiter's assessment view:
- **Metric tiles** in `workbench-metrics-panel.tsx`: sub-agents (the top two types as the hint), sub-agent tool uses, permission prompts, compactions, plan-mode prompts.
- **Session picker** in `workbench-transcript-viewer.tsx`: children follow their parent, labelled `↳ {agentType} · {model} · {tokens}`. Tokens appear only when `model` is set, because a zero otherwise means "not observed".
- **Compaction note:** `AgentSystemNoteKind.ContextCompacted` renders as "Context compacted" in the chat, with the summary as detail, and as its own line in the prompt-scoring transcript.

## Disclosure

V5 is V4 plus:
- **seen:**
  - "the slash commands and skills you use";
  - "the sub-agents your coding agent started, with their model and token totals";
  - "the model and mode you used, context compaction, permission prompts, instruction files the agent loaded, and the task list it kept".

`resolve-environment-disclosure-version.ts` maps `OwnHarness → V5`. V4 is never edited.

## Schema changes

- `assessment_session_event_kind` pgEnum gains the twelve values above, and `AssessmentSessionEventKind` gains the same.
- `assessment_agent_session` gains doc 07's `agent_id`, `agent_type` and `parent_agent_session_id`, with the rewritten index.
- It also gains these nullable columns:
  - `parent_tool_use_id`;
  - `model`, `permission_mode`, `effort_level`;
  - `cache_read_tokens`, `cache_creation_tokens`;
  - `total_duration_ms`.

  The existing `input_tokens`/`output_tokens` carry the child's totals. A new index on `parent_agent_session_id` backs the per-parent cap.
- `assessment_workbench_metrics` gains the six nullable metric columns above.

> After editing `src/server/db/schema.ts`, the user runs `bun run db:generate` then `bun run db:migrate`. Never hand-edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `src/lib/enums/harness.ts` | new `ClaudeHookEventName` values |
| `src/lib/enums/workbench.ts`, `src/server/db/schema.ts` | twelve `AssessmentSessionEventKind` / pgEnum values; `assessment_agent_session` columns and index |
| `src/lib/constants/harness.ts` | `HARNESS_CLAUDE_HOOK_EVENTS` rows and the Notification matcher; `HARNESS_COMMITTED_SETTINGS_VERSION = 2`; `HARNESS_MAX_SUBAGENTS_PER_SESSION` |
| `src/lib/types/harness.ts`, `src/lib/helpers/harness/build-claude-capture-settings.ts` | optional `matcher` on a registration and its group |
| `src/lib/schemas.ts` | new hook members; base `agent_type`/`permission_mode`/`effort`; new session-event payloads; `agent_session_started` fields; the `Agent` tool response |
| `src/lib/helpers/harness/map-claude-hook-event.ts` | new events, sub-agent routing, `duration_ms`, version-gated prompt fields |
| `src/lib/helpers/harness/should-ingest-claude-hook-event.ts`, `to-subagent-session-patch.ts` | new: the version gate and the `Agent` response patch |
| `src/server/services/harness/ingest-claude-hook-event.ts` | sub-agent sessions, `Agent` tool-response patch, session column updates, compaction duration, version gating |
| `src/server/services/harness/ensure-harness-agent-session.ts` | doc 07 §5 (without `gitContext`) |
| `src/server/services/harness/authenticate-harness.ts` | returns `disclosureVersion` |
| `server/routes/harness.ts` | remove the `agent_id` drop; filter the one-liner by version |
| `server/lib/helpers/harness/render-claude-setup-script.ts`, `harness-cli/settings/write-hook-settings.ts` | keep the doc-02 set |
| `src/lib/helpers/workbench/compute-workbench-metrics.ts`, `src/server/services/workbench/recompute-workbench-metrics.ts`, `upsert-workbench-metrics.ts`, `claim-reasoning-snapshot.ts`, `src/lib/helpers/workbench/resolve-workbench-disclosure.ts` | sub-agent exclusion and the new metrics |
| `src/shared-components/workbench-metrics-panel.tsx`, `workbench-transcript-viewer.tsx`, `workbench-coverage-note.tsx`, `agent-message-list.tsx`, `src/server/services/workbench/load-workbench-disclosure.ts` | UI (above) |
| `src/lib/helpers/workbench/to-system-note-view.ts`, `to-prompt-score-transcript-text.ts` | the compaction note |
| `src/lib/enums/assessments.ts`, `src/lib/constants/assessments.ts`, `src/lib/helpers/assessments/resolve-environment-disclosure-version.ts` | V5 |
| `tests/unit/harness/*`, `tests/unit/workbench/*` | see Verification |

## Verification

1. **Fixtures.** Capture every event in the table above with the current Claude Code version, in an interactive terminal, `claude -p` and an Agent SDK session (Conductor). Include:
   - a sub-agent turn, a background agent, and an internal agent (`/btw`);
   - `/compact` and an auto compaction;
   - a model switch and a plan-mode prompt;
   - a permission prompt, and a denial in auto mode;
   - a failing tool, and a cancelled tool.

   Also measure whether a slow http hook on the "standalone async" events in 08 §1 costs the candidate anything, and whether an in-process teammate's tool hooks carry `agent_id`.
2. **`bun run check`** passes.
3. **Vitest:**
   - each new event mapper against its fixture;
   - the internal-agent drop and V4 dropping sub-agent events (`shouldIngestClaudeHookEvent`);
   - child token totals from the `Agent` response (`toSubagentSessionPatch`);
   - V4 and V5 committed settings, and the Notification matcher; the one-liner renders only the rows its version covers;
   - child sessions excluded from candidate metrics, and the new metrics null without `Harness` or below V5.

   The caps and the lock key are DB-bound and are checked by hand.
4. **Manual:** run a turn that spawns a sub-agent. Confirm:
   - the child session with its model and tokens;
   - the compaction note after `/compact`;
   - the model-switch event;
   - the V5 disclosure at accept.

## Open questions carried to 08c–08f

- Should `agent_type` become a pgEnum once the set of built-in sub-agent types stabilizes (carried from 07)?
- Tool paths are relative to the event's `cwd`, which drifts after a `cd`. This predates 08b; 08d's git context is the natural fix.
- Whether an in-process teammate's tool hooks carry `agent_id` is still an interactive-fixture question.
