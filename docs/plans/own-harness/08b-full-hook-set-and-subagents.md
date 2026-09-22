# 08b — Committed capture: full hook set and sub-agents

## Context

This is the second PR of [08](08-committed-claude-capture.md). It widens the committed hook table from the doc-02 set to every Claude Code hook worth recording. It also records sub-agents as child sessions instead of dropping them. That ships doc 07's dimension 4 (the sub-agent tree) on the zero-install path.

After this PR:
- the recruiter sees compaction, permission prompts, model and mode switches, slash-command and skill use, instruction files loaded, the agent's task list, and a sub-agent tree with each child's model and token totals;
- the rollup excludes child sessions from the candidate's turn and prompt counts, and gains sub-agent, permission, compaction and plan-mode metrics.

What it does **not** ship:
- The `PreToolUse` registration on edit tools and the edit ledger → [08c](08c-per-edit-ai-diffs.md). The `PreToolUse` row in the table below is registered by 08c, not here.
- Git context, and one worktree per real git worktree → [08d](08d-working-tree-snapshots.md). Every sub-agent inherits its parent's worktree. Top-level sessions keep 01's single default worktree until 08d.
- Top-level token totals → [08e](08e-transcript-sync.md) or [08f](08f-opentelemetry-export.md). This PR fills the token columns for children only, from the parent's `Agent` tool response.

08b and 08c can ship in either order after 08a.

## Depends on

- **[08a](08a-committed-settings-provisioning.md):**
  - `HARNESS_CLAUDE_HOOK_EVENTS`;
  - `renderCommittedClaudeSettings` and its `disclosureVersion` selection;
  - `HARNESS_COMMITTED_SETTINGS_VERSION`;
  - `isOwnHarnessDisclosureVersion`;
  - V4.
- **02:**
  - `claudeHookEventSchema`;
  - `map-claude-hook-event.ts`;
  - `ingest-claude-hook-event.ts`;
  - the http route.
- **07 §2 and §5:** the sub-agent schema and the `ensureHarnessAgentSession` changes. They ship here verbatim, apart from 07's `gitContext` path, which ships in 08d.
- **Workbench 09a:** `src/lib/helpers/workbench/compute-workbench-metrics.ts`, `src/server/services/workbench/recompute-workbench-metrics.ts`, and the absent-metric reasons.

## Reconciliation with what shipped (read before coding)

- **The sub-agent drop** is at `server/routes/harness.ts:158` (`if (event.agent_id) return c.json({}, 200)`), not `:125` as 07 §5 says.
- **The compact early-return** is at `src/lib/helpers/harness/map-claude-hook-event.ts:166`.
- **`ensure-harness-agent-session.ts`** is at `src/server/services/harness/`. (08's older "Depends on" put it in `src/lib/helpers/workbench/`.) 07's line references into it may have drifted, so re-read before editing.
- **`assessment_agent_session` already has `input_tokens` and `output_tokens`** (`bigint`, `NOT NULL DEFAULT 0`, from workbench 06a), plus `reported_cost_nano_usd`.
  - This PR **reuses** them for child totals and adds only the missing nullable columns (below).
  - A zero in `input_tokens` on a harness session therefore means "not observed" until 08e or 08f. Rollups must read child totals only from sessions whose `model` is set, and must never average zeros.
- **The existing partial unique index** `assessment_agent_session_provider_session_idx` is on `(assessment_id, provider_session_id)` where `provider_session_id is not null`. The migration drops and recreates it (07 §2).
- **`HARNESS_MAX_SESSIONS_PER_ASSESSMENT = 50`** is in `src/lib/constants/harness.ts`.
- **`compute-workbench-metrics.ts`** is a pure helper in `src/lib/helpers/workbench/`, not a service. It counts `promptCount` from `prompt_submitted` events keyed by `agentSessionId`. The child-session exclusion needs the session's parent link passed in, so the recompute service loads it.

---

## Every hook we register, and why

Transport is http unless the event forbids it, or unless latency on a streaming path argues for async. Timeouts are 3 s unless stated.

| Event | Matcher | Transport | What we record |
|---|---|---|---|
| `SessionStart` | — | command, async | `agent_session_started { provider, source, model, resumed, sessionTitle }`. On `resume`/`fork`: `secondsSinceLastResponse`, `contextTokens`, `estimatedCacheWriteUsd`. `compact` → no new session (below) |
| `UserPromptSubmit` | — | http | As 02, plus `permissionMode` and `effort` on the `prompt_submitted` payload (plan-mode use is a signal) |
| `UserPromptExpansion` | — | http | `agent_command_expanded { expansionType, commandName, commandSource }`: which slash commands, skills and MCP prompts the candidate used. `command_args` is redacted and capped |
| `PreToolUse` | `Edit\|MultiEdit\|Write\|NotebookEdit` | http | **08c only**: a `proposed` edit row. Edit tools only, so no RTT is added to reads, searches or shell |
| `PermissionRequest` | — | http, replies `{}` | `agent_permission_requested { toolName, toolKind }`. No `tool_use_id`, so it is correlated to the next `PreToolUse` with the same tool and input hash |
| `PermissionDenied` | — | http | `agent_permission_denied { toolName, reason }`, auto mode only |
| `PostToolUse` | — | http | As 02, with `durationMs = duration_ms`. For `Agent` it also patches the child session with `resolvedModel`, `totalTokens`, `usage`, `totalToolUseCount` |
| `PostToolUseFailure` | — | http | As 02, with `isInterrupt` |
| `PostToolBatch` | — | http | `agent_tool_batch_completed { size }`: parallel tool fan-out per model call |
| `Notification` | `permission_prompt\|idle_prompt\|elicitation_dialog\|agent_needs_input` | http | `agent_notification { notificationType }`: the agent waited on the human. The rollup turns pairs into wait time. `message` is not stored |
| `Stop` | — | http | As 02. `background_tasks` and `session_crons` counts go on `agent_turn_completed` |
| `StopFailure` | — | http | As 02, reading `error` (08a) |
| `SubagentStart` | — | http | Ensure the child session (below) and `agent_session_started { isSubagent: true, agentType }` |
| `SubagentStop` | — | http | Child `assistant_text` (`last_assistant_message`), `agent_turn_completed` and `agent_session_closed`. Dropped when `agent_type` is empty (internal agents) |
| `PreCompact` | `manual\|auto` | http | Remembered for duration; `custom_instructions` length only |
| `PostCompact` | `manual\|auto` | http | `context_compacted { trigger, durationMs, summaryChars, hadCustomInstructions }`, plus a `system_note` transcript row "Context compacted (auto)". `compact_summary` is stored redacted and capped as the note's detail: it is the agent's own summary of the work so far |
| `InstructionsLoaded` | — | http | `agent_instructions_loaded { memoryType, loadReason, path }`. `path` is cwd-relative for project files and null for user or managed files, so no home-directory path is stored. Shows whether the candidate wrote a `CLAUDE.md` or rules |
| `ConfigChange` | — | http | `agent_config_changed { source }`. `project_settings`/`local_settings` changes mid-session are a tamper signal (below) |
| `PostModelSwitch` | — | http | `agent_model_switched { fromModel, toModel, source }`, and the session's `model` column updates |
| `CwdChanged` | — | http | `agent_cwd_changed { path }`, cwd-relative or null when outside the repo |
| `TaskCreated`, `TaskCompleted` | — | http | `agent_task_created` / `agent_task_completed { taskId, teammateName }`, with the subject redacted and capped: the agent's planning |
| `SessionEnd` | — | http, timeout 2 | As 02 |

**Deliberately not registered:**
- `WorktreeCreate`, `WorktreeRemove` and `PreModelSwitch` ([08 §1](08-committed-claude-capture.md#1-verified-facts-and-corrections-to-shipped-code)).
- `Setup`: `--init` only.
- `FileChanged`: needs literal filenames; 08d covers file changes.
- `DirectoryAdded`: rare; revisit if `/add-dir` shows up in fixtures.
- `Elicitation` and `ElicitationResult`: MCP-internal, carrying server-supplied content we do not want.
- `MessageDisplay`: it holds display "until your hook returns", and an async command hook per streamed batch is heavy. 08e gets intermediate text from the transcript instead.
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
- `agent_session_started`'s payload gains optional `source`, `model`, `agentType`, `isSubagent`, `parentToolUseId` and the resume fields.
- `ClaudeHookEventName` gains the new names.
- `claudeHookEventSchema` gains one `.loose()` member per event.
- The base schema gains `agent_type`, `permission_mode` and `effort`, and the `agent_id` comment changes as 07 §3 specifies.

`HARNESS_CLAUDE_HOOK_EVENTS` gains the rows above (all but `PreToolUse`), each tagged with the first disclosure version it belongs to (V5). `HARNESS_COMMITTED_SETTINGS_VERSION` becomes `2`.

## Sub-agents, compaction and sessions

**Sub-agent tree.** This PR ships doc 07 §2's `assessment_agent_session` columns verbatim:
- `agent_id`, `agent_type`;
- `parent_agent_session_id`, a self-FK;
- the rewritten partial unique index on `(assessment_id, provider_session_id, coalesce(agent_id, ''))`.

It also ships 07 §5's `ensureHarnessAgentSession` changes:
- a composite advisory-lock key;
- parent-first ensure;
- worktree inheritance;
- a sub-agent cap of `HARNESS_MAX_SUBAGENTS_PER_SESSION = 200`, with top-level rows only counting toward the 50-session cap.

07 §5's `ensureHarnessWorktree(gitContext)` branch is **not** here. The http path carries no git context until 08d, so top-level sessions keep 01's default-worktree path.

**The http route** deletes the `agent_id` drop at `server/routes/harness.ts:158`:
- `SubagentStart` ensures the child.
- Every `PreToolUse`/`PostToolUse`/`PostToolUseFailure` carrying `agent_id` lands on the child session.
- `SubagentStop` closes it.
- The parent's `PostToolUse` for the `Agent` tool (`tool_response.agentId`) links the child to its triggering `tool_use_id`, stored in the child's `agent_session_started` payload as `parentToolUseId`. It also writes the child's model, token and duration totals onto the child's session row (schema below). Background agents return `async_launched` with no usage fields, and their columns stay null.

**Metrics.** Child sessions must not inflate the candidate's turn and prompt metrics:
- `compute-workbench-metrics.ts` excludes sessions with a parent from turn and prompt counts.
- It adds:
  - `subagentCount`, `subagentToolCallCount` and `subagentTypeCounts` (a JSON map);
  - `permissionPromptCount`, `rejectedEditCount`, `compactionCount` and `planModePromptCount`.
- `rejectedEditCount` stays absent with a reason until 08c ships the ledger.
- Every metric the harness cannot observe renders absent with a reason, per README constraint 4.

**Compaction.** `SessionStart` with `source = compact` stays "same session, no new row". The event is now recorded from `PreCompact`/`PostCompact` instead, which carry:
- the trigger: `manual` is a deliberate `/compact`, `auto` means the context filled;
- the duration;
- the summary.

`map-claude-hook-event.ts:166`'s empty return for compact is kept, and the doc comment there points at `PostCompact`.

**Session columns.** `assessment_agent_session` gains `model`, `permission_mode` and `effort_level`: the latest seen, updated on every event that carries them. These are free text rather than enums because Claude Code adds values.

**Agent teams.** A split-pane teammate is a separate Claude Code process with its own `session_id` in the same cwd, so it is a top-level session. `TaskCreated`/`TaskCompleted` carry `teammate_name`, stored on the payload. Whether an in-process teammate's tool hooks carry `agent_id` is a fixture question.

**Version gating.** Sub-agent routing, the `Agent` tool-response patch, and `permissionMode`/`effort` on `prompt_submitted` are all derived from events that V4 repositories already send. The ingest applies them only when the assessment's `disclosureVersion` is V5 or later. For V4 assessments it keeps today's behavior: drop sub-agent events, ignore the extra fields. See [08 §6](08-committed-claude-capture.md#6-disclosure-versioning).

## Tamper signal

**`ConfigChange` with `project_settings`/`local_settings` mid-session** is recorded as `agent_config_changed`. It is surfaced in the coverage note the same way as 08a's committed-config signal.

## Disclosure

V5 is V4 plus:
- **seen:**
  - "the slash commands and skills you use";
  - "the sub-agents your coding agent started, with their model and token totals";
  - "the model and mode you used, context compaction, permission prompts, instruction files the agent loaded, and the task list it kept".

`resolve-environment-disclosure-version.ts` maps `OwnHarness → V5`, and `isOwnHarnessDisclosureVersion` includes V5. V4 is never edited.

## Schema changes

- `assessment_session_event_kind` pgEnum gains the twelve values above, and `AssessmentSessionEventKind` gains the same.
- `assessment_agent_session` gains doc 07's `agent_id`, `agent_type` and `parent_agent_session_id`, with the rewritten index.
- It also gains these nullable columns:
  - `model`, `permission_mode`, `effort_level`;
  - `cache_read_tokens`, `cache_creation_tokens`;
  - `total_duration_ms`.

  The existing `input_tokens`/`output_tokens` carry the child's totals.

> After editing `src/server/db/schema.ts`, the user runs `bun run db:generate` then `bun run db:migrate`. Never hand-edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `src/lib/enums/harness.ts` | new `ClaudeHookEventName` values |
| `src/lib/enums/workbench.ts`, `src/server/db/schema.ts` | twelve `AssessmentSessionEventKind` / pgEnum values; `assessment_agent_session` columns and index |
| `src/lib/constants/harness.ts` | `HARNESS_CLAUDE_HOOK_EVENTS` rows; `HARNESS_COMMITTED_SETTINGS_VERSION = 2`; `HARNESS_MAX_SUBAGENTS_PER_SESSION` |
| `src/lib/schemas.ts` | new hook members; base `agent_type`/`permission_mode`/`effort`; new session-event payloads; `agent_session_started` fields |
| `src/lib/helpers/harness/map-claude-hook-event.ts` | new events, sub-agent routing, `duration_ms` |
| `src/server/services/harness/ingest-claude-hook-event.ts` | sub-agent sessions, `Agent` tool-response patch, session column updates, version gating |
| `src/server/services/harness/ensure-harness-agent-session.ts` | doc 07 §5 (without `gitContext`) |
| `server/routes/harness.ts` | remove the `agent_id` drop |
| `server/lib/helpers/harness/render-committed-claude-settings.ts` | V5 hook set |
| `src/lib/helpers/workbench/compute-workbench-metrics.ts`, `src/server/services/workbench/recompute-workbench-metrics.ts` | sub-agent exclusion and the new metrics |
| `src/lib/enums/assessments.ts`, `src/lib/constants/assessments.ts`, `src/lib/helpers/assessments/resolve-environment-disclosure-version.ts`, `is-own-harness-disclosure-version.ts` | V5 |
| `tests/unit/harness/*` | see Verification |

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
   - sub-agent routing, the internal-agent drop, and child token totals from the `Agent` response;
   - the sub-agent cap, and top-level-only counting toward the 50-session cap;
   - child sessions excluded from turn and prompt metrics;
   - V4 assessments keep dropping sub-agent events.
4. **Manual:** run a turn that spawns a sub-agent. Confirm:
   - the child session with its model and tokens;
   - the compaction note after `/compact`;
   - the model-switch event;
   - the V5 disclosure at accept.

## Open questions carried to 08c–08f

- Should `agent_type` become a pgEnum once the set of built-in sub-agent types stabilizes (carried from 07)?
