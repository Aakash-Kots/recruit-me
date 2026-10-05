# PR 3 — Transcript, editor extension, per-command snapshots

`feat(capture): transcript sync, extension, per-command snapshots, V9/V10`

Part of [pr-plan](pr-plan.md). Builds [10](10-claude-code-transcript.md), the extension half of [02](02-raw-capture.md) and [03](03-canonical-model.md#human-activity), 05's human-activity metrics, and the per-command Bash snapshots from [pr-plan, PR 3](pr-plan.md#pr-3--transcript--editor-extension). Checked against `main` @ `1283d5d` (PR 2 merged). Line numbers refer to that tree.

After this PR, every own-harness attempt accepted from now on is V9 or V10:
- its committed settings upload the Claude Code transcript;
- the editor extension's events land in L0;
- every agent Bash call that changes the working tree gets its own snapshot window.

The projector fills the transcript-only L1 columns, writes `human_action` rows, attributes shell changes per command, and the live metrics gain the human-activity rows. As in PR 2, nothing reads L1 yet. Today's tables and pages are untouched ([dual-write](pr-plan.md#before-you-start)).

## Decisions

| Decision | Detail |
|---|---|
| **One PR, three checkpoints** | One branch, one migration, one merge. It's built and reviewed as three commits (or commit groups), each passing `bun run check`: [1 transcript](#checkpoint-1--transcript), [2 extension](#checkpoint-2--editor-extension--human_action), [3 per-command snapshots](#checkpoint-3--per-command-bash-snapshots). V9/V10 land in checkpoint 1 with the wording for all three, because a disclosure can't be reworded after an attempt accepts it |
| **The transcript is required** | Every own-harness accept gets V9 (no recording) or V10 (recording). There is no brief toggle and no opt-out. Doc 10 calls the transcript "optional enrichment" and leaves the opt-in as an open question: this PR resolves it as always on. Capabilities still say when a stream is missing (an upload that never arrived), so consumers keep "couldn't see" apart from "didn't happen" |
| **No data compatibility** | Dev capture data is wiped after merge and attempts are re-issued ([After merge](#after-merge)). The projector and parsers read only the current payload versions. Bumped versions get no compat branch, there's no backfill, and there's no compare script for the extension (the old path stores nothing to compare with) |

## Corrections to 10, 03, 05 and the pr-plan

Where the code, or a closer look, differs from what the design docs say. These override them for this build.

- **The transcript parser was deleted, not split out.** Doc 10's "Already built" says `src/lib/helpers/harness/read-claude-transcript-lines.ts` exists. PR 1 (`32c36424`, #188) deleted it with `harness-cli/`, along with its test and the `ClaudeTranscript*` enums and types it imports. Restore all of them from `32c36424^`:
  - `git show 32c36424^:src/lib/helpers/harness/read-claude-transcript-lines.ts`;
  - its test;
  - the enums in `src/lib/enums/harness.ts`;
  - the types in `src/lib/types/harness.ts`.

  It moves to `src/lib/helpers/capture/read-claude-transcript-lines.ts`, because `src/lib/helpers/harness/` is deleted in PR 6. Drop whatever only the CLI used.
- **`is-own-harness-disclosure-version.ts` doesn't exist.** Nothing compares against V8. Every version check is `>= V5`, `>= V6`, `< V7` or `=== V1` (`should-ingest-claude-hook-event.ts:35`, `map-claude-edit-hook.ts:265`, `render-committed-claude-settings.ts:74`, `server/routes/harness.ts:265,299`, `has-behavioral-disclosure.ts:13`), so V9 and V10 pass all of them as numbers. The new gates are explicit sets in `src/lib/constants/capture.ts`, because V9 is not a superset of V8: `CAPTURE_TRANSCRIPT_DISCLOSURE_VERSIONS` and `CAPTURE_EXTENSION_DISCLOSURE_VERSIONS`, both `[V9, V10]`.
- **Bash needs an async `PreToolUse` hook too.** Snapshot `occurred_at` is the background upload's `receivedAt` (`to-snapshot-capture-event.ts`), so a window takes its time from its paired hook ([03 step 1](03-canonical-model.md#snapshot-attribution), `rebuild-snapshot-chain.ts`, `toPairedTime`). A `tool_pre` window has no hook to pair with: Bash fires no `PreToolUse` today (`HARNESS_CLAUDE_HOOK_EVENTS`, matcher `EDIT_TOOL_MATCHER`). From V9 the async-command `PreToolUse` registration also matches `Bash`. This also:
  - opens Bash spans at their real start, not `Post − duration_ms`;
  - leaves a writer when a Bash call's `PostToolUse` is lost, which is PR 2's blind spot.

  The old path ignores it: `mapClaudeHookEvent` returns nothing for `PreToolUse` (`map-claude-hook-event.ts:287`), and `mapClaudeEditHook` returns null for non-edit tools.
- **The async Pre can land after the Post.** A span opened by a Pre starts at `min(pre.occurredAt, post.occurredAt − duration_ms)`, not at `pre.occurredAt` alone (`project-spans.ts:206`). `build-writer-intervals.ts:148-151` takes `span.startedAt` whenever a Pre or a duration opened the span, and falls back to the turn start only when neither did.
- **A window needs to know what opened it.** The pr-plan says a tool observation "uploads only when `(tree, HEAD)` changed" and that the upload carries `openedBy`. That works only if an observation that uploads nothing still records itself as the opener of the next window. The script's `$state/last` today is `tree head boundary`. It becomes `tree head boundary session_id hook_key`, with `-` for an empty field, and every observation rewrites it. The next upload reads it as `openedBy`.
- **A window's interval comes from its two observations, not from the chain.** `rebuild-snapshot-chain.ts` sets a window's start to the previous uploaded window's time. With skipped observations, that previous window can be several commands back. The start is the opener's paired hook time, falling back to the previous chain window's time if the opener's hook is missing. The `tool_pre X` / `tool_post X` ends snap to X's span (see [3.4](#34-projection)).
- **The save rule applies to `untracked` residue only.** 03 says an `editor_file_saved` on the path "inside the gap makes it `human`". In a gap that an agent writer overlaps, a save can't say which hunks are whose, so the residue stays `unattributed`. In a gap with no writer while a turn ran, a save on the path makes it `human`. That gap is what's left between two per-command windows, which is the pr-plan's "hand edit while the agent is thinking" case. It gets a new basis, `editor_save`, so `idle_window` keeps meaning "no turn ran".
- **All seven extension metrics ship, not three.** The pr-plan names the save, terminal and idle metrics. 05 also keeps `active_ms`, `idle_ms`, `diff_review_ms`, `diff_review_count` and `review_after_turn_rate`, which 03's [Human activity](03-canonical-model.md#human-activity) defines. All seven are `ADD VALUE`s on `capture_metric_name`.
- **`active_ms` has no heartbeat.** Today it is heartbeat presence minus idle (`compute-activity-metrics.ts:247`). `workbench_heartbeat` is dropped ([02](02-raw-capture.md)), so it's 03's rule: the scope's span (`started_at` to `ended_at`, or to the last event while open) minus idle.
- **Diff review counts panel dwells, as today.** The extension sends two events:
  - `DiffPanelDwell` (`ms`, `startedAfter`): today's `diff_review_ms` and `diff_review_count` (`compute-activity-metrics.ts:196-204`);
  - `DiffFileViewed` (`path`, `ms`): per file.

  Both become `diff_viewed` actions. A dwell has a null `path`; a file view carries its path and `ms`. The two review metrics sum and count the null-path rows only, so a file viewed inside a dwell isn't counted twice. `review_after_turn_rate` is 03's rule: the share of completed turns followed by a dwell of at least `WORKBENCH_REVIEW_MIN_DWELL_MS` before the next prompt. It no longer reads `startedAfter`.
- **`manual_lines_changed` keeps PR 2's `working_tree` requirement.** 05 lists `saves`. Saves count changed lines, but L1 counts `human` `code_change` lines, which come from snapshots.

## Scope

### Checkpoint 1 — Transcript

#### 1.1 Disclosure V9/V10

| File | Change |
|---|---|
| `src/lib/enums/assessments.ts` | `AssessmentDisclosureVersion.V9 = 9`, `V10 = 10`. Stored as `integer` (`schema.ts:1602,3830`), so no migration. `resolveDisclosureVersion` reads `Object.values` and picks them up |
| `src/lib/constants/assessments.ts` | Two `ASSESSMENT_VISIBILITY_DISCLOSURES` entries. V9 is V7's lists, V10 is V8's, with the changes below |
| `src/lib/helpers/assessments/resolve-environment-disclosure-version.ts` | OwnHarness → `screenRecordingRequired ? V10 : V9` |
| `src/lib/constants/capture.ts` | `CAPTURE_TRANSCRIPT_DISCLOSURE_VERSIONS`, `CAPTURE_EXTENSION_DISCLOSURE_VERSIONS`, `CAPTURE_SHELL_DIFF_DISCLOSURE_VERSIONS` (all `[V9, V10]`) |
| `src/lib/helpers/capture/resolve-stream-capabilities.ts` | V9/V10 rows for every source ([Capabilities](#capabilities)) |

Changes to V7's lists for V9 (V8's for V10):

- **Seen, reworded:** the snapshot line becomes "…taken as diffs when you send a prompt, before and after each shell command the agent runs, and when the agent finishes (not keystrokes), with secret files left out".
- **Seen, added:** "the agent's token usage and model per reply, and its replies between tool calls".
- **Seen, added:** "with the Telos editor extension installed: the files you save, the terminal commands you run, when you're idle, and which diffs you view".
- **Not seen, unchanged:** "the model's private reasoning text" stays and now carries weight, because thinking is stored as a count and a length only. "your keystrokes" stays: a save is not a keystroke.

Every other place that reads a version compares with `>=`, `<` or `=== V1` and needs no change (see [Corrections](#corrections-to-10-03-05-and-the-pr-plan)). Grep `AssessmentDisclosureVersion.V8` and `V7` when building, to confirm.

#### 1.2 Client: `transcript` mode

As [10, Client](10-claude-code-transcript.md#client-transcript-mode), with these specifics:

| File | Change |
|---|---|
| `src/lib/helpers/harness/render-snapshot-script.ts` | `case "$2" in prompt\|stop\|tool_pre\|tool_post)` stays for `snapshot`. A new `[ "$1" = transcript ]` branch: read the hook from stdin, `sed` out `transcript_path` (or `agent_transcript_path` when the hook is `SubagentStop`), read `$gitdir/telos/transcripts/<basename>.offset`, `tail -c +$((offset+1)) \| head -c $HARNESS_TRANSCRIPT_RANGE_MAX_BYTES` into a temp file, and `curl -F range=@… -F sessionId=… -F sentAt=…`. On a 2xx, parse `consumedBytes` from the JSON with `sed` and write `offset + consumedBytes`. It takes no lock: offsets are per file, and a duplicated range dedupes server-side |
| `src/lib/helpers/harness/render-committed-claude-settings.ts` | For a version in `CAPTURE_TRANSCRIPT_DISCLOSURE_VERSIONS`, append an async command group `sh "$CLAUDE_PROJECT_DIR/.claude/hooks/telos-snapshot.sh" transcript` to `Stop`, `SubagentStop` and `SessionEnd` |
| `src/lib/constants/harness.ts` | `HARNESS_COMMITTED_SETTINGS_VERSION` 5 → 6; `HARNESS_TRANSCRIPT_RANGE_MAX_BYTES = 5 * 1024 * 1024`; `HARNESS_TRANSCRIPT_HOOK_TIMEOUT_SECONDS` |

#### 1.3 Ingest

`POST /api/harness/hooks/claude-code/transcript` in `server/routes/harness.ts`, authed and gated like `/snapshot`: the hook token, a Cursor host drop, `purpose === Repo`. Then [10, Ingest](10-claude-code-transcript.md#ingest):

1. **Consent gate:** the scope's `disclosure_version` must be in `CAPTURE_TRANSCRIPT_DISCLOSURE_VERSIONS`. Otherwise answer 200 with `consumedBytes` equal to the range length and store nothing.
2. **Split** into complete lines.
3. **Parse** with `readClaudeTranscriptLines`.
4. **Trim and redact** with `toTranscriptCaptureEvents`.
5. **Append** through `appendCaptureEvents` on the `agent_transcript` stream for `(scope, sessionId)`.
6. **Answer** `{ data: { consumedBytes } }`.

| File | Change |
|---|---|
| `src/lib/helpers/capture/read-claude-transcript-lines.ts` | Restored ([Corrections](#corrections-to-10-03-05-and-the-pr-plan)) |
| `src/lib/helpers/capture/to-transcript-capture-events.ts` | **New.** Parsed entries → capture event inputs: kind per [10, What is kept](10-claude-code-transcript.md#what-is-kept), `seq` = line `uuid` (no uuid → skipped), text blocks through `redactSecrets` and capped at `CAPTURE_MESSAGE_TEXT_MAX_CHARS` into `body_refs`, `emitter_occurred_at` = the line's `timestamp`, `occurred_at` from `correctEventOccurredAt` |
| `src/lib/helpers/capture/correct-event-occurred-at.ts` | **Moved** from `src/lib/helpers/workbench/` (the workbench import is updated, not duplicated). `acceptedAt` is the scope's `started_at` |
| `src/server/services/capture/capture-transcript-range.ts` | **New.** Resolves the scope, applies the gate, appends. Throws typed errors, like `capture-snapshot-window.ts` |
| `src/lib/schemas.ts` | `harnessTranscriptUploadSchema` (multipart meta: `sessionId`, `sentAt`); one payload schema per transcript kind |
| `src/lib/constants/capture.ts` | `CAPTURE_TRANSCRIPT_PAYLOAD_VERSION = 1` |

The lines of a sub-agent's file carry `agentId` and `isSidechain` and land on the parent session's stream (the hook's `session_id` is the parent's).

#### 1.4 Projection

`src/lib/helpers/capture-projector/project-transcript.ts` (**new**) runs in `projectScope` after turns and spans. `splitCaptureEvents` gains a third bucket, keyed by the stream's source rather than the payload shape. It joins lines to turns as in [10, Projection](10-claude-code-transcript.md#projection): by tool use, then by prompt (by `promptId` if the fixtures show it matches the hook's `prompt_id`, else by position), then by `parentUuid` order. It fills:

| L1 | Rule |
|---|---|
| `agent_turn.model` | The last assistant message's model |
| `agent_turn.input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_creation_tokens` | Summed over the turn's top-level messages, deduped by `messageId` |
| `agent_turn.thinking_block_count`, `thinking_chars` | Summed over the turn's top-level messages |
| `agent_session` token columns | Summed over the session's messages: a sub-agent's on the sub-agent session, keyed by `agentId` |
| `agent_session.model` | Unchanged when hooks set it; the transcript fills it only when it's null |
| `agent_span` `assistant_message` | One per assistant text block that isn't the turn's final reply. `detail.text_sha256` is a `capture_body` ref (the body is already on L0). Id from the transcript event id |
| `agent_span` `api_error` | One per error line, with status, retry attempt and max, and whether it was final in `detail` |
| `agent_span` `compaction` `detail` | Pre-compact tokens and trigger, merged into the `PreCompact` span nearest in time |
| `capture_stream.projected_unmatched_count` | Lines that matched no turn. Written by the load-and-write step beside `projected_event_count` |

The transcript never opens or closes a turn. A scope with no transcript stream has null columns and no `token_usage` capability.

`CAPTURE_PROJECTOR_VERSION` 3 → 4 (one bump for the whole PR).

### Checkpoint 2 — Editor extension + `human_action`

#### 2.1 Ingest

`/telemetry` (`server/routes/harness.ts:100`) stops answering "all rejected" for V9/V10 scopes:

1. Resolve the scope from the token's assessment, the same way the hook route does.
2. **Gate:** `disclosure_version` not in `CAPTURE_EXTENSION_DISCLOSURE_VERSIONS` → today's answer, nothing stored.
3. Parse each event against `harnessExtensionEventSchema`, a discriminated union of the six kept kinds (it reuses today's per-kind session-event schemas, `src/lib/schemas.ts:3973,4216,4251,4257,4298,4307`). `WorkbenchHeartbeat` and anything else are rejected.
4. Map each event with `toExtensionCaptureEvent` onto the scope's one `editor_extension` stream (`source_key` null, `provider` null):
   - `seq` = `clientEventId`;
   - `emitter_occurred_at` = the event's `occurredAt`;
   - `occurred_at` from `correctEventOccurredAt` with the batch's `sentAt`;
   - terminal commands through `redactSecrets`;
   - the extension's `worktreeId` not kept (one checkout per scope).
5. Answer `{ acceptedCount, duplicateCount, rejectedCount }` from `appendCaptureEvents`' result.

| Extension kind | `capture_event_kind` | Payload kept |
|---|---|---|
| `FileSaved` | `editor_file_saved` | `path`, `linesAdded`, `linesRemoved` |
| `TerminalCommandExecuted` | `editor_terminal_command` | `command` (redacted), `commandTruncated`, `exitCode`, `durationMs` |
| `IdleStarted` | `editor_idle_started` | `thresholdMs` |
| `IdleEnded` | `editor_idle_ended` | `idleMs` |
| `DiffFileViewed` | `editor_diff_file_viewed` | `path`, `ms` |
| `DiffPanelDwell` | `editor_diff_panel_dwell` | `ms`, `startedAfter` |

| File | Change |
|---|---|
| `src/lib/helpers/capture/to-extension-capture-event.ts` | **New** |
| `src/server/services/capture/capture-extension-batch.ts` | **New**: scope, gate, map, append |
| `src/lib/schemas.ts` | `harnessExtensionEventSchema`; the comment "Parsed only to be acknowledged" on `harnessTelemetryBatchSchema` goes |
| `src/lib/constants/capture.ts` | `CAPTURE_EXTENSION_PAYLOAD_VERSION = 1` |

The extension itself (`vscode-extension/`) doesn't change. It already sends these kinds, and its save suppression via `/me`'s `recentAgentFileWrites` stays as it is.

#### 2.2 `human_action`

New table, per [03](03-canonical-model.md#human_action): `id`, `scope_id`, `projector_version`, `kind` (`human_action_kind`: `file_saved`, `terminal_command`, `diff_viewed`, `idle`), `path`, `command`, `exit_code`, `verification_category`, `started_at`, `ended_at`, `duration_ms`. It has an index on `(scope_id, started_at)` and an FK to `capture_scope` with cascade. The id is UUIDv5 over the opening event's id, in a new `CAPTURE_HUMAN_ACTION_NAMESPACE`.

`src/lib/helpers/capture-projector/project-human-actions.ts` (**new**):

| Event | Action |
|---|---|
| `editor_file_saved` | `file_saved`, a point (`started_at = ended_at`, `duration_ms` 0) |
| `editor_terminal_command` | `terminal_command`, `ended_at = occurred_at`, `started_at = ended_at − durationMs`, `verification_category` from `toVerificationCategory(command)` |
| `editor_idle_started` + the next `editor_idle_ended` | `idle`, from the start to the end. An end with no start opens at `end − idleMs`. A start with no end is open (`ended_at` null) and counts no idle time |
| `editor_diff_panel_dwell` | `diff_viewed`, `path` null, `ended_at = occurred_at`, `duration_ms = ms` |
| `editor_diff_file_viewed` | `diff_viewed` with `path`, same timing |

`projectScope` returns `humanActions` with the other row sets. `diff-scope-projection.ts` and the load/write step gain the table.

#### 2.3 The save rule

`project-snapshot-changes.ts` (`toAttribution`) takes the scope's `file_saved` actions. If a gap's residue would be `untracked` and a save on the same path falls inside the gap, the residue is `human` with basis `editor_save`. `code_change_attribution_basis` gains `editor_save`.

A gap that an agent writer overlaps stays `unattributed` even with a save in it ([Corrections](#corrections-to-10-03-05-and-the-pr-plan)). Without an extension stream nothing changes.

#### 2.4 Metrics

`compute-capture-features.ts` gains seven metrics, each written only when the scope has the capability:

| Metric | Rule | Requires |
|---|---|---|
| `manual_save_count` | `file_saved` actions | `saves` |
| `terminal_command_count` | `terminal_command` actions | `terminal` |
| `idle_ms` | Sum of closed `idle` durations | `idle` |
| `active_ms` | Scope span − `idle_ms`, floored at 0 | `idle` |
| `diff_review_ms` | Sum of null-path `diff_viewed` durations | `diff_review` |
| `diff_review_count` | Count of null-path `diff_viewed` | `diff_review` |
| `review_after_turn_rate` | Completed turns followed, before the session's next prompt, by a null-path `diff_viewed` of at least `WORKBENCH_REVIEW_MIN_DWELL_MS`, over completed turns. Null with no completed turn. Capped at 1 | `diff_review` |

### Checkpoint 3 — Per-command Bash snapshots

#### 3.1 Settings

| File | Change |
|---|---|
| `src/lib/enums/harness.ts` | `SnapshotBoundary` gains `ToolPre = "tool_pre"`, `ToolPost = "tool_post"` |
| `src/lib/constants/harness.ts` | `HARNESS_SNAPSHOT_TOOL_MATCHER = "Bash"`, the one matcher used by the snapshot groups and the Bash `PreToolUse` registration. A second `PreToolUse` registration `{ commandOnly: true, matcher: HARNESS_SNAPSHOT_TOOL_MATCHER, sinceDisclosureVersion: V9 }`, after the edit one, so `shouldIngestClaudeHookEvent`'s `find` still reads the V6 entry first. `HARNESS_SNAPSHOT_LOCK_WAIT_STEPS = 20` (at 50 ms each) replaces `LOCK_ATTEMPTS = 5` |
| `src/lib/helpers/harness/render-committed-claude-settings.ts` | For `CAPTURE_SHELL_DIFF_DISCLOSURE_VERSIONS`, sync snapshot groups with matcher `Bash` on `PreToolUse` (`tool_pre`), `PostToolUse` and `PostToolUseFailure` (`tool_post`) |
| `server/lib/helpers/harness/render-claude-setup-script.ts` | Checked: it filters registrations the same way and needs no change beyond the new entry |

Both snapshot hooks are sync. Pre has to be, so the tree is frozen before the command runs. Post has to be too: async, it races the next tool call in the same message, whose writes would land in this command's window.

#### 3.2 Script: freeze in the foreground, the rest in the background

`render-snapshot-script.ts`:

- **Foreground (blocks the hook):**
  1. one `rev-parse` for toplevel, gitdir and HEAD;
  2. the lock, waiting `sleep 0.05` (falling back to `sleep 1` where fractional sleep fails) for up to `HARNESS_SNAPSHOT_LOCK_WAIT_STEPS`;
  3. `git add -A` into the private index;
  4. `write-tree`;
  5. extract `session_id` and the hook key (`tool_use_id`, else `prompt_id`) from the event with fixed `sed` expressions; an escaped quote fails the match and gives `-`;
  6. read and rewrite `$state/last` as `tree head boundary session_id hook_key`.
- **Skip:** for `tool_pre`/`tool_post`, if `tree` and `head` equal `last`'s, stop after rewriting `last`. Upload nothing. `prompt` and `stop` always upload, as today: their git context binds sessions to checkouts.
- **Background subshell (for every boundary):**
  - `diff-tree` into the manifest, the generated-attr probe, and the reflog scan. The scan starts from the `$head` entry so entries written after the freeze don't count.
  - `merge-base`, `symbolic-ref`, and the worktree key hash.
  - `/snapshot/missing`, the blob upload, and the final `curl`.

  Trees and commits are immutable, so the deferred diff can't race the next snapshot.
- **Upload form:** gains `openedByBoundary`, `openedBySessionId` and `openedByHookKey`, the old `last`'s fields. `prevBoundary` goes, because `openedByBoundary` replaces it.

A skipped observation (lock not taken in about 1 s) leaves `last` alone, so it only widens the next window.

#### 3.3 Ingest

`snapshotWindowPayloadSchema` gains `openedBy: { boundary, sessionId, hookKey } | null` and drops `prevBoundary`. `CAPTURE_SNAPSHOT_PAYLOAD_VERSION` 3 → 4. The seq format is unchanged ([pr1](pr1-scope-and-raw-capture.md#corrections-to-01-and-02)): `tool_pre:<session>:<tool_use_id>:<prev>..<tree>`.

#### 3.4 Projection

- **`rebuild-snapshot-chain.ts`:**
  - A window's start is its opener's paired hook time: `toPairedTime` on `openedBy`'s boundary, session and key. If that hook is missing, the start falls back to the previous chain window.
  - Boundary → hook: `tool_pre` → `PreToolUse`, `tool_post` → `PostToolUse` then `PostToolUseFailure`.
  - Each window carries `bracketToolUseId` when its opener is `tool_pre X` and it closes at `tool_post X`.
- **Snapping to the span:** a window closing at `tool_pre X` ends at X's span start, and one opened by `tool_post X` starts at X's span end. The async Pre's arrival time doesn't push X into its own neighbours' windows ([Corrections](#corrections-to-10-03-05-and-the-pr-plan)).
- **`project-snapshot-changes.ts`:** with exactly one overlapping writer, and that writer the span of `bracketToolUseId`, the basis is `command_window`, not `turn_window`. Writer overlap stays half-open.
- **`build-writer-intervals.ts`:** `startedAt` per [Corrections](#corrections-to-10-03-05-and-the-pr-plan).
- **`project-spans.ts`:** a Bash span opened by a Pre has the min start. The `PreToolUse` for a non-edit tool creates no proposal (`project-edit-changes.ts` already filters by edit tool; checked by a test).

#### Capabilities

`resolveStreamCapabilities`:

| Source | V9, V10 |
|---|---|
| `agent_hooks` | V6–V8's set |
| `working_tree_snapshot` | `working_tree`, `shell_diffs` |
| `agent_transcript` | `token_usage`, `intermediate_text` |
| `editor_extension` | `saves`, `terminal`, `idle`, `diff_review` |

The two new sources have `NONE` for V1–V8, and every source has `NONE` for a follow-up scope, as today.

## Schema and enums

All in `src/server/db/schema.ts` with matching TS enums in `src/lib/enums/capture.ts`, edited together:

| pgEnum | Appended values |
|---|---|
| `capture_source` | `agent_transcript`, `editor_extension` |
| `capture_capability` | `token_usage`, `intermediate_text`, `saves`, `terminal`, `idle`, `diff_review`, `shell_diffs` |
| `capture_event_kind` | `transcript_user_prompt`, `transcript_tool_results`, `transcript_assistant`, `transcript_api_error`, `transcript_compaction`, `transcript_queued_command`, `editor_file_saved`, `editor_terminal_command`, `editor_idle_started`, `editor_idle_ended`, `editor_diff_file_viewed`, `editor_diff_panel_dwell` |
| `agent_span_kind` | `assistant_message`, `api_error` |
| `code_change_attribution_basis` | `editor_save` |
| `capture_metric_name` | `manual_save_count`, `terminal_command_count`, `active_ms`, `idle_ms`, `diff_review_ms`, `diff_review_count`, `review_after_turn_rate` |
| `human_action_kind` (**new**) | `file_saved`, `terminal_command`, `diff_viewed`, `idle` |

| Table | Change |
|---|---|
| `capture_stream` | `projected_unmatched_count integer not null default 0` |
| `agent_turn` | `model`, `input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_creation_tokens`, `thinking_block_count`, `thinking_chars`, all nullable |
| `agent_session` | `input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_creation_tokens`, nullable |
| `human_action` | **New** ([2.2](#22-human_action)) |

The `SnapshotBoundary` values are TS-only (inside the payload), so they need no migration. `src/lib/types/capture.ts` gains the `assistant_message` and `api_error` arms of `AgentSpanDetail`, and the row types for `human_action`.

## Migration

Generated. The new values above go on PR 1's and PR 2's enums with `ADD VALUE`. Nothing in the same migration uses them, so the same-transaction rule isn't hit. Everything else is a new type, a new table and nullable column adds. It needs no hand fix and no rename prompt.

## After merge

1. `bun run db:generate` from this branch, rebased onto the latest `main`.
2. Merge.
3. `bun run db:migrate`.
4. **Wipe dev capture data:** `DELETE FROM capture_scope;` (L0 and L1 cascade from it). Today's tables are untouched.
5. Re-issue the test assessments. The disclosure is stamped at accept and the settings are rendered at provision, so only a freshly accepted own-harness attempt is V9/V10 and uploads transcripts.

There's no replay step: nothing older is kept.

## Tests

New:

| File | Covers |
|---|---|
| `tests/unit/capture/read-claude-transcript-lines.test.ts` | Restored from `32c36424^`, plus the new fixtures |
| `tests/unit/capture/to-transcript-capture-events.test.ts` | Each kept kind; dropped meta, thinking text, tool bodies and images; no uuid → skipped; text redacted and capped; clock shifted by skew and clamped |
| `tests/unit/capture/capture-transcript-range.test.ts` | A V8 scope stores nothing and consumes the whole range; a range ending mid-line consumes up to the last newline; a redelivered range adds no event; sub-agent lines land on the parent stream |
| `tests/unit/capture-projector/project-transcript.test.ts` | Join by tool use, by prompt, and between; tokens deduped by `messageId`; sub-agent usage on the sub-agent session; thinking counts; `assistant_message` excludes the final reply; `api_error`; compaction detail on the nearest `PreCompact`; unmatched lines counted; no transcript → null columns |
| `tests/unit/capture/to-extension-capture-event.test.ts` | Each kind; heartbeat rejected; command redacted; clock corrected |
| `tests/unit/capture/capture-extension-batch.test.ts` | V9 batch stored; V7/V8 batch stores nothing and answers as today; redelivered batch → duplicates |
| `tests/unit/capture-projector/project-human-actions.test.ts` | Each row of [2.2](#22-human_action), including an unpaired start and an unpaired end; a test command gets its verification category |
| `tests/unit/harness/render-snapshot-script.test.ts` (extend) | The rendered script has the `transcript` branch, the `tool_pre`/`tool_post` cases, the `last` format and the background split; `sh -n` parses it |
| `tests/unit/harness/render-committed-claude-settings.test.ts` (extend) | V9: transcript groups on `Stop`/`SubagentStop`/`SessionEnd`; Bash snapshot groups on `PreToolUse`/`PostToolUse`/`PostToolUseFailure`; Bash on the async `PreToolUse`. V8: none of these |

Updated:

- `rebuild-snapshot-chain.test.ts`:
  - a window's start comes from its `openedBy` hook, even when skipped observations sit between it and the previous upload;
  - a missing opener hook falls back to the previous window;
  - `bracketToolUseId` is set on a `tool_pre X` → `tool_post X` window only.
- `project-snapshot-changes.test.ts`:
  - two changing Bash calls in a turn → two `agent_shell` changes, each on its own span with `command_window`;
  - a hand edit between them, with a save on the path → `human` / `editor_save`;
  - the same without a save → `untracked`;
  - a save inside a window a command overlaps → still `unattributed`;
  - a late async Pre doesn't make the command a writer of the window before it.
- `project-snapshot-changes.test.ts`: a Bash call with a Pre and no Post is a writer.
- `project-scope.test.ts`: shuffled input with all four sources gives identical rows.
- `compute-capture-features.test.ts`: the seven metrics; a scope with no extension stream writes none of them.
- `tests/unit/workbench/resolve-environment-disclosure-version.test.ts` and `tests/unit/capture/resolve-stream-capabilities.test.ts`: V9/V10.

## Done when

- `bun run check` passes after each checkpoint.
- [10's Verification](10-claude-code-transcript.md#verification), minus its `harness-cli` check. The fixtures are captured from the current Claude Code and checked in. Whether user prompt lines carry a `promptId` matching the hook's `prompt_id` is recorded in `project-transcript.ts`'s join.
- On the dev stack (you run it), on a freshly accepted own-harness attempt:
  - the accept stamps V9, or V10 with recording, and the disclosure shows the new lines;
  - after a turn, its `agent_turn` has model and token columns, and its intermediate replies are `assistant_message` spans;
  - killing the Hono server mid-turn and restarting it: the next `Stop` uploads the remainder, and nothing is duplicated;
  - with the extension installed, a save, a terminal command, an idle spell and a diff view each reach `human_action`, and the seven metrics appear;
  - a turn with several file-changing Bash calls yields one `snapshot_window` per changing call. Each is `agent_shell` on its own span with basis `command_window`. Calls that change nothing (`ls`, a test run) upload nothing;
  - a hand edit saved in the editor while the agent is thinking, between two Bash calls, projects as `human`.
- An attempt still on V7/V8 (an older accept, if any is left) stores no extension or transcript events.
- Re-running `capture-project-scope` on a caught-up scope writes nothing.

## Out of scope

- **PR 4:** the session record and frozen metrics; `prompt_intent`.
- **PR 6:** switching readers (including `/me`'s `recentAgentFileWrites` and today's metrics), deleting `src/lib/helpers/harness/` and the old mapping.
- Transcript capture for Cursor, Codex, Gemini or Copilot ([Claude Code first](../own-harness/README.md)).
- Per-command snapshots for MCP tools or sub-agents. The matcher is one constant if that's wanted later.
- An opt-out from transcript capture.
- The workbench.
