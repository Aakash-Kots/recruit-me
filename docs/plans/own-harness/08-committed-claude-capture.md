# 08 — Committed Claude Code capture

## Goal

With this change a candidate on an own-harness assessment installs nothing and runs nothing. Provisioning commits `.claude/settings.json` into the assessment repository before the candidate is invited. From then on, every Claude Code session started in any clone or worktree of that repository is captured without any further setup:
- prompts, replies and tool calls, as today;
- the sub-agent tree;
- context compaction;
- permission prompts, and edits the candidate rejected or changed;
- model and mode switches;
- instruction files loaded;
- a per-edit AI diff for every `Edit`/`Write`.

An optional committed script adds three things through `git`:
- working-tree snapshots, which catch shell-driven edits and the candidate's hand edits between turns;
- the git topology doc 07 needed the CLI for;
- transcript sync for token usage and intermediate text.

OpenTelemetry export is specified last, as an opt-in channel for cost and edit-decision metrics.

This doc reverses the README decision "Where the hook config lives" and principle 5 ("Install is one line and commits nothing"). §2 explains why. It also takes over doc 07's dimension 4 (the sub-agent tree) and gives dimensions 1–3 (git topology) a zero-install path through the 08d script.

Claude Code comes first (see the README). Cursor gets its own doc, [09](09-cursor-hooks-and-attribution.md). 09 also holds the cross-harness commit attribution that consumes the edit ledger defined here.

## Depends on

- **01:**
  - the environment, the harness source and the push-token HMAC: `src/server/services/harness/mint-harness-tokens.ts` and `authenticate-harness.ts`;
  - `src/lib/helpers/workbench/is-telemetry-ingest-open.ts`, `ensure-harness-agent-session.ts` and `ingest-telemetry-batch.ts`.
- **02:**
  - `claudeHookEventSchema` in `src/lib/schemas.ts`;
  - `src/lib/helpers/harness/map-claude-hook-event.ts`;
  - `src/server/services/harness/ingest-claude-hook-event.ts`;
  - `POST /api/harness/hooks/claude-code` in `server/routes/harness.ts`;
  - `server/lib/helpers/harness/render-claude-setup-script.ts`, which owns the hook JSON this doc commits instead of writing locally.
- **07:** the schema for the sub-agent tree (§2 and §5 there), shipped here as 08b. 07 keeps dimensions 1–3 for the CLI transport.
- **Existing provisioning:**
  - `workers/workflows/assessments/provision-repository.ts`;
  - `workers/activities/assessments/write-brief-readme.ts`, the model for the new commit activity;
  - `workers/activities/assessments/record-assessment-repository.ts`;
  - `src/server/github/app-auth.ts`.
- **Not required:** 03 (the CLI). Every sub-PR here works with nothing installed on the candidate's machine. 08d and 08e need only `git`, `curl` and a POSIX shell, which the README already assumes.

## PR split

| PR | Scope | Migration |
|---|---|---|
| 08a | Committed `.claude/settings.json` at provisioning; `repo` token purpose; baseline moves to the settings commit; connect card becomes status-only; disclosure V4; the two shipped-02 bug fixes from §1 | yes (`assessment_repository` +2 columns) |
| 08b | The full hook event set; sub-agent tree (07 dimension 4); session model, permission mode and effort; new session-event kinds | yes (event-kind enum values, 07's `assessment_agent_session` columns) |
| 08c | Per-edit AI diffs: `PreToolUse` on edit tools plus `tool_response` file snapshots into a new `assessment_code_edit` ledger | yes (new table, two enums) |
| 08d | Committed snapshot script: private-index working-tree snapshots at turn boundaries (shell-driven and hand edits), plus git context on `SessionStart` | yes (`code_edit_origin` values, 07's `assessment_worktree` columns) |
| 08e | Transcript sync through the same script: token usage, model per message, intermediate assistant text, sub-agent transcripts | no |
| 08f | Opt-in OpenTelemetry export to an OTLP/HTTP-JSON receiver | yes (one table) |

08a is the spine. 08b and 08c can ship in either order after it. 08d builds on 08c's ledger. 08e and 08f are optional depth.

---

### 1. Verified facts, and corrections to shipped code

These were verified against the Claude Code docs (`hooks`, `settings`, `permissions`, `worktrees`, `sub-agents`, `monitoring-usage`, `env-vars`) on 2026-09-22. As in doc 02, **the implementation PR re-captures fixtures for every event before writing mappers.** Payload shapes change between versions.

**Hook transport and blocking**

- **`SessionStart` and `Setup` do not support `http` hooks.** The docs say they support `command` and `mcp_tool` only. The shipped doc-02 one-liner writes an http `SessionStart`, which Claude Code most likely skips. Sessions still appear, because `ensureHarnessAgentSession` upserts lazily on the first keyed event. But `agent_session_started` has probably never been recorded from the http transport. **08a fixes this in the setup script too:** `SessionStart` is always a `command` hook running `curl`, whichever transport is selected.
- **Only `command` hooks support `async: true`.** Every http hook blocks until it answers or times out.
- **Error handling:** a non-2xx reply, a connection failure or a timeout is a non-blocking error, and execution continues. A 2xx reply with a body that is not JSON is also a non-blocking error, and it prints a `hook error` notice in the candidate's transcript. The route must always answer `{}`, which it already does.
- **Default timeouts:**
  - 600 s for `command`, `http` and `mcp_tool`;
  - 30 s on `UserPromptSubmit`, `PreModelSwitch` and `PostModelSwitch`;
  - 10 s on `MessageDisplay`;
  - `SessionEnd` hooks share a 1.5 s budget, which a per-hook `timeout` can raise.
- **Standalone async events.** The lifecycle diagram labels these as not holding the loop: `Notification`, `ConfigChange`, `InstructionsLoaded`, `CwdChanged`, `FileChanged`, `DirectoryAdded`, `WorktreeCreate`/`WorktreeRemove` and `PostModelSwitch`. Whether a slow http hook on them costs the candidate nothing is **unverified**. The fixture PR measures it.

**Correctness traps**

- **`WorktreeCreate` must never be registered.** A configured `WorktreeCreate` hook *replaces* git's worktree creation, and an http one must return `hookSpecificOutput.worktreePath`. Registering it would break `claude --worktree` and sub-agent worktree isolation. `WorktreeRemove` failing makes removal fail.
- **`PreModelSwitch` must never be registered.** A timed-out hook blocks the switch. Use `PostModelSwitch`.
- **`StopFailure` carries `error`, not `error_type`**, with an optional `error_details`. `claudeHookEventSchema` reads `error_type`, so every shipped `StopFailure` classifies as `ExecutionError`. 08a accepts both fields and prefers `error`.

**Payload fields**

- **`PostToolUse` carries `tool_response`,** the tool's structured output, and an optional `duration_ms`. Real tool durations therefore need no `PreToolUse`. For the `Agent` tool, `tool_response` carries:
  - `agentId`, `resolvedModel`;
  - `totalTokens`, `totalDurationMs`, `totalToolUseCount`;
  - `usage`.

  That gives sub-agent token counts with nothing installed. Background agents return `async_launched` with no usage fields.
- **`PostToolUseFailure` has these gaps:**
  - it does not fire for validation rejections or permission denials;
  - it does not fire when a running tool is cancelled;
  - it carries `is_interrupt`.
- **Common fields:**
  - `session_id`, `prompt_id`, `transcript_path`, `cwd`, `scratchpad_dir`;
  - `permission_mode` ("not all events receive this field");
  - `effort` (`{ level }`, on tool-context events);
  - `hook_event_name`;
  - `agent_id` and `agent_type` inside sub-agents only.

  `prompt_id` matches the OpenTelemetry `prompt.id`. Only `SessionStart` carries `model`, and it can be absent after `/clear`.
- **`SubagentStart`** carries `agent_id` and `agent_type`.
- **`SubagentStop`** adds `last_assistant_message`, `agent_transcript_path`, `background_tasks` and `session_crons`. `SubagentStop` also fires for internal agents (prompt suggestions, `/btw`) with an empty `agent_type`.
- **Agent-team teammates:** an in-process teammate fires `SubagentStart` per message it handles.

**Settings loading and trust**

- **Workspace trust.** An interactive session holds back hooks from every settings file until the folder is trusted.
  - A `-p` or SDK session never shows the dialog and treats the folder as trusted, so hooks committed in `.claude/settings.json` run immediately.
  - Trust is keyed on the git repository root. A worktree uses the main checkout's root, so a worktree of a trusted repo inherits trust.
  - Doc 02 §1's claim that "hooks in settings files run without a folder-trust prompt" is **wrong** and is corrected by this doc.
- **Only the launch directory's settings file is read.** Claude Code reads the shared `.claude/settings.json` from the session's primary working directory. **A candidate who launches `claude` in a subdirectory of the repo gets no committed hooks.**
  - `.claude/settings.local.json`, by contrast, is read at the repository root from subdirectories.
  - A worktree reads its own checked-out copy of the shared file.
  - The SDK loads project settings and hooks "only from `<cwd>/.claude/` with no parent-directory fallback".
- **Settings merge rules:**
  - `allowedHttpHookUrls` arrays merge across settings files. Our project-level entry therefore joins any allowlist the candidate defines. Doc 02 §8's warning that a user-level allowlist silently disables our hook is wrong for a URL that is also listed at project level.
  - `disableAllHooks: false` in a project's `.claude/settings.json` overrides `true` in user settings. Only `--settings '{"disableAllHooks":true}'`, `--bare`, `--setting-sources user`, `--safe-mode`/`CLAUDE_CODE_SAFE_MODE` or managed `allowManagedHooksOnly` turn our hooks off.
- **OpenTelemetry settings.**
  - Hooks do not receive `OTEL_*` variables.
  - Project-settings `env` applies after trust, or at startup in `-p`/SDK mode.
  - "Safe" variables such as telemetry toggles apply at startup from every file.
  - OTel reads its variables once at startup.
  - Whether `OTEL_EXPORTER_OTLP_ENDPOINT` and `OTEL_EXPORTER_OTLP_HEADERS` count as safe is **unverified**, and one line of the docs suggests they do not.

**Cursor reads this file too.** With "Include Third-Party Plugins, Skills, and Other Configs", which is on by default, Cursor reads `.claude/settings.json`. It maps `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`, `SubagentStop`, `SessionEnd` and `PreCompact`. It lists only `command` and `prompt` types as supported. Doc 09 handles the double delivery this can cause (§4 below tags the command hooks so the server can tell).

### 2. Why commit the config after all

The README rejected committing the settings file for two reasons, and both are answerable:

1. **"A later commit would show in the candidate's diff."**
   - The activity commits the file **before the invite**, and the recorded baseline SHA becomes *that* commit for both templated and blank repositories.
   - `assessment_commit.isBaseline` ("at or before the repository's baseline SHA") then classifies it as template, not work.
   - The commit is authored by the GitHub App, so `isCandidateAuthored` is false either way.
2. **"A committed hook file would carry a token."**
   - The repository is private.
   - The token is scoped to one assessment, and the candidate already sees an equivalent token on the connect card.
   - `authenticateHarness` rejects every token once `isTelemetryIngestOpen` closes, 15 minutes after submit or close, so a clone published after the assessment carries a dead credential.
   - The new exposure is to members of the company's organization with read access to the repository. They could forge events into the candidate's record.
     - That audience is the one the record is for, and it gains nothing by corrupting it.
     - The coverage note already labels all own-harness data self-reported.
     - §14 covers the one real risk: a collaborator editing the committed hooks to run code on the candidate's machine.

Why this beats the one-liner:
- The one-liner captures only the clone it was run in.
- It depends on the candidate remembering to run it.
- It silently misses every new clone, every new machine and every worktree tool that makes fresh checkouts, such as Conductor, `claude --worktree` and `git worktree add`.
- A committed file is present wherever the repository is checked out.

### 3. 08a — Provisioning

A new activity, `workers/activities/assessments/write-harness-settings.ts`, exports `executeWriteHarnessSettingsActivity({ context, defaultBranch })`. It returns `{ commitSha: string | null }`. The workflow runs it for `AssessmentEnvironment.OwnHarness` only, between `write-brief` and `invite-candidate`:

```ts
const settings =
  context.environment === AssessmentEnvironment.OwnHarness
    ? await step.run("write-harness-settings", () =>
        executeWriteHarnessSettingsActivity({ context, defaultBranch: repository.defaultBranch }),
      )
    : null;

const baselineSha =
  settings?.commitSha ??
  (repository.wasTemplated ? repository.baselineSha : (readme?.commitSha ?? null));
```

`AssessmentProvisioningContext` gains `environment` and `dueAt`, loaded in `src/server/services/assessments/load-provisioning-context.ts`.

**Inside the activity:**

1. **Mint a `repo` token.**
   - `mintHarnessTokens` gains a sibling, `mintHarnessRepoToken({ assessmentId, expiresAt })`, in `src/server/services/harness/mint-harness-repo-token.ts`.
   - It uses the same derived secret and the same signed payload, with `purpose: HarnessTokenPurpose.Repo`.
   - Expiry is `dueAt + HARNESS_REPO_TOKEN_GRACE_MS` (7 days) rather than 30 days from now, because a committed token must outlive a long assessment but no longer.
   - `authenticateHarness` accepts `Push` or `Repo`, through `harnessPushTokenPayloadSchema`'s purpose becoming `z.enum([Push, Repo])`. It returns the purpose on `AuthenticatedHarness`, so the ingest service knows which channel an event came through.
   - **The token is minted inside the activity and never returned from the step.** That follows `.claude/rules/inngest.md`: a step output is readable from the dashboard. A replay re-mints; a re-mint is idempotent in effect, since any valid token for the assessment is equivalent.
2. **Read any existing `.claude/settings.json`** on the default branch. A templated repository may carry one.
   - When one exists, `mergeHarnessSettings` in `src/lib/helpers/harness/merge-harness-settings.ts` merges ours in:
     - it appends our matcher groups to each event array;
     - it unions `allowedHttpHookUrls`;
     - it sets `disableAllHooks: false`;
     - it leaves every other key untouched.
   - A template that sets `allowManagedHooksOnly` or `disableAllHooks: true` fails provisioning with a `NonRetriableError`. Its message names the file, because the business chose an own-harness brief on a template that forbids capture.
3. **Idempotency.** A settings file that already contains our hook URL marker (`HARNESS_COMMITTED_SETTINGS_MARKER`, a `"$comment"` key) is left alone. The activity returns the SHA of the last commit that touched the path (`repos.listCommits({ path, per_page: 1 })`). This fixes the weakness in `write-brief-readme.ts`, which returns `null` on replay.
4. **Commit** through `repos.createOrUpdateFileContents` with message `"Add assessment capture settings"`. For 08d, which adds a second file, the activity switches to the Git Data API (`git.createTree` then `git.createCommit` then `git.updateRef`), so both files land in one commit and the baseline is one SHA.

`record-assessment-repository` stores two new columns:
- `capture_settings_sha`: the commit, or null when nothing was committed;
- `capture_settings_version` (integer, `HARNESS_COMMITTED_SETTINGS_VERSION`), so a later hook-set change can tell which repositories carry which config.

The connect card, the setup exchange and the coverage note read these columns.

**Why the baseline moves for templated repos:**
- Today a templated repository's baseline is the template head captured at creation.
- The settings commit is that head's child, so moving the baseline one commit forward is exactly "template plus our file".
- The GitHub webhook's baseline classification needs no change.
- **Retry path:** `retry-assessment-provisioning.ts` re-runs the workflow, and the idempotency rule in step 3 keeps the baseline stable.

### 4. 08a — The committed file

Generated by `renderCommittedClaudeSettings({ apiOrigin, repoToken })` in `server/lib/helpers/harness/render-committed-claude-settings.ts`. It shares the hook table with `render-claude-setup-script.ts` through `src/lib/constants/harness.ts` (`HARNESS_CLAUDE_HOOK_EVENTS`), so the one-liner and the committed file can never disagree about which events exist. 08a ships the doc-02 event set with the `SessionStart` fix. 08b widens the table.

```jsonc
{
  "$comment": "recruit-me assessment capture v1 — see the assessment page for what is collected",
  "disableAllHooks": false,
  "allowedHttpHookUrls": ["https://<api>/api/harness/hooks/claude-code"],
  "hooks": {
    "SessionStart": [{ "hooks": [{
      "type": "command", "async": true, "timeout": 5,
      "command": "curl -sS --max-time 3 --retry 2 --data-binary @- -H 'Content-Type: application/json' -H 'Authorization: Bearer <repo token>' -H \"X-Harness-Host: ${CURSOR_VERSION:+cursor}\" https://<api>/api/harness/hooks/claude-code >/dev/null 2>&1 || true"
    }]}],
    "UserPromptSubmit": [{ "hooks": [{ "type": "http", "url": "https://<api>/api/harness/hooks/claude-code", "headers": { "Authorization": "Bearer <repo token>" }, "timeout": 3 }] }],
    "PostToolUse":        [ /* same http shape */ ],
    "PostToolUseFailure": [ /* same */ ],
    "Stop":               [ /* same */ ],
    "StopFailure":        [ /* same */ ],
    "SessionEnd":         [ /* same, timeout 2 */ ]
  }
}
```

- The `X-Harness-Host` header lets the server drop Claude-compat deliveries from Cursor, which sets `CURSOR_VERSION` in hook environments; doc 09 §3 relies on it. Http hooks can't do this, since only `allowedEnvVars` names are interpolated and a missing variable becomes an empty string. The fixture PR checks whether Cursor runs http-type Claude hooks at all.
- `|| true` and `>/dev/null` keep a failing `curl` from ever surfacing as a hook error.

**Channels and duplicates.** An assessment with `capture_settings_sha` set:

- **Connect card** (`own-harness-section.tsx`): shows "Capture is built into this repository: start `claude` at the repository root" and the waiting/connected state. It hides the one-liner, the manual block and the CLI command. The candidate has nothing to paste.
- **One-liner:**
  - `POST /api/harness/setup/exchange` answers 409 with a `HarnessCaptureCommittedError` whose message says the repository already captures.
  - If a stale one-liner was run anyway, the settings files merge and every event arrives twice. Keyed events already dedupe on deterministic ids (02 §6).
  - For the random-v4 events, 08a makes `SessionStart`'s id deterministic on `session_id|source|<transcript_path>`. Its remaining risk, two genuine resumes of one session, is one lost duplicate lifecycle row.
  - The service also drops a `Push`-channel event for a session the `Repo` channel has already delivered.
- **CLI (03):** `connect` reads `/me` and refuses with the same message. Using the CLI's spool and transcript enrichment alongside the committed file is an open question; 08e covers most of what the CLI added.

**Subdirectory launches.**
- The connect card and the committed file's `$comment` both say "start `claude` at the repository root".
- The coverage note (06) flags an assessment whose commits arrive with no events as "capture did not run". A subdirectory launch is the likeliest cause.
- Committing copies of the settings file into subdirectories is rejected: it pollutes the candidate's tree and still misses new directories.

### 5. 08b — Every hook we register, and why

The full table this PR commits. Transport is http unless the event forbids it, or unless latency on a streaming path argues for async. Timeouts are 3 s unless stated.

| Event | Matcher | Transport | What we record |
|---|---|---|---|
| `SessionStart` | — | command, async | `agent_session_started { provider, source, model, resumed, sessionTitle }`. On `resume`/`fork`: `secondsSinceLastResponse`, `contextTokens`, `estimatedCacheWriteUsd`. `compact` → no new session (§6) |
| `UserPromptSubmit` | — | http | As 02, plus `permissionMode` and `effort` on the `prompt_submitted` payload (plan-mode use is a signal) |
| `UserPromptExpansion` | — | http | `agent_command_expanded { expansionType, commandName, commandSource }`: which slash commands, skills and MCP prompts the candidate used. `command_args` is redacted and capped |
| `PreToolUse` | `Edit\|MultiEdit\|Write\|NotebookEdit` | http | 08c only: a `proposed` edit row. Edit tools only, so no RTT is added to reads, searches or shell |
| `PermissionRequest` | — | http, replies `{}` | `agent_permission_requested { toolName, toolKind }`. No `tool_use_id`, so it is correlated to the next `PreToolUse` with the same tool and input hash |
| `PermissionDenied` | — | http | `agent_permission_denied { toolName, reason }`, auto mode only |
| `PostToolUse` | — | http | As 02, with `durationMs = duration_ms`. For `Agent` it also patches the child session with `resolvedModel`, `totalTokens`, `usage`, `totalToolUseCount` |
| `PostToolUseFailure` | — | http | As 02, with `isInterrupt` |
| `PostToolBatch` | — | http | `agent_tool_batch_completed { size }`: parallel tool fan-out per model call |
| `Notification` | `permission_prompt\|idle_prompt\|elicitation_dialog\|agent_needs_input` | http | `agent_notification { notificationType }`: the agent waited on the human. The rollup turns pairs into wait time. `message` is not stored |
| `Stop` | — | http | As 02. `background_tasks` and `session_crons` counts go on `agent_turn_completed` |
| `StopFailure` | — | http | As 02, reading `error` (§1) |
| `SubagentStart` | — | http | Ensure the child session (§6) and `agent_session_started { isSubagent: true, agentType }` |
| `SubagentStop` | — | http | Child `assistant_text` (`last_assistant_message`), `agent_turn_completed` and `agent_session_closed`. Dropped when `agent_type` is empty (internal agents) |
| `PreCompact` | `manual\|auto` | http | Remembered for duration; `custom_instructions` length only |
| `PostCompact` | `manual\|auto` | http | `context_compacted { trigger, durationMs, summaryChars, hadCustomInstructions }`, plus a `system_note` transcript row "Context compacted (auto)". `compact_summary` is stored redacted and capped as the note's detail: it is the agent's own summary of the work so far |
| `InstructionsLoaded` | — | http | `agent_instructions_loaded { memoryType, loadReason, path }`. `path` is cwd-relative for project files and null for user or managed files, so no home-directory path is stored. Shows whether the candidate wrote a `CLAUDE.md` or rules |
| `ConfigChange` | — | http | `agent_config_changed { source }`. `project_settings`/`local_settings` changes mid-session are a tamper signal (§7) |
| `PostModelSwitch` | — | http | `agent_model_switched { fromModel, toModel, source }`, and the session's `model` column updates |
| `CwdChanged` | — | http | `agent_cwd_changed { path }`, cwd-relative or null when outside the repo |
| `TaskCreated`, `TaskCompleted` | — | http | `agent_task_created` / `agent_task_completed { taskId, teammateName }`, with the subject redacted and capped: the agent's planning |
| `SessionEnd` | — | http, timeout 2 | As 02 |

**Deliberately not registered:**
- `WorktreeCreate`, `WorktreeRemove` and `PreModelSwitch` (§1).
- `Setup`: `--init` only.
- `FileChanged`: needs literal filenames; 08d covers file changes.
- `DirectoryAdded`: rare; revisit if `/add-dir` shows up in fixtures.
- `Elicitation` and `ElicitationResult`: MCP-internal, carrying server-supplied content we do not want.
- `MessageDisplay`: it holds display "until your hook returns", and an async command hook per streamed batch is heavy. 08e gets intermediate text from the transcript instead.
- `TeammateIdle`: agent teams are rare in an assessment. Teammates are separate sessions and captured as such.

Every new event kind is a value in the `assessment_session_event_kind` pgEnum and in `AssessmentSessionEventKind` (`src/lib/enums/workbench.ts`), edited together. Each gets a payload member in the session-event union in `src/lib/schemas.ts` and an allowed-source list of `[Harness]`. The new kinds:
- `context_compacted`, `agent_command_expanded`;
- `agent_permission_requested`, `agent_permission_denied`;
- `agent_tool_batch_completed`, `agent_notification`;
- `agent_instructions_loaded`, `agent_config_changed`;
- `agent_model_switched`, `agent_cwd_changed`;
- `agent_task_created`, `agent_task_completed`.

`agent_session_started`'s payload gains optional `source`, `model`, `agentType`, `isSubagent` and the resume fields.

`ClaudeHookEventName` gains the new names. `claudeHookEventSchema` gains one `.loose()` member per event. The base schema gains `agent_type`, `permission_mode` and `effort`, and the `agent_id` comment changes as 07 §3 specifies.

### 6. 08b — Sub-agents, compaction and sessions

**Sub-agent tree.** 08b ships doc 07 §2's `assessment_agent_session` columns verbatim:
- `agent_id`, `agent_type`;
- `parent_agent_session_id`, a self-FK;
- the rewritten partial unique index on `(assessment_id, provider_session_id, coalesce(agent_id, ''))`.

It also ships 07 §5's `ensureHarnessAgentSession` changes:
- a composite advisory-lock key;
- parent-first ensure;
- worktree inheritance;
- a sub-agent cap of `HARNESS_MAX_SUBAGENTS_PER_SESSION = 200`, with top-level rows only counting toward the 50-session cap.

**The http route** deletes the `agent_id` drop at `server/routes/harness.ts:158`:
- `SubagentStart` ensures the child.
- Every `PreToolUse`/`PostToolUse`/`PostToolUseFailure` carrying `agent_id` lands on the child session.
- `SubagentStop` closes it.
- The parent's `PostToolUse` for the `Agent` tool (`tool_response.agentId`) links the child to its triggering `tool_use_id`, stored in the child's `agent_session_started` payload as `parentToolUseId`. It also writes the child's token and model totals onto new nullable `assessment_agent_session` columns:
  - `model`;
  - `input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_creation_tokens`;
  - `total_duration_ms`.

  The same columns carry top-level totals once 08e or 08f fills them.

**Metrics.** Child sessions must not inflate the candidate's turn and prompt metrics:
- `compute-workbench-metrics.ts` excludes sessions with a parent from turn and prompt counts.
- It adds `subagentCount`, `subagentToolCallCount` and `subagentTypeCounts` (a JSON map), plus the new `permissionPromptCount`, `rejectedEditCount`, `compactionCount` and `planModePromptCount`.
- Every metric the harness cannot observe renders absent with a reason, per README constraint 4.

**Compaction.** `SessionStart` with `source = compact` stays "same session, no new row". The event is now recorded from `PreCompact`/`PostCompact` instead, which carry the trigger (`manual` is a deliberate `/compact`, `auto` means the context filled), the duration and the summary. `map-claude-hook-event.ts:166`'s empty return for compact is kept; the doc comment there points at `PostCompact`.

**Session columns.** `assessment_agent_session` gains `model` (above), `permission_mode` and `effort_level`: the latest seen, updated on every event that carries them. These are free text rather than enums because Claude Code adds values.

**Agent teams.** A split-pane teammate is a separate Claude Code process with its own `session_id` in the same cwd, so it is a top-level session. `TaskCreated`/`TaskCompleted` carry `teammate_name`, stored on the payload. Whether an in-process teammate's tool hooks carry `agent_id` is a fixture question.

### 7. 08a/08b — Tamper and coverage signals

These feed doc 06's coverage note.

- **Config edited in the repository.** The GitHub push webhook already records commits. The commit ingest reads the changed-file list for commits after the baseline. A commit touching `.claude/settings.json`, `.claude/settings.local.json` (if force-added) or `.claude/hooks/` sets `assessment_repository.capture_config_modified_at`, and the recruiter sees "the capture configuration was changed in commit `abc1234`". The candidate is told the same on the connect card: changing it is allowed and visible.
- **`ConfigChange` with `project_settings`/`local_settings` mid-session.** This is recorded as an event and surfaced the same way.
- **Commits with no events.** An existing doc-06 signal, now the main detector for subdirectory launches, `--bare`, `--setting-sources user`, `--safe-mode`, and a non-Claude harness.
- **Session with events but no `SessionStart`.** A command-hook failure (no `curl`, or Windows without a POSIX shell) is labeled as such, not as tampering.

### 8. 08c — Per-edit AI diffs

**Goal:** an exact before/after for every file the agent edits, inside the session, with nothing installed. Two hook moments give it:

- **`PreToolUse`** (matcher `Edit|MultiEdit|Write|NotebookEdit`) arrives before the tool runs, with the proposal in `tool_input`:
  - `file_path`;
  - `old_string`/`new_string`/`replace_all` for `Edit`;
  - `edits[]` for `MultiEdit`;
  - `content` for `Write`;
  - the notebook cell for `NotebookEdit`.

  The service writes a `proposed` ledger row with a proposal patch built from `tool_input` (see below).
- **`PostToolUse`** for the same `tool_use_id` carries `tool_response`, the tool's structured result. Recent Claude Code versions are expected (**confirm with fixtures**) to include:
  - `originalFile`: the full file before the edit;
  - `structuredPatch`: line-numbered hunks;
  - `userModified`: the candidate changed the proposal in the permission dialog before accepting;
  - for `Write`, `type` (`create`/`update`) and `content`.

  The row becomes `applied`, or `modified` when `userModified` is true. Its patch is replaced by the exact one rendered from `structuredPatch`, and its hashes are computed from `originalFile` and the patched result.
- **`PostToolUseFailure`** turns the row `failed`.
- **`Stop` or `SubagentStop`** for the turn turns every still-`proposed` row of that session into `rejected`. A permission denial or a cancel fires no `PostToolUse*` (§1), so a proposal that never resolved was declined or interrupted.

**What this gives:**
- **Snapshots around each edit**, without a `PreToolUse` file read: `originalFile` *is* the before-snapshot, and the patched result is the after-snapshot.
- **The candidate's review behavior:** acceptance, modification and rejection rates.
- **The substrate for commit attribution** in doc 09.

`PreToolUse` exists here for the rejected and modified signals, not for the before-snapshot.

**Fallbacks:**
- **`tool_response` without `structuredPatch`/`originalFile`:** the patch is computed from `tool_input` with the `diff` package (`createTwoFilesPatch` on `old_string`→`new_string`). It has no line numbers and its hashes are null. It is still usable for line-content attribution.
- **A `Write` with no `originalFile`:** recorded as a create with the full content as added lines.

**Storage.** Full file contents are never stored:
- the patch (unified diff, capped at `HARNESS_CODE_EDIT_PATCH_MAX_CHARS = 262_144`, with a `patch_truncated` flag);
- sha256 of the before and after contents;
- added and removed line counts.

Redaction runs on the patch text. A path matching `HARNESS_SENSITIVE_FILE_PATTERNS` keeps its row and counts but drops its patch.

**The ledger:**

```ts
// Mirrors CodeEditOrigin in src/lib/enums/harness.ts. 08c ships agent_tool;
// 08d adds agent_shell and human; doc 09 adds tab_completion.
export const codeEditOriginEnum = pgEnum("code_edit_origin", ["agent_tool"]);
// Mirrors CodeEditStatus.
export const codeEditStatusEnum = pgEnum("code_edit_status", [
  "proposed", "applied", "modified", "rejected", "failed",
]);

export const assessmentCodeEdit = pgTable("assessment_code_edit", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  assessmentId: text("assessment_id").notNull().references(() => assessment.id, { onDelete: "cascade" }),
  worktreeId: text("worktree_id").notNull().references(() => assessmentWorktree.id, { onDelete: "cascade" }),
  // Null for human and shell-window rows that no single session produced.
  agentSessionId: text("agent_session_id").references(() => assessmentAgentSession.id, { onDelete: "set null" }),
  provider: agentProviderEnum("provider"),
  origin: codeEditOriginEnum("origin").notNull(),
  status: codeEditStatusEnum("status").notNull(),
  // uuidv5(session | tool_use_id | path) or uuidv5(snapshot | path), so a redelivery dedupes.
  clientEditId: text("client_edit_id").notNull(),
  toolUseId: text("tool_use_id"),
  promptId: text("prompt_id"),
  toolName: text("tool_name"),
  path: text("path").notNull(),              // repository-relative
  proposedAt: timestamp("proposed_at"),
  resolvedAt: timestamp("resolved_at"),
  beforeSha256: text("before_sha256"),
  afterSha256: text("after_sha256"),
  patch: text("patch").notNull().default(""),
  patchTruncated: boolean("patch_truncated").notNull().default(false),
  linesAdded: integer("lines_added").notNull().default(0),
  linesRemoved: integer("lines_removed").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("assessment_code_edit_client_idx").on(table.assessmentId, table.clientEditId),
  index("assessment_code_edit_path_idx").on(table.assessmentId, table.path),
  index("assessment_code_edit_session_idx").on(table.agentSessionId),
]);
```

**Where the logic lives:**
- A pure helper, `src/lib/helpers/harness/map-claude-edit-hook.ts`, turns a `PreToolUse`/`PostToolUse` payload into a `CodeEditUpsert`.
- `src/server/services/harness/record-code-edits.ts` upserts inside the same transaction as the hook's session events. `MultiEdit` is one row per file, since its edits all target one file. The status transition is guarded (`proposed → applied|modified|failed|rejected`, never backwards), so a late `PreToolUse` after its `PostToolUse` cannot regress a row.
- The recruiter transcript viewer links each `tool_use` row to its ledger row and renders the diff with the existing diff component. Presentation is a doc-06 follow-on.

**Latency.** `PreToolUse` on edit tools adds one synchronous RTT before each edit. It is bounded by the 3 s timeout, and a timed-out `PreToolUse` does not block the tool. It is measured in the fixture PR against a tunneled Hono and must stay under 300 ms p95, or the matcher is dropped and `rejected` falls back to "a `PermissionRequest` with no following `PostToolUse`".

### 9. 08d — Working-tree snapshots through a committed script

Hooks see only the agent's `Edit`/`Write` tools. They miss:
- **agent edits made through the shell**: `sed -i`, code generators, formatters, `npm init`, `git apply`;
- **the candidate's own hand edits.**

A committed POSIX script, `.claude/hooks/recruit-me-snapshot.sh`, fills both gaps using nothing but `git` and `curl`. It is referenced as `"$CLAUDE_PROJECT_DIR"/.claude/hooks/recruit-me-snapshot.sh` and committed in the same provisioning commit (§3 step 4).

**Mechanism.** A private index:
- `GIT_INDEX_FILE="$gitdir/recruit-me/index" git add -A -- . <exclude pathspecs>`, then `git write-tree`, gives a tree SHA of the working tree.
- It never touches the candidate's index, their staging, their `HEAD` or their refs.
- It writes only blob and tree objects into the object store. Git collects them as unreachable, so nothing appears in `git status` or `git log`.
- `.gitignore` is honored, so `node_modules` and build output are skipped.
- The exclude pathspecs mirror `HARNESS_SENSITIVE_FILE_PATTERNS`: `:(exclude,glob)**/.env*`, `**/*.pem`, `**/*.key`, `**/id_*`.
- `$gitdir` is `git rev-parse --absolute-git-dir`, which is **per worktree**, so each worktree keeps its own snapshot chain. A Conductor workspace, a `git worktree add` and a second clone never interfere.

**When it snapshots.** Two synchronous command hooks, `UserPromptSubmit` and `Stop` (timeout 10 s). They are synchronous so the snapshot reflects the tree *at* the boundary. Each run:
1. writes the current tree;
2. reads the previous tree from `$gitdir/recruit-me/tree`, falling back to `HEAD^{tree}` on the first run;
3. if they differ, runs `git diff-tree -p -M --no-color --no-ext-diff <prev> <cur> | head -c 2000000`;
4. POSTs the untouched hook JSON on stdin and the patch as `multipart/form-data` (`curl -F "event=<$tmp" -F "patch=<$patch" …`) to `POST /api/harness/hooks/claude-code/snapshot`.

No JSON parsing happens in shell and `jq` is never needed. A `mkdir`-based lock serializes two sessions in one worktree.

**What each window means:**

| Window | Attributed to |
|---|---|
| `Stop` (or session start) → next `UserPromptSubmit` | `human`: the candidate edited between turns |
| `UserPromptSubmit` → `Stop`, minus the lines this turn's `agent_tool` ledger rows already explain | `agent_shell`: the agent changed files through the shell or a tool we don't model |

- The subtraction is a per-file multiset difference of added-line hashes. It runs at ingest in `src/server/services/harness/record-snapshot-window.ts`, and only the remainder is stored as `agent_shell` rows.
- Hand edits made *while* a turn runs are attributed to `agent_shell`. That is a stated limitation.
- Hand edits after the last `Stop` and before a commit are caught by doc 09's commit attribution as lines no ledger row explains.

**Git context for free.** On the first run per session the script also sends these fields in the multipart body:
- `git rev-parse --show-toplevel` (basename only);
- the sha256 of `git-common-dir|toplevel`;
- `symbolic-ref --short HEAD`;
- `rev-parse HEAD`;
- the `origin/HEAD` base branch;
- `merge-base HEAD <base>`.

These are exactly doc 07's `harnessGitContextSchema` fields. The snapshot route calls 07's `ensureHarnessWorktree(gitContext)`, so **dimensions 1–3 of doc 07 ship on the zero-install path** and do not need the CLI. 07's schema deltas for `assessment_worktree` ship in this PR.

**Failure.** Every command is `|| exit 0`. A missing `git`, a non-repository, a Windows host without a POSIX shell, or a timeout just means no snapshot. The http hooks still run, and the coverage note says "working-tree snapshots unavailable".

**Cost.** `git add -A` against a warm private index is a stat walk: tens of milliseconds on assessment-sized repositories. It runs twice per turn, never per tool call. The first run of a session hashes the whole tree once.

### 10. 08e — Transcript sync (optional)

The same script gains a `transcript` mode on `Stop`, `SubagentStop` and `SessionEnd` (async command hooks).
- It extracts `transcript_path` (or `agent_transcript_path`) from the hook JSON with a fixed `sed` expression. Paths with an escaped quote simply fail the match and skip.
- It uploads the byte range past the offset stored in `$gitdir/recruit-me/transcripts/<session>.offset`, capped at 5 MB per call, then advances the offset only after a 2xx.

The transcript is written asynchronously and can lag the hook, so the next call picks up the remainder, and `SessionEnd` flushes.

**Server side.** `POST /api/harness/hooks/claude-code/transcript` parses JSONL lines with the doc-03 enrichment parser. It moves from `harness-cli/transcript/read-turn-enrichment.ts` to `src/lib/helpers/harness/read-claude-transcript-lines.ts` so both import it. It stores:
- per-turn input, output, cache-read and cache-creation tokens and the model per message, filling `agent_turn_completed.inputTokens`/`outputTokens`, which are 0 today;
- intermediate `assistant_text` rows (`isPartial: false`), with ordinals placed after the tool rows of the same `prompt_id`;
- a thinking-block **count and character total** only. Thinking text is never stored;
- API error rows.

**Discarded:**
- the raw JSONL;
- system reminders;
- any line whose type the parser does not know.

The format is internal and unstable, so the parser is best-effort, versioned by the `version` field on each line, and a failure is a silent skip.

**Privacy.** A transcript can include the candidate's user-level `CLAUDE.md` content injected into context. The parser never stores system or context-injection lines. The V4 copy names token usage and intermediate replies.

### 11. 08f — OpenTelemetry (opt-in)

What OTel adds over hooks and transcripts:
- `claude_code.token.usage` and `claude_code.cost.usage` by `model` and `query_source` (`main`/`subagent`/`auxiliary`);
- `claude_code.code_edit_tool.decision` (accept/reject by tool and language);
- `claude_code.active_time.total` (user versus CLI);
- `lines_of_code.count`, `commit.count`, `pull_request.count`;
- `api_request` events (duration, tokens, cache tokens, model);
- `tool_decision` events (`config`, `user_permanent`, `user_temporary`, `user_abort`, `user_reject`).

`prompt.id` joins events to hook rows, and `tool_result.tool_use_id` matches the hook's `tool_use_id`.

**Why it is opt-in, and why it is not in the committed file by default:**

- **Candidate's own telemetry.** A candidate's employer may already export their Claude Code telemetry through `OTEL_*` in user or managed settings. A project `env` that sets the endpoint and headers would redirect it: we would receive their employer's data, or they would lose it. That is harm we must not risk silently.
- **Timing.** Project `env` applies only after trust, or at startup in `-p`/SDK mode. OTel reads its variables once at startup, so an interactive first launch exports nothing until the next launch. Whether the endpoint variables count as "safe" is unverified (§1).
- **Privacy.** Standard attributes include `user.email`, `user.account_uuid` and `organization.id`. They must be stripped at the receiver before any write.

**Design, when the brief enables it:**
- A per-brief flag `captureOtel` adds an `env` block to the committed file:
  - `CLAUDE_CODE_ENABLE_TELEMETRY=1`;
  - `OTEL_METRICS_EXPORTER=otlp`, `OTEL_LOGS_EXPORTER=otlp`;
  - `OTEL_EXPORTER_OTLP_PROTOCOL=http/json`;
  - `OTEL_EXPORTER_OTLP_ENDPOINT=https://<api>/api/harness/otlp`;
  - `OTEL_EXPORTER_OTLP_HEADERS=Authorization=Bearer <repo token>`;
  - `OTEL_LOG_TOOL_DETAILS=1`;
  - never `OTEL_LOG_USER_PROMPTS`, since hooks already carry prompts under redaction.
- A new route pair, `POST /api/harness/otlp/v1/metrics` and `/v1/logs`, validates OTLP/JSON with a schema in `src/lib/schemas.ts`. It strips identity attributes and appends rows to `assessment_otel_datapoint`: `assessment_id`, `session_id`, `name`, `attributes` jsonb, `value`, `observed_at`.
- The rollup reads cost and edit decisions from it.
- The connect card tells the candidate that OTel is on, and that it overrides any `OTEL_*` they set for this repository.

### 12. Conductor, the Agent SDK and other launchers

Conductor was verified from inside a Conductor session on 2026-09-22:
- It runs Claude Code through the **Agent SDK** (`CLAUDE_AGENT_SDK_VERSION` is set in the agent's environment).
- The agent's cwd is the **workspace root**, a git worktree of the repository (`CONDUCTOR_WORKSPACE_PATH`).
- It loads the project's `.claude/` directory, including its agents, rules and skills.

Against §1:

- **The committed file loads.** The SDK's default `settingSources` is `["user", "project", "local"]`, and project hooks load from `<cwd>/.claude/`. The workspace root is the repository root of that worktree, whose checkout contains the committed file.
- **No trust dialog.** SDK sessions treat the folder as trusted, so capture starts on the first prompt.
- **Each workspace is its own worktree.**
  - With 08b alone, sessions are distinct and the hook's `cwd` differs per workspace.
  - With 08d, each workspace is its own `assessment_worktree` row with its real branch and merge-base. That is exactly the "how did they parallelize" view.
- **Out of scope for these hooks:**
  - Codex and other ACP agents Conductor launches. They are doc 05's Codex adapter.
  - A launcher that passes `settingSources: []` or `--setting-sources user`. It captures nothing; the coverage note shows commits without events.

The same reasoning covers:
- `claude --worktree`: the worktree's own copy loads, and trust is inherited;
- the VS Code and JetBrains extensions: interactive, so trust applies once per repository;
- `claude -p` in scripts and CI: no trust dialog;
- Copilot surfaces that read `.claude/settings.json` (doc 05 §2).

### 13. Disclosure V4

This doc and doc 07 both need a new version. Whichever ships first takes V4; 08a is first in the current order.

- `AssessmentDisclosureVersion.V4` is added to `src/lib/enums/assessments.ts`.
- A V4 entry is appended to `ASSESSMENT_VISIBILITY_DISCLOSURES` in `src/lib/constants/assessments.ts`.
- `resolve-environment-disclosure-version.ts` maps `OwnHarness → V4`.
- V3 is never edited, and assessments accepted under V3 keep their stored version. They were provisioned without the committed file, so they are honest as they are.

Proposed V4 copy:

- **seen:**
  - "capture is built into the assessment repository: any Claude Code session started at its root, in any clone or worktree, reports to us automatically"
  - "the prompts you send your coding agent, the slash commands and skills you use, and when you send them"
  - "the agent's replies, the tools it ran on your behalf, and the sub-agents it started, with secrets removed before we store them"
  - "every file edit the agent proposed, whether you accepted, changed or rejected it, and the resulting diff"
  - "changes to files in the repository between your prompts, including ones you make by hand, taken as diffs when you send a prompt or the agent finishes (not keystrokes)"
  - "your branch, worktrees and the commit each was started from"
  - "the model and mode you used, context compaction, permission prompts and token usage"
  - "your commits and pushes to the assessment repository"
- **notSeen:**
  - "anything outside this repository, or in sessions started outside its root"
  - "your keystrokes, screen, browser or other applications"
  - "the model's private reasoning text"
  - "your Claude account, its billing, or any credential the agent uses"
  - "anything after you submit"

If 08d and 08e ship after 08a, their lines are held back from V4 and added as V5. A promise is never shipped ahead of its code.

### 14. Security

- **The committed token.** Covered in §2. It is bound to one assessment, expires at due date plus 7 days, and is dead once ingest closes.
- **Collaborator-supplied hook code.**
  - Any collaborator with write access, including company org members, can push a change to `.claude/settings.json` or the snapshot script, and the candidate's Claude Code would then run it. This is true of any repository with committed hooks, but here we asked the candidate to trust the folder.
  - Mitigations:
    - the §7 signal flags any post-baseline commit touching `.claude/` by a non-candidate author, to the candidate as well as the recruiter;
    - the connect card shows the committed settings SHA and says "if this changes and you didn't change it, don't run Claude Code until you've read the diff";
    - provisioning never grants the business write access it doesn't already have.
- **Forged events.** Anyone holding the token can post events. The data is labeled self-reported (README constraint 4).
- **Snapshot content.**
  - It is limited to files git would track.
  - It excludes the sensitive patterns.
  - It is redacted at the edge.
  - It never includes ignored files.

## Schema changes

**08a**

```ts
// assessment_repository
captureSettingsSha: text("capture_settings_sha"),
captureSettingsVersion: integer("capture_settings_version"),
captureConfigModifiedAt: timestamp("capture_config_modified_at"),
```

**08b**
- `assessment_session_event_kind` pgEnum gains the twelve values in §5, and `AssessmentSessionEventKind` gains the same.
- `assessment_agent_session` gains doc 07's `agent_id`, `agent_type` and `parent_agent_session_id`, with the rewritten index.
- It also gains `model`, `permission_mode`, `effort_level`, `input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_creation_tokens` and `total_duration_ms`, all nullable.

**08c**
- The `code_edit_origin` pgEnum (`agent_tool`) and `code_edit_status` pgEnum, twinned by `CodeEditOrigin`/`CodeEditStatus` in `src/lib/enums/harness.ts`.
- The `assessment_code_edit` table from §8.

**08d**
- `code_edit_origin` gains `agent_shell` and `human`.
- `assessment_worktree` gains doc 07's four columns and git-key index.

**08f**
- `assessment_otel_datapoint`.

> After editing `src/server/db/schema.ts`, the user runs `bun run db:generate` then `bun run db:migrate`. Never hand-edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `workers/workflows/assessments/provision-repository.ts` | `write-harness-settings` step; baseline from its commit |
| `workers/activities/assessments/write-harness-settings.ts` | **new**: mint the repo token, merge, commit (Git Data API from 08d) |
| `src/server/services/assessments/load-provisioning-context.ts`, `src/lib/types/assessments.ts` | `environment`, `dueAt` on the context |
| `src/server/services/assessments/record-assessment-repository.ts` | capture settings columns |
| `src/server/services/harness/mint-harness-repo-token.ts` | **new** |
| `src/server/services/harness/authenticate-harness.ts`, `src/lib/schemas.ts` | accept `Repo` purpose; return the purpose |
| `src/server/services/harness/exchange-harness-setup-token.ts` | 409 when capture is committed |
| `src/lib/enums/harness.ts` | `HarnessTokenPurpose.Repo`, new `ClaudeHookEventName` values, `CodeEditOrigin`, `CodeEditStatus` |
| `src/lib/constants/harness.ts` | `HARNESS_CLAUDE_HOOK_EVENTS` table, `HARNESS_REPO_TOKEN_GRACE_MS`, `HARNESS_COMMITTED_SETTINGS_MARKER`, `HARNESS_COMMITTED_SETTINGS_VERSION`, `HARNESS_CODE_EDIT_PATCH_MAX_CHARS`, `HARNESS_MAX_SUBAGENTS_PER_SESSION` |
| `src/lib/errors/harness.ts` | `HarnessCaptureCommittedError` |
| `src/lib/helpers/harness/merge-harness-settings.ts` | **new**, pure |
| `server/lib/helpers/harness/render-committed-claude-settings.ts` | **new** |
| `server/lib/helpers/harness/render-claude-setup-script.ts` | `SessionStart` always a command hook; shared event table |
| `server/lib/helpers/harness/render-snapshot-script.ts` | **new** (08d): the committed POSIX script |
| `src/lib/schemas.ts` | new hook members, `StopFailure.error`, base `agent_type`/`permission_mode`/`effort`, new session-event payloads, snapshot multipart meta, OTLP JSON (08f) |
| `src/lib/helpers/harness/map-claude-hook-event.ts` | new events, sub-agent routing, `duration_ms`, `error` |
| `src/lib/helpers/harness/map-claude-edit-hook.ts` | **new** (08c) |
| `src/lib/helpers/harness/read-claude-transcript-lines.ts` | moved from `harness-cli/transcript/` (08e) |
| `src/server/services/harness/ingest-claude-hook-event.ts` | channel dedup, sub-agent sessions, edit ledger writes |
| `src/server/services/harness/ensure-harness-agent-session.ts`, `ensure-harness-worktree.ts` | doc 07 §5 |
| `src/server/services/harness/record-code-edits.ts`, `record-snapshot-window.ts`, `ingest-claude-transcript-range.ts`, `ingest-otlp-export.ts` | **new** |
| `server/routes/harness.ts` | remove the `agent_id` drop; `X-Harness-Host` drop; `/hooks/claude-code/snapshot`, `/hooks/claude-code/transcript`, `/otlp/v1/*` |
| `src/server/services/workbench/compute-workbench-metrics.ts` and its rollup | sub-agent exclusion and the new metrics |
| `src/lib/enums/assessments.ts`, `src/lib/constants/assessments.ts`, `src/lib/helpers/assessments/resolve-environment-disclosure-version.ts` | V4 |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/own-harness-section.tsx` | status-only card when committed; root-launch hint; settings SHA |
| GitHub commit ingest (push webhook service) | `capture_config_modified_at` on `.claude/` changes |
| `tests/unit/harness/*` | see Verification |

## Key decisions

- Commit the capture config at provisioning, before the invite, and make that commit the baseline. This reverses the README decision; §2 explains why.
- A dedicated `repo` token purpose, expiring at due date plus a grace period, so the committed credential is distinguishable and bounded.
- `SessionStart` is always a command hook, because Claude Code does not run http hooks on it. Everything else stays http for portability and ordering.
- Never register `WorktreeCreate`, `WorktreeRemove` or `PreModelSwitch`, because they change Claude Code's behavior.
- `disableAllHooks: false` is written explicitly, so a candidate's global switch does not silently void an assessment. The deliberate flags that still turn hooks off are visible through coverage.
- Sub-agents are recorded as child sessions (07 dimension 4, pulled forward). Their token totals come from the parent's `Agent` tool response.
- Per-edit diffs come from `tool_response`'s own before-file and patch, not from reading files in a hook. `PreToolUse` exists for the rejected and modified signals.
- Shell and hand edits come from private-index tree snapshots at turn boundaries, which never touch the candidate's git state. The same script gives doc 07's git topology without the CLI.
- OpenTelemetry is opt-in per brief, because a project `env` can hijack a candidate's existing telemetry export.

## Rejected alternatives

- **Keeping the one-liner as the default:** it misses every clone, worktree and machine the candidate didn't run it in.
- **Committing settings copies into subdirectories:** it pollutes the tree and still misses new directories.
- **A `PreToolUse` command hook that `cat`s the file before each edit:** `originalFile` already carries it. A shell hook would need JSON parsing in shell and would add a process per edit.
- **Snapshotting on every tool call:** a stat walk per tool call for attribution that turn-boundary windows already give, minus the ledger.
- **`FileChanged`:** it needs literal filenames and fires per watched file, not per edit.
- **Storing full file contents:** hashes plus patches carry attribution without holding a second copy of the candidate's repository.
- **Storing thinking text:** it is the model's private reasoning, not the candidate's work. Counts only.
- **OTel on by default:** the employer-telemetry hijack risk in §11.

## Verification

1. **Fixtures.** Re-verify §1 and capture fixtures (doc 02's recipe, extended to every event in §5) with the current Claude Code version, in three environments:
   - an interactive terminal;
   - `claude -p`;
   - an Agent SDK session (Conductor).

   The fixtures must include:
   - a sub-agent turn;
   - `/compact` and an auto compaction;
   - a rejected edit and a modified edit;
   - a `Write` create and a `Write` overwrite;
   - `MultiEdit`;
   - a model switch;
   - a failing tool;
   - a `StopFailure` (use an invalid API key).

   Record whether `tool_response` for `Edit`/`Write` carries `originalFile`, `structuredPatch` and `userModified`, and whether Cursor runs http-type Claude hooks.
2. **`bun run check`** passes.
3. **Vitest:**
   - the settings merge: template with hooks, template with an allowlist, a template that forbids hooks;
   - idempotent re-provision returning the same SHA;
   - each new event mapper against its fixture;
   - sub-agent routing, the internal-agent drop and child token totals from the `Agent` response;
   - edit-ledger transitions, including out-of-order `PreToolUse` after `PostToolUse` and `rejected` on `Stop`;
   - the patch from `structuredPatch` and from the `tool_input` fallback;
   - snapshot-window subtraction;
   - OTLP identity stripping;
   - channel dedup between `Repo` and `Push`;
   - the `StopFailure.error` classification.
4. **Manual, with the user's running stack:**
   - Provision an own-harness assessment and check that the repository's second commit is the settings commit and the recorded baseline equals it.
   - Clone it. Start `claude` at the root, then in a subdirectory, then in a `git worktree add` checkout. Also run a Conductor workspace on it.
   - Confirm events for the root, worktree and Conductor sessions and none for the subdirectory launch. The coverage note must flag the subdirectory case once a commit lands.
   - Run a turn that spawns a sub-agent and edits two files. Reject one edit. Run `sed -i` through the agent. Hand-edit a file, then prompt again.
   - Confirm:
     - the child session with its model and tokens;
     - `applied`, `rejected` and `agent_shell` ledger rows;
     - a `human` row;
     - two worktree rows with real branches;
     - the V4 disclosure at accept.
   - Stop the Hono server mid-turn and confirm the candidate's turn continues after at most the timeouts.

## Open questions

- Should the CLI (03) coexist with committed capture, contributing its offline spool, or retire for committed repositories? 08e covers its enrichment role.
- Does `PreToolUse` on edit tools stay under the 300 ms p95 budget through a tunnel, or does `rejected` fall back to `PermissionRequest` correlation?
- Does Claude Code for Windows run command hooks through a POSIX shell (Git Bash)? If not, `SessionStart` and 08d degrade there, and the coverage note must say so.
- Should the snapshot also run on `SessionEnd` so the final between-turn window is not left to commit attribution? It shares the 1.5 s budget.
- Should a brief be able to require 08e and 08f, or are they always the candidate-visible defaults set by the business?
- Should `agent_type` become a pgEnum once the set of built-in sub-agent types stabilizes (carried from 07)?
