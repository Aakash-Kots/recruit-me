# 08 — Committed Claude Code capture (umbrella)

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

Claude Code comes first (see the README). Cursor gets its own doc, [09](09-cursor-hooks-and-attribution.md). 09 also holds the cross-harness commit attribution that consumes the edit ledger defined in 08c.

This doc is the **umbrella**. It holds what every PR in the series shares:
- the verified Claude Code facts;
- the case for committing;
- how the committed file grows;
- the launchers;
- security;
- the disclosure versioning rule.

Each PR has its own implementation doc.

## Split into six PRs

| PR | Doc | Scope | Migration |
|---|---|---|---|
| **08a** | [`08a-committed-settings-provisioning.md`](08a-committed-settings-provisioning.md) | Committed `.claude/settings.json` at provisioning (doc-02 event set); `repo` token purpose; baseline moves to the settings commit; connect card becomes status-only; one-liner/committed dedup; tamper and coverage signals; the two shipped-02 bug fixes from §1; disclosure V4 | yes (`assessment_repository` +3 columns) |
| **08b** | [`08b-full-hook-set-and-subagents.md`](08b-full-hook-set-and-subagents.md) | The full hook event set; sub-agent tree (07 dimension 4); session model, permission mode and effort; new session-event kinds; sub-agent-aware metrics; V5 | yes (12 event-kind enum values, 07's `assessment_agent_session` columns plus model/mode/effort/token columns) |
| **08c** | [`08c-per-edit-ai-diffs.md`](08c-per-edit-ai-diffs.md) | Per-edit AI diffs: `PreToolUse` on edit tools plus `tool_response` file snapshots into a new `assessment_code_edit` ledger; V6 | yes (new table, two enums) |
| **08d** | [`08d-working-tree-snapshots.md`](08d-working-tree-snapshots.md) | Committed snapshot script: private-index working-tree snapshots at turn boundaries (shell-driven and hand edits), git context and real worktrees (07 dimensions 1–3), Git Data API two-file commit; V7 | yes (`code_edit_origin` values, 07's `assessment_worktree` columns) |
| **08e** | Moved to [agentic-data 10](../agentic-data/10-claude-code-transcript.md) | Transcript sync through the same script: token usage, model per message, intermediate assistant text, sub-agent transcripts; now V9/V10, an L0 source of the agentic data layer | no |
| **08f** | [`08f-opentelemetry-export.md`](08f-opentelemetry-export.md) | Opt-in OpenTelemetry export to an OTLP/HTTP-JSON receiver; per-brief `captureOtel`; V9 when on | yes (one table, `capture_otel` on brief and assessment) |

**Dependency graph:**
- 08a is the spine.
- 08b and 08c can ship in either order after it.
- 08d builds on 08c's ledger.
- Transcript sync ([agentic-data 10](../agentic-data/10-claude-code-transcript.md), formerly 08e) builds on 08d's script.
- 08f needs only 08a.
- Transcript sync and 08f are optional depth.

**Implementation order:** **08a**, then **08b ∥ 08c**, then **08d**, then **agentic-data 10 ∥ 08f**.

Every sub-PR works with nothing installed on the candidate's machine. 08d and transcript sync need only `git`, `curl` and a POSIX shell, which the README already assumes.

## Depends on (series-wide)

- **01:**
  - the environment, the harness source and the push-token HMAC: `src/server/services/harness/mint-harness-tokens.ts` and `authenticate-harness.ts`;
  - `src/lib/helpers/workbench/is-telemetry-ingest-open.ts`, `src/server/services/harness/ensure-harness-agent-session.ts` and `src/server/services/workbench/ingest-telemetry-batch.ts`.
- **02:**
  - `claudeHookEventSchema` in `src/lib/schemas.ts`;
  - `src/lib/helpers/harness/map-claude-hook-event.ts`;
  - `src/server/services/harness/ingest-claude-hook-event.ts`;
  - `POST /api/harness/hooks/claude-code` in `server/routes/harness.ts`;
  - `server/lib/helpers/harness/render-claude-setup-script.ts`, which owns the hook JSON this series commits instead of writing locally.
- **07:** the schema for the sub-agent tree (§2 and §5 there), shipped by 08b, and the git-context schema and worktree deltas, shipped by 08d. 07 keeps dimensions 1–3 for the CLI transport.
- **Existing provisioning:** see 08a.
- **Not required:** 03 (the CLI).

---

### 1. Verified facts, and corrections to shipped code

These were verified against the Claude Code docs (`hooks`, `settings`, `permissions`, `worktrees`, `sub-agents`, `monitoring-usage`, `env-vars`) on 2026-09-22. As in doc 02, **each implementation PR re-captures fixtures for the events it maps before writing mappers.** Payload shapes change between versions.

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

**Cursor reads this file too.** With "Include Third-Party Plugins, Skills, and Other Configs", which is on by default, Cursor reads `.claude/settings.json`. It maps `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`, `SubagentStop`, `SessionEnd` and `PreCompact`. It lists only `command` and `prompt` types as supported. Doc 09 handles the double delivery this can cause (08a tags the command hooks so the server can tell).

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
     - §5 covers the one real risk: a collaborator editing the committed hooks to run code on the candidate's machine.

Why this beats the one-liner:
- The one-liner captures only the clone it was run in.
- It depends on the candidate remembering to run it.
- It silently misses every new clone, every new machine and every worktree tool that makes fresh checkouts, such as Conductor, `claude --worktree` and `git worktree add`.
- A committed file is present wherever the repository is checked out.

### 3. The committed file across the series

One generator, `renderCommittedClaudeSettings` (08a), and one event table, `HARNESS_CLAUDE_HOOK_EVENTS` (08a). Each row of the table is tagged with the first disclosure version that covers it. The file for an assessment contains exactly the rows at or below that assessment's stamped `disclosureVersion`, which provisioning reads, since provisioning runs after accept.

| PR | Adds to the committed file | `HARNESS_COMMITTED_SETTINGS_VERSION` |
|---|---|---|
| 08a | `$comment` marker, `disableAllHooks: false`, `allowedHttpHookUrls`; `SessionStart` (command) plus the doc-02 http hooks | 1 |
| 08b | every other registered event in 08b's table, except `PreToolUse` | bumped |
| 08c | `PreToolUse` on `Edit\|MultiEdit\|Write\|NotebookEdit` | bumped |
| 08d | `.claude/hooks/telos-snapshot.sh`; synchronous command hooks on `UserPromptSubmit` and `Stop`; the commit moves to the Git Data API | bumped |
| agentic-data 10 | `transcript` mode in the script; async command hooks on `Stop`, `SubagentStop`, `SessionEnd` | bumped |
| 08f | an `env` block, only when the brief has `captureOtel` | bumped |

A repository keeps the file it was provisioned with. `assessment_repository.capture_settings_version` records which one it has.

**Never registered:** `WorktreeCreate`, `WorktreeRemove`, `PreModelSwitch` (§1).

### 4. Conductor, the Agent SDK and other launchers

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

### 5. Security

- **The committed token.** Covered in §2. It is bound to one assessment (a `repo` purpose, 08a), expires at due date plus 7 days, and is dead once ingest closes.
- **Collaborator-supplied hook code.**
  - Any collaborator with write access, including company org members, can push a change to `.claude/settings.json` or the snapshot script, and the candidate's Claude Code would then run it. This is true of any repository with committed hooks, but here we asked the candidate to trust the folder.
  - Mitigations, all in 08a:
    - the tamper signal flags any post-baseline commit touching `.claude/` by a non-candidate author, to the candidate as well as the recruiter;
    - the connect card shows the committed settings SHA and says "if this changes and you didn't change it, don't run Claude Code until you've read the diff";
    - provisioning never grants the business write access it doesn't already have.
- **Forged events.** Anyone holding the token can post events. The data is labeled self-reported (README constraint 4).
- **Snapshot content.** Limited to tracked files, sensitive patterns excluded, redacted at the edge ([08d](08d-working-tree-snapshots.md)).
- **Identity in OTel.** Stripped at the receiver before any write ([08f](08f-opentelemetry-export.md)).

### 6. Disclosure versioning

This series and doc 07 both need new versions. 08a takes V4.

**The rule:** a promise never ships ahead of its code, and data is never collected beyond the promise the candidate accepted. So:
- Each PR that adds candidate-visible capture appends the next version, which is the previous copy plus that PR's lines, and remaps `OwnHarness` to it in `resolve-environment-disclosure-version.ts`. Earlier versions are never edited. Assessments keep the version they were accepted under.
- **The committed file follows the version.** Provisioning renders only the hooks the stamped version covers (§3).
- **The ingest follows the version too.** Some PRs derive new data from events that older repositories already send: sub-agent routing and the `Agent` tool response (08b), and ledger rows from `PostToolUse` (08c). Those derivations run only for assessments at or above the PR's version. Older ones keep the earlier behavior.
- 08a adds `isOwnHarnessDisclosureVersion`, so each later version is a one-line change to the three sites that branch on disclosure version.

| Version | PR | Adds to **seen** |
|---|---|---|
| V4 | 08a | capture built into the repository; prompts; replies and tools; commits, pushes and config changes |
| V5 | 08b | slash commands and skills; sub-agents with model and tokens; model, mode, compaction, permission prompts, instruction files, task list |
| V6 | 08c | every proposed edit, its accept/change/reject, and the diff |
| V7 | 08d | between-prompt file changes, including hand edits; branch, worktrees and cut point |
| V9, V10 | [agentic-data 10](../agentic-data/10-claude-code-transcript.md) | token usage per turn; intermediate replies. V8 went to screen recording, so the transcript adds a variant of V7 and of V8 |
| V9 | 08f | Claude Code's own usage metrics, **only on briefs with `captureOtel`** |

The numbers follow merge order. If 08c merges before 08b, it takes V5. Doc 07's CLI-only git dimensions and doc 09's Cursor lines take the next free version after whatever has shipped.

**Target copy** once the whole series has shipped:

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

## Schema changes by PR

Each sub-doc has the exact definitions.

| PR | Tables and columns | Enums |
|---|---|---|
| 08a | `assessment_repository` +3 (`capture_settings_sha`, `capture_settings_version`, `capture_config_modified_at`) | — |
| 08b | `assessment_agent_session`: 07's `agent_id`, `agent_type`, `parent_agent_session_id` with the rewritten index; plus nullable `model`, `permission_mode`, `effort_level`, `cache_read_tokens`, `cache_creation_tokens`, `total_duration_ms` (the existing `input_tokens`/`output_tokens` are reused) | `assessment_session_event_kind` +12 |
| 08c | new `assessment_code_edit` | new `code_edit_origin` (`agent_tool`), `code_edit_status` |
| 08d | `assessment_worktree`: 07's four columns and git-key index | `code_edit_origin` + `agent_shell`, `human` |
| agentic-data 10 | Transcript kinds on `capture_event_kind`; `projected_unmatched_count` on `capture_stream` | — |
| 08f | new `assessment_otel_datapoint`; `capture_otel` on `assessment_brief` and `assessment` | — |

> After editing `src/server/db/schema.ts`, the user runs `bun run db:generate` then `bun run db:migrate`. Never hand-edit `src/server/db/migrations/`.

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
- Each PR takes its own disclosure version, and both the committed hook set and the ingest's derivations are gated on the assessment's stamped version (§6).

## Rejected alternatives

- **Keeping the one-liner as the default:** it misses every clone, worktree and machine the candidate didn't run it in.
- **Committing settings copies into subdirectories:** it pollutes the tree and still misses new directories.
- **A `PreToolUse` command hook that `cat`s the file before each edit:** `originalFile` already carries it. A shell hook would need JSON parsing in shell and would add a process per edit.
- **Snapshotting on every tool call:** a stat walk per tool call for attribution that turn-boundary windows already give, minus the ledger.
- **`FileChanged`:** it needs literal filenames and fires per watched file, not per edit.
- **Storing full file contents:** hashes plus patches carry attribution without holding a second copy of the candidate's repository.
- **Storing thinking text:** it is the model's private reasoning, not the candidate's work. Counts only.
- **OTel on by default:** the employer-telemetry hijack risk in 08f.
- **One V4 for the whole series:** it either promises capture before the code exists, or holds shipped capture back until the last PR lands.

## Verification

Each sub-doc has its own Verification section. Each one opens with capturing fixtures for its own events, in an interactive terminal, `claude -p` and an Agent SDK session (Conductor), and then runs `bun run check` and its own Vitest cases.

**End to end, once 08a–08d have merged,** with the user's running stack:
- Provision an own-harness assessment and check that the repository's second commit is the settings commit and the recorded baseline equals it.
- Clone it. Start `claude` at the root, then in a subdirectory, then in a `git worktree add` checkout. Also run a Conductor workspace on it.
- Confirm events for the root, worktree and Conductor sessions and none for the subdirectory launch. The coverage note must flag the subdirectory case once a commit lands.
- Run a turn that spawns a sub-agent and edits two files. Reject one edit. Run `sed -i` through the agent. Hand-edit a file, then prompt again.
- Confirm:
  - the child session with its model and tokens;
  - `applied`, `rejected` and `agent_shell` ledger rows;
  - a `human` row;
  - two worktree rows with real branches;
  - the latest disclosure at accept.
- Stop the Hono server mid-turn and confirm the candidate's turn continues after at most the timeouts.

## Open questions

Each open question lives in the sub-doc that must answer it:
- CLI coexistence with committed capture, and Windows command hooks → [08a](08a-committed-settings-provisioning.md).
- `agent_type` as a pgEnum → [08b](08b-full-hook-set-and-subagents.md).
- The `PreToolUse` latency budget → [08c](08c-per-edit-ai-diffs.md).
- Snapshot on `SessionEnd` → [08d](08d-working-tree-snapshots.md).
- Whether a brief can require transcript sync or 08f, and the shape of the OTel-conditional disclosure → [agentic-data 10](../agentic-data/10-claude-code-transcript.md), [08f](08f-opentelemetry-export.md).
