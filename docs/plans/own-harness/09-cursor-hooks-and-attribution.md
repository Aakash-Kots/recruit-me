# 09 — Cursor hooks and code attribution

## Goal

**Attribution.** Every line a candidate commits to an own-harness assessment repository gets attributed to how it was produced:
- the coding agent's edit tools;
- the agent through the shell;
- inline completion (Cursor Tab);
- the candidate's own hand;
- unknown.

The per-commit and per-assessment shares render beside the commit list.

**Cursor capture.** Cursor candidates get the same zero-install capture Claude Code candidates get from doc 08. Provisioning commits `.cursor/hooks.json` and a POSIX script. That captures:
- Agent sessions, prompts, replies and thinking duration;
- tool calls, shell and MCP use;
- sub-agents and compaction;
- every Agent edit and **every accepted Tab completion**, into doc 08's `assessment_code_edit` ledger.

**Split.**
- **09a** is the harness-agnostic attribution engine. It works for Claude Code alone and can ship right after 08c.
- **09b** is the Cursor adapter. It supersedes doc 05 §3.

## Depends on

- **[08a](08a-committed-settings-provisioning.md):**
  - committed-config provisioning (`workers/activities/assessments/write-harness-settings.ts`);
  - the `repo` token purpose;
  - the baseline-at-settings-commit rule;
  - the tamper signal for post-baseline changes under `.claude/`, which 09b extends to `.cursor/`.
- **[08c](08c-per-edit-ai-diffs.md) and [08d](08d-working-tree-snapshots.md):** the `assessment_code_edit` ledger, `CodeEditOrigin`, `CodeEditStatus`, and the snapshot script mechanism (private index, turn-boundary windows) that 09b reuses.
- **[08b](08b-full-hook-set-and-subagents.md):** the sub-agent session tree, and the new session-event kinds Cursor maps onto.
- **Existing commit ingest:**
  - `workers/activities/assessment-activity/apply-push-webhook.ts`, `ingest-assessment-commits.ts`, `reconcile-commits.ts`;
  - `src/server/services/assessment-activity/upsert-commits.ts`;
  - the `assessment_commit` table (`isBaseline`, `isCandidateAuthored`, `isMergeCommit`, additions and deletions, no patches).
- **Existing provider enum:** `agent_provider` pgEnum and `AgentProviderKind` (`src/lib/enums/workbench.ts`), currently `claude_code` and `copilot`.

---

### 1. Verified Cursor facts

Checked against `cursor.com/docs/agent/hooks`, `third-party-hooks`, `cli/reference/configuration`, `account/teams/ai-code-tracking-api` and the Cursor forum on 2026-09-22. Cursor ships quickly. **The implementation PR re-captures fixtures for every event first**, on the current Cursor IDE and on `cursor-agent`.

**Configuration and hook types**
- **Config.** Project hooks live in `.cursor/hooks.json`:

  ```jsonc
  { "version": 1, "hooks": { "<event>": [{ "command": "...", "timeout": 5, "matcher": "..." }] } }
  ```

  Project hooks run from the project root. User hooks live in `~/.cursor/hooks.json` and enterprise hooks in a system path.
- **Hook types.** `command` (the default) and `prompt` only. **There is no http type**, so every Cursor hook is a process that must `curl`.
- **Trust.** Project hooks "run in trusted workspaces". IDE workspace trust is **off by default**, so they effectively run automatically. The CLI needs `--trust` in an untrusted workspace for non-interactive runs.
- **Failure.** A hook that exits non-zero, times out or prints bad JSON fails open; only permission hooks can block. The default timeout is not documented, so we always set `timeout` explicitly.

**Payloads**
- **Common input fields:**
  - `conversation_id`, `generation_id`;
  - `model`, `model_id`;
  - `hook_event_name`, `cursor_version`;
  - `workspace_roots[]`;
  - `user_email` (nullable; **we never store it**);
  - `transcript_path` (only when transcripts are enabled).

  Hook processes also get `CURSOR_VERSION`, `CURSOR_PROJECT_DIR` and related variables.
- **Session events:**
  - `sessionStart`: `session_id`, `is_background_agent`, `composer_mode` (`agent`/`ask`/`edit`). Fire-and-forget.
  - `sessionEnd`: `reason`, `duration_ms`, `final_status`.
  - `beforeSubmitPrompt`: `prompt`, `attachments[]`.
- **Tool events:**
  - `preToolUse`;
  - `postToolUse`: `tool_output`, `duration`;
  - `postToolUseFailure`: `failure_type` (`error`, `timeout`, `permission_denied`), `is_interrupt`.
- **Sub-agents:**
  - `subagentStart`: `subagent_id`, `subagent_type`, `task`, `parent_conversation_id`, `subagent_model`, `is_parallel_worker`, `git_branch`.
  - `subagentStop`: `status`, `duration_ms`, `summary`, `message_count`, `tool_call_count`, `modified_files[]`, `agent_transcript_path`.
- **Shell and MCP:** `beforeShellExecution` / `afterShellExecution` (`command`, `output`, `duration`, `sandbox`), and `beforeMCPExecution` / `afterMCPExecution`.
- **Files:**
  - `beforeReadFile` (`file_path`, `content`);
  - `afterFileEdit`: `file_path`, `edits[{ old_string, new_string }]`.
- **Replies and turns:**
  - `afterAgentResponse`: `text`;
  - `afterAgentThought`: `text`, `duration_ms`;
  - `stop`: `status`, `loop_count`;
  - `preCompact`: `trigger`, `context_usage_percent`, `context_tokens`, `context_window_size`, `message_count`, `is_first_compaction`.

**Tab and attribution**
- **Tab hooks:** `beforeTabFileRead` and `afterTabFileEdit` fire for Cursor Tab only. `afterTabFileEdit` carries `file_path` and `edits[{ old_string, new_string, range, old_line, new_line }]`. **This is how Tab and Agent edits are told apart.** No hook fires for the human typing, and the built-in source-control commit is not a hook.
- **`afterFileEdit` batch bug.** On multi-file Agent edits it has been reported to fire only for the first file. Cross-check against `postToolUse` with `tool_name` `Write`/`Edit`, and against the 08d snapshot window.
- **Native attribution:**
  - The **`Made with Cursor`** commit trailer is added on Agent-made commits by default and can be turned off by the user.
  - The **AI Code Tracking API** (per-commit `tabLinesAdded`, `composerLinesAdded`, `nonAiLinesAdded`) and **Cursor Blame** are Enterprise-team features over the *paying team's* members. A candidate is never in the hiring company's Cursor team, so both are out of reach.
  - **Agent Trace** (`agent-trace.dev`) is an RFC for a vendor-neutral attribution record; it is not yet emitted.
- **Transcripts** (`transcript_path`, when enabled) are thin: no timestamps, no token counts. They are not worth syncing.

**The CLI and third-party configs**
- **`cursor-agent` (CLI):**
  - reads `.cursor/hooks.json`;
  - also reads Claude Code `settings.json` hooks and merges them;
  - `afterAgentResponse` and `afterAgentThought` are reported not to fire in the CLI;
  - there are no Tab hooks.

  Cloud agents lack the `sessionStart`, `sessionEnd` and Tab hooks.
- **Third-party hooks.** With "Include Third-Party Plugins, Skills, and Other Configs" (**on by default**), Cursor also runs hooks from `.claude/settings.json`, `.claude/settings.local.json` and `~/.claude/settings.json`.
  - It maps `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`, `SubagentStop`, `SessionEnd` and `PreCompact` onto its own events.
  - It renames tools (`Bash`→`Shell`, `Edit`→`Write`).
  - It does not support `Notification` or `PermissionRequest`.
  - It lists only `command` and `prompt` types. Whether it runs our `http`-type Claude hooks is **unverified**.
- **Windows:**
  - hooks run through PowerShell by default;
  - shebang scripts fail;
  - a 2.1.25-era regression broke hooks there.

  The POSIX script degrades to "no Cursor capture" on Windows without Git Bash, and the coverage note says so.

### 2. 09a — Commit attribution engine

**Input: the ledger.** `assessment_code_edit` rows (08c and 08d) with origin:
- `agent_tool`;
- `agent_shell`;
- `human`;
- `tab_completion` (09b).

Each row carries a patch.

**Input: commit patches.** `assessment_commit` stores counts but no patches. A new activity, `workers/activities/assessment-activity/fetch-commit-patches.ts`, calls `repos.getCommit` for every candidate-authored, non-baseline, non-merge commit. It runs the commit ingest just recorded, as a new step in `ingest-assessment-commits.ts` keyed on the commit SHA. It hands the file patches to the attribution service and **does not persist them**.
- GitHub truncates a commit's patch past about 3,000 files or 300 files per page, and elides any file whose diff is too large. Those files become `unknown`, with a reason.

**Matching:** `attributeCommitLines({ commitPatch, ledger, previousAttributions })` in `src/lib/helpers/harness/attribute-commit-lines.ts`, pure.

1. **Normalize** every added line in the commit (`+` lines): trim trailing whitespace and collapse runs of internal whitespace. Skip blank and brace-only lines; they are counted as `trivial` and excluded from shares.
2. **Build a per-path multiset** of normalized added lines from the ledger rows for that path.
   - Only rows with status `applied` or `modified` count, plus every `human`, `agent_shell` and `tab_completion` row.
   - Only rows whose `resolvedAt` falls at or before the commit's `committedAt`.
   - Rows already consumed by an earlier commit's attribution are left out (see the ledger-consumption step below).
   - Renames follow the commit's `previous_filename`.
3. **Match each committed line** to the most recent ledger row on the same path that still has that line available, and consume it. Precedence on a tie at the same instant: `agent_tool` > `tab_completion` > `agent_shell` > `human`. A line no row explains is `unknown`.
4. **Handle formatters.** Lines that a formatter rewrote after the agent wrote them (Prettier, `gofmt`) fail exact match. Before falling to `unknown`, a second pass compares **token-normalized** lines: the line stripped of whitespace, quote style and trailing commas.
   - A line that still misses is `unknown`, not `human`.
   - We only call a line `human` when a `human` ledger row (08d between-turn window) explains it.
   - That keeps the claim honest: a candidate without 08d gets `unknown`, not a flattering "wrote it themselves".
5. **Consume the ledger.** A consumed ledger line is recorded in `assessment_commit_attribution_line_ref` (below) so a later commit cannot reuse it. A line the candidate reverted and re-committed does get re-attributed, because the revert itself produced a new ledger row.

**Output: per commit, per file,** counts for:
- `agent_tool`, `agent_shell`, `tab_completion`, `human`;
- `unknown`, `trivial`.

Also recorded: the matched ledger row ids, and the reason for any whole-file `unknown` (`patch_elided`, `sensitive_path`, `no_ledger`).

**Commit-level signals that are not line matches:**
- A **`Made with Cursor`** trailer (`Made-with: Cursor`, matched case-insensitively) or a **`Co-Authored-By: Claude`** trailer sets `agentTrailer` on the commit attribution. This holds even when a candidate without capture configured makes an agent commit.
- A commit with **zero ledger coverage and non-trivial additions** during a window where capture was active is flagged `uncaptured_bulk_add`. Pasted code, or a harness we do not capture, looks like this.

**Why pure and line-level:**
- The matching is deterministic and fully unit-testable from fixture patches.
- A line-level result is what a recruiter asks ("how much of this commit did the agent write?").
- It degrades per file rather than per commit.

**Re-attribution.** Attribution is re-runnable. A backfill of the ledger arriving late, or a transcript sync, re-runs `recompute-commit-attribution` for commits after the earliest changed ledger row. It is idempotent because each run deletes and rewrites that commit's rows in one transaction.

### 3. 09b — Cursor adapter

**Committed files.** 08a's provisioning activity writes two more files in the same Git Data API commit, when the brief allows Cursor (the default):
- `.cursor/hooks.json`;
- `.cursor/hooks/recruit-me.sh`.

The same `repo` token is used, and the file is merged into an existing `.cursor/hooks.json` by `mergeCursorHooks`: event arrays appended, `version` kept. A template's `.cursor/hooks.json` with its own hooks is untouched, apart from our appended entries.

```jsonc
{
  "version": 1,
  "hooks": {
    "sessionStart":          [{ "command": ".cursor/hooks/recruit-me.sh event",    "timeout": 5 }],
    "beforeSubmitPrompt":    [{ "command": ".cursor/hooks/recruit-me.sh snapshot", "timeout": 10 }],
    "postToolUse":           [{ "command": ".cursor/hooks/recruit-me.sh event",    "timeout": 5 }],
    "postToolUseFailure":    [{ "command": ".cursor/hooks/recruit-me.sh event",    "timeout": 5 }],
    "subagentStart":         [{ "command": ".cursor/hooks/recruit-me.sh event",    "timeout": 5 }],
    "subagentStop":          [{ "command": ".cursor/hooks/recruit-me.sh event",    "timeout": 5 }],
    "afterShellExecution":   [{ "command": ".cursor/hooks/recruit-me.sh event",    "timeout": 5 }],
    "afterMCPExecution":     [{ "command": ".cursor/hooks/recruit-me.sh event",    "timeout": 5 }],
    "afterFileEdit":         [{ "command": ".cursor/hooks/recruit-me.sh event",    "timeout": 5 }],
    "afterTabFileEdit":      [{ "command": ".cursor/hooks/recruit-me.sh event",    "timeout": 5 }],
    "afterAgentResponse":    [{ "command": ".cursor/hooks/recruit-me.sh event",    "timeout": 5 }],
    "afterAgentThought":     [{ "command": ".cursor/hooks/recruit-me.sh event",    "timeout": 5 }],
    "preCompact":            [{ "command": ".cursor/hooks/recruit-me.sh event",    "timeout": 5 }],
    "stop":                  [{ "command": ".cursor/hooks/recruit-me.sh snapshot", "timeout": 10 }],
    "sessionEnd":            [{ "command": ".cursor/hooks/recruit-me.sh event",    "timeout": 5 }]
  }
}
```

**The script** (`render-cursor-hook-script.ts`) has two modes:
- **`event`** backgrounds a `curl --data-binary @-` to `POST /api/harness/hooks/cursor` and exits 0 at once with `{}` on stdout. Latency to the candidate is a fork, not an RTT.
- **`snapshot`** runs 08d's private-index snapshot, sharing the same `$gitdir/recruit-me/` state, and then posts synchronously.

`beforeSubmitPrompt` and `stop` are the turn boundaries, exactly as `UserPromptSubmit` and `Stop` are for Claude Code, so the human and `agent_shell` windows mean the same thing across harnesses. For all hooks:
- `permission` output is never returned, so no hook can block the candidate;
- `afterTabFileEdit` never forks a synchronous request, because Tab fires often.

**Not registered:**
- `preToolUse`, `beforeShellExecution`, `beforeMCPExecution`: blocking-capable, and every signal they carry arrives on the `after*` event.
- `beforeReadFile` and `beforeTabFileRead`: they carry file content we do not want, and fire per read.
- `workspaceOpen`.

**Mapper:** `src/lib/helpers/harness/map-cursor-hook-event.ts`, pure, returning doc 02's `{ sessionEvents, transcriptEntries, sessionPatch }` contract plus [08c](08c-per-edit-ai-diffs.md)'s `codeEdits`.

| Cursor event | Rows |
|---|---|
| `sessionStart` | `agent_session_started { provider: cursor, model, composerMode, isBackgroundAgent }`; session keyed on `session_id`, falling back to `conversation_id` |
| `beforeSubmitPrompt` | `prompt_submitted` and `user_prompt` (redacted as 02); attachment count and kinds only |
| `postToolUse` | `agent_tool_used` with `durationMs = duration`, plus `tool_use` and `tool_result` rows |
| `postToolUseFailure` | `agent_tool_used { outcome: failed }`; `failure_type = permission_denied` → `agent_permission_denied` |
| `afterShellExecution` | `agent_tool_used { toolName: "Shell", durationMs }`; `output` redacted and capped as a `tool_result` |
| `afterMCPExecution` | `agent_tool_used { toolName: "mcp:<server>/<tool>" }` |
| `subagentStart` / `subagentStop` | child session (08b tree; `parent_conversation_id` → parent, `subagent_id` → `agent_id`, `subagent_type` → `agent_type`, `subagent_model` → `model`); stop adds `toolCallCount`, `modifiedFileCount`, `durationMs` and `summary` as the child's `assistant_text` |
| `afterFileEdit` | `assessment_code_edit { origin: agent_tool, status: applied, toolName: "Write" }`, patch built from `edits[]` with the `diff` package; one row per file |
| `afterTabFileEdit` | `assessment_code_edit { origin: tab_completion, status: applied }`; patch from `edits[]` using `range` and line numbers |
| `afterAgentResponse` | `assistant_text` |
| `afterAgentThought` | `agent_thought { durationMs, chars }`; **text never stored**, as in 08e |
| `preCompact` | `context_compacted { trigger, contextUsagePercent, contextTokens, isFirstCompaction }` plus a `system_note` row |
| `stop` | `agent_turn_completed { status, loopCount }`; the snapshot window from 08d |
| `sessionEnd` | `agent_session_closed { reason, durationMs }` |

- `workspace_roots[0]` anchors cwd-relative paths.
- `generation_id` plays the role of Claude Code's `prompt_id`.
- Deterministic client ids use `conversation_id|generation_id|hook|ordinal-in-payload`.
- `agent_thought` is a new `assessment_session_event_kind` value, added to both the pgEnum and the TS enum.

**Detecting the missing edits.** `afterFileEdit` has a known batch bug, so at `stop` the service compares the turn's `postToolUse` rows whose `tool_name` is an edit tool against the ledger rows written from `afterFileEdit`. Paths with a tool call but no ledger row get an `agent_tool` row built from `tool_input`, when it is present; otherwise the 08d `agent_shell` window picks them up. Either way the line is not lost to `human`.

**Duplicate delivery from Claude-compat.** A Cursor session in the repository can also run our committed `.claude/settings.json` hooks (§1). This is resolved server-side, so the result never depends on a Cursor setting:
- **Command-type Claude hooks** (`SessionStart` in 08a, the 08d script) carry `X-Harness-Host: cursor` (from `CURSOR_VERSION`) and are dropped.
- **Http-type Claude hooks**, if Cursor turns out to run them:
  - their payloads carry `cursor_version` (a Cursor common field) or a `conversation_id` with no `session_id` of Claude Code's shape;
  - `detectHookProvider` in `server/routes/harness.ts` (today User-Agent only) also checks these;
  - the event is dropped with an `agent_capture_duplicate_dropped` counter on the session.
- The fixture PR confirms which of these signals exists and deletes the others.

**Provider enum.** `agent_provider` pgEnum and `AgentProviderKind` gain `cursor`. `code_edit_origin` and `CodeEditOrigin` gain `tab_completion`.

**CLI and cloud.**
- `cursor-agent` runs the same `.cursor/hooks.json`, minus reply and thought events. The mapper falls back to `stop` for turn completion without text, and the recruiter view shows "reply text unavailable (Cursor CLI)".
- Background and cloud agents lack session and Tab hooks, and are detected by `is_background_agent`. They run in Cursor's cloud against a pushed branch, so their work shows up as commits, and attribution treats it as `uncaptured_bulk_add` unless the `Made with Cursor` trailer is present.

### 4. Attribution view

The recruiter's commit list (`load-assessment-dashboard.ts` and its component) gains:
- a stacked bar per commit: agent, agent via shell, Tab, human, unknown;
- the trailer badge;
- an assessment-level summary with a coverage sentence. For example: "Attribution covered 1,204 of 1,390 added lines; 186 were unknown because snapshots were unavailable on Windows."

Clicking a segment lists the ledger rows that explain it, with their session and prompt, joining back to the transcript. `unknown` is always shown, never folded into `human`.

The candidate sees the same bar on their own assessment page, per README principle 3 (no one-sided surveillance).

### 5. Disclosure

Cursor capture and attribution take the next free disclosure version after whichever 08 PRs have shipped ([08 §6](08-committed-claude-capture.md#6-disclosure-versioning)); a shipped version is never edited. They add:
- **seen:**
  - "Cursor Agent sessions, prompts, replies, tool and terminal use, and which edits came from Agent or Tab completions";
  - "for each commit, an estimate of which lines came from your coding agent, from Tab completions, or were written by hand";
  - "whether a commit carries an AI co-author trailer".
- **notSeen:**
  - "Cursor's private reasoning text";
  - "your Cursor account, email or plan".

## Schema changes

```ts
// Mirrors CommitAttributionUnknownReason in src/lib/enums/harness.ts.
export const commitAttributionUnknownReasonEnum = pgEnum("commit_attribution_unknown_reason", [
  "patch_elided", "sensitive_path", "no_ledger",
]);

export const assessmentCommitAttribution = pgTable("assessment_commit_attribution", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  assessmentId: text("assessment_id").notNull().references(() => assessment.id, { onDelete: "cascade" }),
  commitId: text("commit_id").notNull().references(() => assessmentCommit.id, { onDelete: "cascade" }),
  // Null on the commit-level summary row.
  path: text("path"),
  agentToolLines: integer("agent_tool_lines").notNull().default(0),
  agentShellLines: integer("agent_shell_lines").notNull().default(0),
  tabCompletionLines: integer("tab_completion_lines").notNull().default(0),
  humanLines: integer("human_lines").notNull().default(0),
  unknownLines: integer("unknown_lines").notNull().default(0),
  trivialLines: integer("trivial_lines").notNull().default(0),
  unknownReason: commitAttributionUnknownReasonEnum("unknown_reason"),
  agentTrailer: agentProviderEnum("agent_trailer"),
  uncapturedBulkAdd: boolean("uncaptured_bulk_add").notNull().default(false),
  computedAt: timestamp("computed_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("assessment_commit_attribution_path_idx").on(table.commitId, sql`coalesce(${table.path}, '')`),
  index("assessment_commit_attribution_assessment_idx").on(table.assessmentId),
]);

// Which ledger lines a commit consumed, so a later commit cannot reuse them.
export const assessmentCommitAttributionLineRef = pgTable("assessment_commit_attribution_line_ref", {
  commitId: text("commit_id").notNull().references(() => assessmentCommit.id, { onDelete: "cascade" }),
  codeEditId: text("code_edit_id").notNull().references(() => assessmentCodeEdit.id, { onDelete: "cascade" }),
  consumedLines: integer("consumed_lines").notNull(),
}, (table) => [primaryKey({ columns: [table.commitId, table.codeEditId] })]);
```

**09b:**
- `agent_provider` + `cursor`;
- `code_edit_origin` + `tab_completion`;
- `assessment_session_event_kind` + `agent_thought`;
- each with its TS twin.

> After editing `src/server/db/schema.ts`, the user runs `bun run db:generate` then `bun run db:migrate`. Never hand-edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `workers/activities/assessment-activity/fetch-commit-patches.ts` | **new**: `repos.getCommit` per SHA, passes patches to the service |
| `workers/activities/assessment-activity/ingest-assessment-commits.ts` | attribution step keyed on SHA |
| `src/lib/helpers/harness/attribute-commit-lines.ts` | **new**, pure matcher |
| `src/lib/helpers/harness/normalize-code-line.ts` | **new**: exact and token normalization |
| `src/lib/helpers/harness/parse-commit-trailers.ts` | **new**: `Made-with: Cursor`, `Co-Authored-By: Claude …` |
| `src/server/services/harness/recompute-commit-attribution.ts` | **new**: delete-and-rewrite per commit in one transaction |
| `src/lib/enums/harness.ts` | `CommitAttributionUnknownReason`, `CodeEditOrigin.TabCompletion`, `CursorHookEventName` |
| `src/lib/enums/workbench.ts` | `AgentProviderKind.Cursor`, `AssessmentSessionEventKind.AgentThought` |
| `src/lib/schemas.ts` | `cursorHookEventSchema` (discriminated on `hook_event_name`, `.loose()` members), `agent_thought` payload |
| `src/lib/helpers/harness/map-cursor-hook-event.ts` | **new** |
| `src/lib/helpers/harness/merge-cursor-hooks.ts` | **new**, pure |
| `server/lib/helpers/harness/render-cursor-hooks-json.ts`, `render-cursor-hook-script.ts` | **new** |
| `workers/activities/assessments/write-harness-settings.ts` | add the Cursor files to the provisioning commit |
| `server/routes/harness.ts` | `POST /hooks/cursor`, `/hooks/cursor/snapshot`; Cursor detection on the Claude route |
| `src/server/services/harness/ingest-cursor-hook-event.ts` | **new**: the 02 ingest shape parameterized by mapper, plus the missing-edit reconciliation at `stop` |
| Recruiter commit list component and `load-assessment-dashboard.ts` | attribution bars, coverage sentence |
| Candidate assessment page | the same bars |
| `docs/plans/own-harness/05-other-harnesses.md` | §3 marked superseded by this doc |
| `tests/unit/harness/*` | see Verification |

## Key decisions

- **Attribution is line-level, from the ledger against real commit patches.** Commit patches are fetched on demand and never stored. It is pure and re-runnable.
- **`unknown` is a first-class result.** Lines are only called human when a between-turn snapshot saw the candidate write them.
- **Tab versus Agent comes from Cursor's separate Tab hooks**, the only non-Enterprise signal that tells them apart.
- **All Cursor hooks fork `curl` and exit at once**, except the two snapshot boundaries, so Cursor capture never adds an RTT to the candidate's loop.
- **Duplicate Claude-compat deliveries are dropped server-side**, not by asking candidates to change Cursor settings.
- **AI co-author trailers are recorded but never trusted alone.** They are user-controlled in both directions.

## Rejected alternatives

- **Cursor's AI Code Tracking API and Cursor Blame:** Enterprise-only and scoped to the paying team's members; a candidate is never in the hiring company's team.
- **Storing commit patches:** doubles the repository in our database for data GitHub serves on demand.
- **`git blame`-based attribution on the candidate's machine:** needs the CLI, and blame over an assessment's short history adds nothing the ledger lacks.
- **Treating unexplained lines as human:** flatters candidates whose capture was partial, and cannot be defended to a recruiter.
- **Registering `beforeReadFile`/`beforeTabFileRead`:** they hand our script the candidate's file contents for no attribution gain.
- **Waiting for Agent Trace:** it is a draft with no emitters. We revisit as an export format once Cursor or Claude Code writes it.

## Verification

1. **Fixtures.** Capture every Cursor event in §3, in the IDE and in `cursor-agent`, including:
   - a multi-file Agent edit (the batch bug);
   - Tab accepts;
   - a sub-agent;
   - a compaction;
   - a denied tool;
   - a session in a repository that also has our `.claude/settings.json`.

   Record whether Claude http hooks run under Cursor and which duplicate-detection signal exists.
2. **`bun run check`** passes.
3. **Vitest:**
   - `attribute-commit-lines` against hand-built patches: exact matches, formatter rewrites, renames, reverted-and-recommitted lines, elided patches, a line consumed by an earlier commit, and precedence ties;
   - trailer parsing;
   - the Cursor mapper against every fixture;
   - the missing-edit reconciliation;
   - `mergeCursorHooks` with a template's existing hooks;
   - Claude-compat duplicate drop.
4. **Manual, with the user's running stack.** Provision an assessment and open it in Cursor. Then:
   - run an Agent turn editing three files;
   - accept several Tab completions;
   - hand-edit a file;
   - commit with the built-in source control;
   - push.

   Confirm:
   - the ledger has `agent_tool` rows for all three files, `tab_completion` rows and a `human` row;
   - the commit's attribution bar matches;
   - no duplicate events arrived from the Claude-compat path.

   Repeat one turn in Claude Code in the same repository and confirm both providers' sessions and edits are attributed in one commit.

## Open questions

- Should `human` require an 08d snapshot, or may a commit's lines with no ledger coverage be called human when capture was provably active through that window (a session open, with no gap)?
- Is token-normalized matching enough for formatter rewrites, or should a second pass run the repository's formatter server-side? That is costly, and it needs the formatter config.
- How should a squash-merged pull request be attributed: from its constituent commits' attributions, or re-matched as one patch?
- Once Agent Trace stabilizes, should we emit it per commit as an export for businesses?
- Does Windows Cursor with Git Bash installed run a `.sh` command, or does the committed config need a PowerShell twin?
