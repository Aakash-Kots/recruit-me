# PR 2 — Canonical model (L1) + live metrics

`feat(capture): L1 projector and live rule metrics`

Part of [pr-plan](pr-plan.md). Builds [03](03-canonical-model.md) for what PR 1 captures (hooks, snapshots) and for the recording and GitHub external inputs, plus [05](05-annotations.md)'s rule features, computed live. Checked against `main` @ `c859d65` with PR 1's working tree on top (branch `aakashpr1-scope-plan`). Line numbers in PR 1 files refer to that tree.

After this PR, every scope's L0 events are projected into typed L1 rows about 10 s after they land, and live metric annotations are recomputed in the same transaction. Nothing reads L1 yet. Today's mapping, rollup, evals and pages are untouched ([dual-write](pr-plan.md#before-you-start)). The compare script ([10](#10-ops-scripts)) diffs the two side by side.

## Corrections to 03 and 05

Where the code, or a closer look, differs from what 03, 05 and the pr-plan say. These override them for this build.

- ~~**Blobs are cached in Redis, not reused from L1.**~~ Superseded while building: blobs, their cache and the sweep are replaced by `capture_body` ([6](#6-capture-bodies)). Reusing content from L1 still can't serve snapshot windows: every run needs a window's whole patch, and a fully explained window leaves no row to reuse content from. The bodies are now read from Postgres in the projection load instead.
- **Check-run upserts send nothing.** CI check runs aren't projected (decided 2026-10-03), so a new one changes no L1 row. The senders are the segment confirm, recording finalize and commit ingest ([8](#8-capturescopeappended)).
- **The segment trigger is `confirmSegment`, not `createSegmentUpload`.** `createSegmentUpload` (`src/server/services/assessment-recordings/create-segment-upload.ts:57`) writes a `pending` row. The segment counts only once `confirmSegment` (`confirm-segment.ts:49`) sets `uploaded` (`:103-109`).
- **`model_switch` ships in PR 2.** `PostModelSwitch` is a V5 hook (`src/lib/constants/harness.ts`, `HARNESS_CLAUDE_HOOK_EVENTS`), and L0 has stored it since PR 1 (`to-hook-capture-payload.ts:513`). Only `assistant_message` and `api_error` are transcript-only and wait for PR 3.
- **A sub-agent is linked to its launch by the `Agent` call's result, not by a tool-use id.** `SubagentStart`'s payload carries only `agent_id` and `agent_type` (`to-hook-capture-payload.ts`, `case SubagentStart`). The link is the `Agent` tool's `PostToolUse` `agent_result.agentId` (`toAgentResult`, `:189`), the same link `patchSubagentSession` uses today. Until that `PostToolUse` lands, `parent_span_id` is null and the sub-agent's turn is the parent session's turn open at `SubagentStart`. The launching tool is `Agent` (`HARNESS_CLAUDE_AGENT_TOOL_NAME`, `constants/harness.ts:33`); `Task` is its old name and is matched too.
- **A session belongs to a checkout through the windows it fires.** 03 step 3 takes "every session whose `cwd` is in" the checkout. But the snapshot payload (`snapshotWindowPayloadSchema`, `src/lib/schemas.ts:4876`) has `worktreeKey` and `worktreeRootName`, not a path to compare a `cwd` with. Every session with committed settings fires a window on each prompt and stop, so a session's checkouts are the `working_tree_snapshot` streams whose windows name its `session_id` in `hook.session_id`. Its sub-agents come with it.
- **Snapshot `code_change` rows are per file per window, not per hunk.** Every rule that labels residue works per path: the writer set is per window, and the lost-edit and named-path rules are per path. So the id is the window's event id plus the path, as `to-snapshot-code-edits.ts` does today.
- **A commit's id is per scope.** The bare sha as a primary key collides when one candidate pushes the same commit to two assessment repositories (a retake). The id is UUIDv5 of `scope_id|sha`, with `(scope_id, sha)` unique. `C:<sha>` still resolves within a scope. `assessment_commit` stores no push time (`schema.ts:2142-2184`), so `committed_at` replaces 03's `pushed_at`.
- **A failed check has no exit code to read.** PR 1 keeps no exit code: `toBashFacts` (`to-hook-capture-payload.ts:168`) keeps `interrupted` and `background_task_id`. Claude Code reports a non-zero exit as `PostToolUseFailure`, so the span's `outcome` is `failed` exactly then.
- **`plan_text` is new code.** Nothing in `src/` handles `ExitPlanMode` today; plan mode appears only as `permissionMode === Plan` (`compute-activity-metrics.ts:162`).
- **The final reply cap already exists.** `Stop.last_assistant_message` is capped at ingest at `CAPTURE_MESSAGE_TEXT_MAX_CHARS` (32,000, `src/lib/constants/capture.ts:14`). L1 copies it. There is no `CAPTURE_REPLY_TEXT_MAX_CHARS`.
- **Evidence keys don't change in this PR.** 03 lists `to-eval-evidence-key.ts` changes (`S:`, `D:`, `R:`, `E:` across three tables, `M:` removed). But today's `E:` and `M:` keys (`src/lib/helpers/workbench/to-reasoning-evidence-key.ts:14,16`) name `assessment_session_event` and `assessment_agent_message` rows, which every eval still cites until PR 6. PR 2 derives the ids. PR 5's `resolveEvidence` and PR 6's reader switch change the keys.
- **Copy only what changes.** The pr-plan copies seven helpers. Four of them are used unchanged or not at all:
  - **Imported in place:** `split-snapshot-patch.ts`, `subtract-explained-hunks.ts` and `is-same-edit-path.ts`. They're pure and their behaviour doesn't change. PR 6 moves them when it deletes `src/lib/helpers/harness/`.
  - **Copied and adapted:** `map-claude-edit-hook.ts` (it reads the edit bodies, not the hook body), `merge-code-edit.ts` (it folds events in memory, not into a locked row) and `summarize-agent-edit-retention.ts` (it writes per change, not per scope).
  - **Replaced:** `classify-snapshot-window.ts` and `to-snapshot-code-edits.ts`, by snapshot attribution.
  - **Not copied:** `map-claude-hook-event.ts` maps hooks into today's session-event kinds, which L1 doesn't use. The helpers it imports (`classifyClaudeTool`, `toCwdRelativePath`, `isSensitiveFilePath`) are imported in place.
- **The scope carries a projection version too.** A scope with commits or a recording but no stream has no stream to hold a `projected_version`. `capture_scope` gains `projected_version` and `projected_at` beside the external-input counts. Replay finds stale scopes by that column ([9](#9-replay)).
- **The write is a diff.** A full upsert of every row every 10 s rewrites thousands of unchanged rows per run. The load reads the scope's current L1 rows in the same snapshot. A pure diff then writes only inserts, changed rows and deletes. A replay at the same version writes nothing, which is 03's "no-op" taken literally.
- **Two FKs are plain columns.** `agent_session.parent_span_id` → `agent_span` → `agent_session` is a cycle, and `agent_span.parent_span_id` is a self-reference. Both stay indexed text columns without a constraint. The projector writes a scope's rows in one transaction, so they're consistent anyway. Every other L1 reference is an FK.
- **Capability requirements, checked against today's nulls** (`compute-activity-metrics.ts:231-237`):
  - **`compaction_count` and `plan_mode_prompt_count` require `permissions`.** Both are V5 facts: `PreCompact` is registered at V5, and `permission_mode` is kept from V5 (`to-hook-capture-payload.ts`, `isFullHookSet`). `permissions` is the capability V5 grants with the full hook set; there is no narrower one. 05 says "tool calls", which would turn today's V3/V4 null into a 0.
  - **`manual_lines_changed` requires `working_tree`.** In PR 2 it counts `human` `code_change` lines, which come from snapshots, not saves.
- **The recording gap reason becomes a pgEnum.** `RecordingGapReason` (`src/lib/enums/assessment-recordings.ts:161`) is TS-only, inside the coverage stamp's jsonb. `media_coverage.gap_reason` is a column, so it gets `recording_gap_reason` with identical values, and the enum's "TS-only" comment goes.
- **`media_coverage`'s kind is the recording stream.** 03's `recording_kind (screen, camera)` is today's `assessment_recording_stream` (`schema.ts:357`). It is reused as the column `stream`.
- **The annotation enums ship with one value each.** `capture_annotation_kind` is `metric` and `capture_annotation_producer` is `rule`. PR 4 appends `prompt_intent` and `model` with `ADD VALUE`, alongside its other annotation columns.

## Corrections found while building

Checked against `main` @ `32c3642` during the build. Where this list and the Scope sections below disagree, this list is what shipped.

1. **Bash, MCP and Agent calls have no `PreToolUse`.** It is registered only for the edit tools (`HARNESS_CLAUDE_HOOK_EVENTS`, V6 matcher on `ClaudeEditToolName`). Their spans open at `PostToolUse` / `PostToolUseFailure`, with `started_at` = Post `occurred_at` − `duration_ms`. A foreground Bash writer is `[Post − duration_ms, Post]`, or `[turn start, Post]` with no duration. An MCP call is the same. **Known blind spot until PR 3:** a Bash call with no Post at all (lost, or still running and not in `Stop.background_tasks`) leaves no writer, so its writes read as `human`. The compare script counts that as expected.
2. **`toUuidV5` is async** (`crypto.subtle`), so `projectScope` and every id-deriving helper return Promises. They are still pure.
3. **The edit diff cap is `maxEditLength`, not `timeout`.** `map-claude-edit-hook.ts` passes a wall-clock `timeout` to `structuredPatch`, which would make the projection depend on machine speed. Over the cap, the content is unknown: an empty patch with `patch_truncated` true.
4. **`plan_text` is capped at 2,000 characters by L0.** Non-edit `tool_input` is stored through `toRedactedCaptureJson({ maxChars: 2000 })`. `plan_text` copies what L0 has, and `plan_truncated` is true when the stored value hit the cap. L0 is unchanged.
5. **`session_id` is not in hook payloads.** It is the stream's `source_key`. Sub-agent hooks are on the parent session's stream and carry `agent_id` and `agent_type`, so the projector receives the streams with the events.
6. **A window pairs with its hook by derived id.** The hook event id is `toCaptureEventId` over the window's `hook` (`session_id`, `hook_event_name`, `prompt_id` or `tool_use_id`). The plain seq is tried first, then the `:blocked` seq. An unpaired window uses its own `occurred_at`, which only widens it.
7. **A blocked prompt and its later allowed delivery are two turns.** The blocked turn is zero-length, has `outcome: blocked` and no spans. Spans, the expansion and snapshot pairing attach to the allowed turn. `prompt_count` excludes blocked turns.
8. **Sub-agent ids never depend on the link.** The session id is v5 of `stream_id|agent|<agent_id>`; the `subagent` span is v5 of the `SubagentStart` event id; the launching `Agent` call is an ordinary `tool_call` span. When the Agent `PostToolUse` lands, only `parent_span_id` changes.
9. **The diff compares canonical rows.** Dates as epoch ms, `value_numeric` as a number, jsonb with sorted keys; the projector sorts `target_paths` and `candidate_span_ids`. The current rows are loaded through typed selects, so both sides share types.
10. **A scope deleted mid-run writes nothing.** The write transaction first locks the scope row `for key share`. If it's gone, the run returns zero counts.
11. **`median_prompt_gap_ms` is unrounded today.** The live value is stored as `numeric`; the parity test and the compare script round today's value before comparing.
12. **`main`'s typecheck was broken.** `schema.ts` imported `EvalRunEventPayload`, which `src/lib/schemas.ts` never defined. This PR defines it and the `EvalRunEventKind` enum it needs.

**Projector details decided in the build:**

- **Turns and spans:** an edit's permission skew is measured from its span's start; an unpaired `PermissionDenied` makes no span; a session's `ended_at` is its last event; `npm X` is accepted as a runner alongside `npm run X`.
- **Edit changes:** a change exists only for an edit tool call; `rejected` is set at the earliest close at or after `proposed_at`; a `Write` that creates a file over the diff cap has unknown content; a sensitive path's change has 0 lines.
- **Snapshot attribution:**
  - `command_window` is not produced yet; writer overlap is half-open.
  - A truncated landed edit leaves the residue unattributed.
  - A lost Post applies every proposal on the path, and `inferred` applies only within one session.
  - Writers come from spans; an async sub-agent's writes are credited to its own session.
- **Media coverage:** stamped gaps are screen-only, each assigned to the take running when it opened, else the first take; camera gaps are interior only; purging footage deletes the covered rows.
- **Live metrics:** permission, compaction and tool counts are top-level only. A tool call counts once its result lands (outcome not `open`). Coverage counts only `applied` and `modified` changes. The annotation id omits `subject_key`, since every live row is scope-level.
- **Load and write:**
  - A follow-up's recording is loaded by kind `follow_up` on its attempt, and follow-up scopes load no commits.
  - Inserts and updates are one batched upsert per table (`ON CONFLICT (id) DO UPDATE`), parents first.
  - Deletes run last, children first, so no cascade removes a row this run keeps.
  - A body an event names but the scope lacks fails the load (`CaptureBodyMissingError`), since bodies and events share a transaction. An event with no edit body is projected as unknown content.
- **Senders:**
  - `resolveCaptureScopeId` became `sendAttemptCaptureScopeAppended({ assessmentId, scopeKind })`, which also swallows a failed lookup.
  - Purging recording footage enqueues both of the attempt's scopes too.
  - Only `appendCaptureEvents` sends with `void`; the others `await` the (non-throwing) send.
  - No test suites were added for `confirmSegment` or `ingestAssessmentCommits`.

## Scope

### 1. Schema

`src/server/db/schema.ts`:

**pgEnums**, each mirrored in a TS enum with identical values:

| pgEnum | TS enum | Values |
|---|---|---|
| `agent_turn_outcome` | `AgentTurnOutcome` (`src/lib/enums/capture.ts`) | `completed`, `interrupted`, `failed`, `blocked`, `open` |
| `agent_span_kind` | `AgentSpanKind` (capture) | `tool_call`, `permission`, `subagent`, `compaction`, `task`, `config_change`, `instructions_loaded`, `notification`, `model_switch` |
| `agent_span_outcome` | `AgentSpanOutcome` (capture) | `succeeded`, `failed`, `interrupted`, `allowed`, `denied`, `open` |
| `verification_category` | `VerificationCategory` (capture) | `test`, `build`, `lint`, `typecheck` |
| `code_change_origin` | `CodeChangeOrigin` (capture) | `agent_tool`, `agent_shell`, `human`, `unattributed` |
| `code_change_status` | `CodeChangeStatus` (capture) | `proposed`, `applied`, `modified`, `rejected`, `failed` |
| `code_change_attribution_basis` | `CodeChangeAttributionBasis` (capture) | `edit_hook`, `command_window`, `turn_window`, `no_agent_writer`, `inferred` |
| `claude_session_start_source` | `ClaudeSessionStartSource` (existing, `src/lib/enums/harness.ts:40`) | its five values |
| `claude_stop_failure_kind` | `ClaudeStopFailureKind` (existing, `harness.ts:49`) | its six values |
| `claude_permission_mode` | `ClaudePermissionMode` (existing, `harness.ts:59`) | `default`, `plan`, plus `acceptEdits`, `bypassPermissions`, `dontAsk`, `auto` added to the TS enum. Today's enum holds only the two the rollup branches on; a column needs every value Claude Code sends. An unknown mode projects as null |
| `recording_gap_reason` | `RecordingGapReason` (existing) | its six values |
| `capture_annotation_kind` | `CaptureAnnotationKind` (capture) | `metric` |
| `capture_annotation_producer` | `CaptureAnnotationProducer` (capture) | `rule` |
| `capture_metric_name` | `CaptureMetricName` (capture) | The 17 metrics in [7](#7-live-rule-features) |

`claude_stop_failure_kind` gains `other`, in both the pgEnum and the TS enum. Today's `toTurnErrorKind` folds unknown errors into `ExecutionError` (`map-claude-hook-event.ts:140-153`); a column needs a value for them.

**L1 tables.** Every table has 03's [common columns](03-canonical-model.md#common-columns): `id` (text pk, deterministic), `scope_id` (fk → `capture_scope`, cascade, indexed) and `projector_version` (integer). Columns as 03 lists them, except:

| Table | Differences from 03 | Indexes |
|---|---|---|
| `agent_session` | No token columns (PR 3). `parent_span_id` without an FK ([Corrections](#corrections-to-03-and-05)) | `scope_id`; `parent_session_id` |
| `agent_turn` | No `model`, token or thinking columns (PR 3) | `(scope_id, started_at)`; `session_id` |
| `agent_span` | `parent_span_id` without an FK. `kind` has no `assistant_message` or `api_error` yet, and no `text` column (PR 3) | `(scope_id, started_at)`; `turn_id`; `session_id` |
| `code_change` | As 03 | `(scope_id, path)`; `turn_id` |
| `commit` | `id` = UUIDv5 of `scope_id|sha`; `committed_at` replaces `pushed_at`; `files_changed` nullable, as `changed_file_count` is | unique `(scope_id, sha)` |
| `media_coverage` | `recording_id` (fk → `assessment_recording`, cascade), `stream` (`assessment_recording_stream`), `covered`, `gap_reason` (`recording_gap_reason`, nullable), `started_at`, `ended_at` | `(scope_id, started_at)` |

FKs within L1 (`session_id`, `turn_id`, `span_id`, `parent_session_id`) cascade, so a deleted session takes its rows with it. The table name `commit` is a non-reserved keyword in Postgres and drizzle quotes identifiers; the TS export is `captureCommit` so it doesn't read as a verb.

**`capture_annotation`**, live rule rows only ([pr-plan](pr-plan.md#pr-2--canonical-model--live-metrics)): `id`, `scope_id`, `subject_key`, `kind`, `producer`, `version`, `metric_name`, `value_numeric` (numeric), `value` (jsonb, typed per metric), `created_at`.
- Check: `metric_name` is set if and only if `kind = metric`.
- Unique `NULLS NOT DISTINCT` on `(scope_id, kind, metric_name, version, subject_key)`.
- No `session_record_id`, `run_id` or `quote`: PR 4.

**Watermark columns:**

| Table | Column | Notes |
|---|---|---|
| `capture_stream` | `projected_event_count` | integer, not null, default 0 |
| | `projected_version` | integer, nullable |
| | `projected_at` | timestamp, nullable |
| `capture_scope` | `projected_version`, `projected_at` | As above ([Corrections](#corrections-to-03-and-05)) |
| | `projected_recording_segment_count`, `projected_commit_count` | integer, nullable. What the last run read |

**Row types** for every new table go in `src/server/db/types.ts`, beside PR 1's.

### 2. Enums, types, constants, schemas

| File | Change |
|---|---|
| `src/lib/enums/capture.ts` | The new enums above |
| `src/lib/enums/harness.ts` | `ClaudePermissionMode` gains its four values; `ClaudeStopFailureKind` gains `Other` |
| `src/lib/enums/assessment-recordings.ts` | `RecordingGapReason`'s comment drops "TS-only" |
| `src/lib/types/capture.ts` | The L1 row types (`AgentSessionRow`, `AgentTurnRow`, `AgentSpanRow`, `CodeChangeRow`, `CaptureCommitRow`, `MediaCoverageRow`), `CaptureRowSet` (one array per table), `ProjectScopeInput`, `ScopeProjectionDiff`, `CaptureFeature`, `CaptureFeatureValue`, and the other helper inputs below. Row types are the pure shapes, not `$inferSelect`, so `src/lib/` doesn't import the schema; a type test pins them to the tables. They are also the session record's types ([04](04-session-record.md#contents)) |
| `src/lib/constants/capture.ts` | `CAPTURE_PROJECTOR_VERSION = 1`; one UUIDv5 namespace per L1 table and one for annotations; `CAPTURE_PROJECTION_DEBOUNCE = "10s"` and `CAPTURE_PROJECTION_MAX_WAIT = "1m"`; `CAPTURE_PROJECTION_RETRIES`; `CAPTURE_PROJECTION_GLOBAL_CONCURRENCY`; `CAPTURE_PROJECTION_WRITE_BATCH_SIZE` (500 rows per statement); `CAPTURE_KEYLESS_DEDUP_WINDOW_MS` (1,000); `CAPTURE_PERMISSION_PAIR_WINDOW_MS` (600,000) and `CAPTURE_PERMISSION_PATH_SKEW_MS` (5,000); `CAPTURE_OUTPUT_TAIL_CHARS` (1,000); `CAPTURE_VERIFICATION_PROGRAMS` ([4](#4-verification-category)); `CAPTURE_BODY_LOAD_BATCH_SIZE` (1,000 hashes per load query); `CAPTURE_REPLAY_PAGE_SIZE` (500) |
| `src/lib/constants/inngest-events.ts` | `INNGEST_EVENT_CAPTURE_SCOPE_APPENDED = "capture/scope.appended"` and `INNGEST_EVENT_CAPTURE_PROJECTION_REPLAY_REQUESTED = "capture/projection.replay-requested"` |
| `src/lib/schemas.ts` | The two events' data schemas (`{ scopeId }` and `{}`), typed in `workers/workflows/inngest-client.ts` like `ActivityMetricsRollupEvent` (`:88-89`); one `agent_span.detail` schema per span kind (`agentSpanDetailSchema`, a discriminated union on `kind`) |
| `src/lib/helpers/capture/to-capture-ids.ts` | `toCaptureRowId({ namespace, name })`, the one L1 id derivation. Each projector file names its namespace and its name parts, per 03's [id table](03-canonical-model.md#deterministic-ids) |

### 3. The projector (pure)

All new, in `src/lib/helpers/capture-projector/`. No I/O: every rule is unit-tested from fixture events.

| File | Does |
|---|---|
| `project-scope.ts` | `projectScope(input: ProjectScopeInput): Promise<CaptureRowSet>`. Sorts events by `(occurred_at, id)`, applies the keyless dedup, runs the files below, and stamps `projector_version`. The input is the scope, its streams, its events, the bodies they name by sha256, and the external inputs. Returns `{ rows, bodies }`: its last step, `externalize-projection-bodies.ts`, hashes turn and code change texts into `*_sha256` refs |
| `dedup-keyless-hooks.ts` | 03's [keyless hook dedup](03-canonical-model.md#keyless-hook-dedup). The keyless kinds are those `toClaudeHookDiscriminator` gives no discriminator (`SessionEnd`, `PermissionRequest`/`Denied`, `Notification`, `Pre`/`PostCompact`, `ConfigChange`, `PostModelSwitch`, `CwdChanged`) |
| `project-agent-sessions.ts` | One top-level session per `agent_hooks` stream (`source_key` = `session_id`), one sub-agent session per `agent_id` under it. `start_source` from the first `SessionStart`. `model`: the last of `SessionStart.model` and `PostModelSwitch.to_model`; a sub-agent's from its `agent_result.resolvedModel`. The parent link as in [Corrections](#corrections-to-03-and-05) |
| `project-turns.ts` | 03's [Turns](03-canonical-model.md#turns). `expanded_command` from `UserPromptExpansion.command_name` with the same `prompt_id`. `plan_text` from the `ExitPlanMode` call's `tool_input.plan` in the turn. `failure_kind` from `StopFailure.error ?? error_type`, unknown values as `other` |
| `project-spans.ts` | One span per tool call (opened by `PreToolUse`, or by the `PostToolUse` when the pre-hook is missing, keyed by `tool_use_id`), compaction (`PreCompact` → `PostCompact`), task (`TaskCreated` → `TaskCompleted` by `task_id`), sub-agent launch, notification, config change, instructions load and model switch. `target_paths` are cwd-relative (`toCwdRelativePath`). A tool call's `outcome`: `succeeded`, `failed` on `PostToolUseFailure`, `interrupted` when `is_interrupt` or `interrupted`, `open` with no Post. A sub-agent's spans carry the parent's `turn_id` ([03](03-canonical-model.md#sub-agents)) |
| `pair-permissions.ts` | 03's [Permission pairing](03-canonical-model.md#permission-pairing), with the two window constants |
| `to-verification-category.ts` | [4](#4-verification-category) |
| `project-edit-changes.ts` | 03's [Edit outcome](03-canonical-model.md#edit-outcome). Folds each `(session, tool_use_id, path)`'s edit events in time order with `mergeEditChange`. `rejected` when the change is still `proposed` at its turn's close or at its sub-agent's `SubagentStop`, matching `rejectPendingCodeEdits` (`record-code-edits.ts:86`). Basis `edit_hook`. A missing edit body makes the content unknown: an empty `patch` with `patch_truncated` true, which retention counts as unknown |
| `to-edit-change.ts` | Copied from `map-claude-edit-hook.ts`, reading the `edit_input` and `edit_response` bodies (parsed as `CaptureJson`) instead of the hook body. Keeps its diff building, status rule, sensitive-path rule and `toStoredCodeEditPatch` cap. Drops the hashes (03 has no hash columns) and the disclosure check (the `edits` capability already gates L0) |
| `merge-edit-change.ts` | Copied from `merge-code-edit.ts`: same ranks, same late-proposal rule |
| `rebuild-snapshot-chain.ts` | Step 1 of 03's [Snapshot attribution](03-canonical-model.md#snapshot-attribution). A window's time is its paired hook event's `occurred_at`. The pair is found by id: the hook's `seq` is `toHarnessClientEventId` over the window's `hook` (`session_id`, `hook_event_name`, `prompt_id` or `tool_use_id`), so its event id is derivable. A window without a pair keeps its own `occurred_at`. A link whose `prevTree` isn't the previous window's `tree` is a gap: the missing windows' changes are never seen, and the window after a gap opens at the last known window time, so its writer set only widens. A `headMoved` window attributes nothing, as today |
| `build-writer-intervals.ts` | Step 3, over the sessions linked to the checkout ([Corrections](#corrections-to-03-and-05)) and their sub-agents. Foreground Bash: `PostToolUse.occurred_at − duration_ms` to that `occurred_at`, else the turn's start to the Post (correction 1). Background shell (`run_in_background`, `background_task_id`): launch until the first `Stop` whose `background_tasks` no longer lists it, else session end. Background sub-agent (`agent_result.status = async_launched`): `SubagentStart` to `SubagentStop`. MCP call (`mcp__*`): Post-derived, like Bash |
| `project-snapshot-changes.ts` | Steps 2, 4, 5 and 6. Splits each window's patch with `splitSnapshotPatch`, subtracts landed agent edits to the same path resolved inside the window with `subtractExplainedHunks`, and labels each file's residue. **Turn-level windows (all of PR 2):** no overlapping writer → `human`, `no_agent_writer`; writers all in one agent session → `agent_shell`, `turn_window`, with `span_id` when there is exactly one and `candidate_span_ids` otherwise; writers in two or more sessions (a parent and a sub-agent, or two sessions in one checkout) → `unattributed`, `turn_window`, with every candidate. Of several candidates, exactly one whose command names the path → `agent_shell`, `inferred`. **Lost edit hook:** residue on the path of an edit `PreToolUse` with no landed Post is subtracted against that proposal. Fully explained → that change becomes `applied`, `resolved_at` = the window time. Otherwise the residue is `unattributed` with the proposal's span as candidate |
| `apply-edit-retention.ts` | Copied from `summarize-agent-edit-retention.ts` (`:84`): the same pools and rules, writing `kept_lines`, `rewritten_lines` and `reverted_lines` per `agent_tool` change. Truncated or sensitive rows leave them null |
| `project-commits.ts` | One row per `isCountedCandidateCommit` row (`src/lib/helpers/assessments/commit-filters.ts:10`) |
| `project-media-coverage.ts` | Per recording and stream, uploaded segments merged into covered spans with `resolveRecordingCoverage`'s tolerance (`ASSESSMENT_RECORDING_GAP_TOLERANCE_MS`). **Gap rows:** once the coverage stamp exists, its stamped gaps and reasons; before that, only the interior gaps between covered spans, with reasons from `listRecordingGaps` over the takes, so the projection never depends on "now". Ids: UUIDv5 of `recording_id|stream|covered|started_at` |
| `diff-scope-projection.ts` | `diffScopeProjection({ current, next }): ScopeProjectionDiff`. Per table, the rows to insert, update (any column differs) and delete. Same for live annotations |

**Verbatim copies.** `to-edit-change.ts`, `merge-edit-change.ts` and `apply-edit-retention.ts` duplicate code that PR 6 deletes from `src/lib/helpers/harness/` and `assessment-evals/`. Each carries a one-line comment naming the original, so PR 6 can find it.

### 4. Verification category

`toVerificationCategory(command: string): VerificationCategory | null`, used for `Bash` spans now and terminal commands in PR 3:

1. Split on `&&`, `||`, `;` and `|`.
2. In each segment, strip leading `NAME=value` assignments and take the program.
3. For a runner, take its script name instead:
   - `bun run X`, `npm run X`, `pnpm X`, `yarn X`, `bun X`;
   - `npx X`, `bunx X`;
   - `cargo X`, `go X`, `make X`;
   - `python -m X`, `uv run X`.
   A script name with a colon (`test:unit`) is matched by the part before the colon.
4. Match the name against `CAPTURE_VERIFICATION_PROGRAMS`. The first segment that matches wins.

| Category | Names |
|---|---|
| `test` | `test`, `tests`, `vitest`, `jest`, `pytest`, `mocha`, `check` (a combined check script runs the tests) |
| `build` | `build` |
| `lint` | `lint`, `eslint`, `biome`, `vet`, `clippy` |
| `typecheck` | `tsc`, `typecheck` |

`ls tests/`, `cat build.log` and `grep -r test` get no category: the program is `ls`, `cat` or `grep`. Today's `VERIFY_COMMAND_PATTERN` (`summarize-ai-collaboration-turns.ts:65`) stays where it is until PR 6.

A span with a category keeps the last `CAPTURE_OUTPUT_TAIL_CHARS` of its stored `tool_output` (or `error`) in `detail.output_tail`.

### 5. Load and write

New in `src/server/services/capture/`:

| File | Does |
|---|---|
| `load-scope-projection-input.ts` | `loadScopeProjectionInput({ scopeId })`. One `db.transaction(..., { isolationLevel: "repeatable read", accessMode: "read only" })`, the repo's first explicit isolation level. Reads the scope, its streams and every event, the scope's current L1 rows and live annotations, and the external inputs. **Recording:** the scope's recordings (`work_session` for an assessment scope, `follow_up` for a follow-up scope), their `uploaded` segments, and the coverage stamp. **GitHub:** the commits of the assessment's repository (`assessment_repository.assessment_id`, `schema.ts:1730`). The bodies its events name are read in the same transaction, `CAPTURE_BODY_LOAD_BATCH_SIZE` hashes per query |
| `project-capture-scope.ts` | `projectCaptureScope({ scopeId })`. Load, `projectScope`, `computeCaptureFeatures`, `diffScopeProjection`, then one write transaction. **Write order:** lock the scope, insert the bodies the upserted rows name that no stored row names yet (`ON CONFLICT DO NOTHING`), then upsert parents first (top-level sessions, sub-agent sessions, turns, spans, code changes, commits, coverage, annotations), then delete children first, each in batches of `CAPTURE_PROJECTION_WRITE_BATCH_SIZE`. Then the watermark: each stream's `projected_event_count` is the number of events the load read, plus `projected_version` and `projected_at`; the scope's two counts and the same two fields. Returns counts only |

A scope with no streams and no external inputs still gets its watermark, so replay doesn't pick it again.

Concurrency is one run per scope ([7](#7-the-inngest-functions)), and only the projector writes L1. So the current rows the load read are still current at write time, and the diff is exact.

### 6. Capture bodies

Added while building (decided 2026-10-04), replacing PR 1's Storage blobs, the Redis blob cache and the orphan sweep. Design: [02](02-raw-capture.md#capture_body).

- **Schema:** `capture_body(scope_id, sha256, content)`, primary key `(scope_id, sha256)`, with a check that the hash matches the content. `capture_event` loses `blob_key`, `blob_sha256` and their pair check, and gains `body_refs` jsonb. `agent_turn.prompt_text`, `final_reply` and `plan_text` become `prompt_sha256`, `final_reply_sha256` and `plan_sha256`; `code_change.patch` and `proposed_patch` become `patch_sha256` and `proposed_patch_sha256`. Each ref has a composite foreign key `(scope_id, *_sha256)` → `capture_body`, cascade.
- **Ingest:** `to-hook-capture-payload.ts` and `to-snapshot-capture-event.ts` return `bodies` by `CaptureBodyField`; both payload versions go to 2. `appendCaptureEvents` replaces NUL, hashes with `toCaptureBody`, dedups the batch and inserts the bodies in its transaction, before the events.
- **Projector:** stays on text. `readEventBody` resolves an event's field through its `body_refs`. `externalizeProjectionBodies` runs last in `projectScope`.
- **Deleted:** `capture-blob-cache.ts`, `sweep-orphaned-capture-blobs.ts` and its activity and cron, `CAPTURE_STORAGE_PREFIX`, the `CAPTURE_BLOB_*` constants and `toCaptureBlobKey`.
- `CAPTURE_PROJECTOR_VERSION` goes to 2.

### 7. Live rule features

`src/lib/helpers/capture-features/`, all new:

| File | Does |
|---|---|
| `turn-features.ts` | `prompt_count`, `median_prompt_gap_ms`, `median_prompt_chars`, `interrupt_count`, `failed_turn_count`, `plan_mode_prompt_count` |
| `span-features.ts` | `tool_use_count`, `permission_prompt_count`, `compaction_count`, `subagent_tool_call_count` |
| `session-features.ts` | `session_count`, `subagent_count`, `subagent_type_counts` |
| `code-change-features.ts` | `rejected_edit_count`, `modified_edit_count`, `manual_lines_changed`, `attributed_line_coverage` |
| `compute-capture-features.ts` | The list of every feature, and `computeCaptureFeatures({ rows, capabilities })`. Skips a feature whose `requires` no stream has, and derives each row's id from `(scope_id, kind, metric_name, version, subject_key)` |

Each feature is a `CaptureFeature`: `{ name, version, requires, compute }` ([05](05-annotations.md#how-they-run)). Every `version` starts at 1.

| Metric | Requires | Notes against today (`compute-activity-metrics.ts`) |
|---|---|---|
| `prompt_count`, `median_prompt_gap_ms`, `median_prompt_chars`, `failed_turn_count`, `session_count` | `prompts` | Same rules. Blocked turns aren't counted; today they never reach `assessment_session_event` |
| `interrupt_count` | `prompts` | Counts `interrupted` turns. Today's own-harness value is always 0: no hook maps to `AgentTurnInterrupted` |
| `tool_use_count` | `tool_calls` | Top-level sessions only, as today |
| `plan_mode_prompt_count`, `permission_prompt_count`, `compaction_count` | `permissions` | [Corrections](#corrections-to-03-and-05) |
| `subagent_count`, `subagent_tool_call_count`, `subagent_type_counts` | `subagents` | `subagent_type_counts` in `value`, `value_numeric` null |
| `rejected_edit_count`, `modified_edit_count` | `edits` | `agent_tool` changes only, as today |
| `manual_lines_changed` | `working_tree` | `human` lines only, never `unattributed`. Today it counts extension saves, so it's 0 for own-harness |
| `attributed_line_coverage` | `working_tree` | New. Null when nothing changed |

`median_prompt_gap_ms` is within each session, as today (`compute-activity-metrics.ts:41`).

### 8. `capture/scope.appended`

`src/server/services/capture/send-capture-scope-appended.ts`, **new**: `sendCaptureScopeAppended({ scopeId })`. It sends the event with no id; the debounce collapses bursts, and a deduplicating id could drop the last event of a burst after a run had already started. A failure is logged and swallowed, like `send-activity-metrics-rollup.ts:29-48`, because ingest must never fail on it.

`sendAttemptCaptureScopeAppended({ assessmentId, scopeKind })`, in the same folder, finds the scope for an external writer and sends:
- `assessment`: `capture_scope.assessment_id`;
- `follow_up`: through `assessment_follow_up` (unique on `assessment_id`, `schema.ts:2700`) to `capture_scope.follow_up_id`.

No scope means no send.

| Sender | Where | When |
|---|---|---|
| `appendCaptureEvents` | `src/server/services/capture/append-capture-events.ts`, after the transaction at `:121` resolves | Inserted count > 0. Its callers pass no transaction (`capture-claude-hook-event.ts:43`, `capture-snapshot-window.ts:33`), so this is after commit. Called with `void`, so the hook reply doesn't wait on it |
| `confirmSegment` | `src/server/services/assessment-recordings/confirm-segment.ts`, after the status update (`:103-109`) | The segment became `uploaded` |
| `finalizeAssessmentRecording` | `finalize-assessment-recording.ts`, after the coverage upsert (`:266-275`) | The stamp was written |
| `ingestAssessmentCommits` | `workers/activities/assessment-activity/ingest-assessment-commits.ts:119`, once after the walk | Any commit was upserted. It covers both the push webhook and the reconcile |

### 9. The Inngest functions

| File | Does |
|---|---|
| `workers/activities/capture/project-capture-scope.ts` | **new**: `executeProjectCaptureScopeActivity({ scopeId })`, calling the service. A scope deleted mid-run returns zero counts |
| `workers/workflows/capture/project-scope.ts` | **new**: `capture-project-scope`, triggered by `capture/scope.appended`. One `step.run("project", ...)`, returning counts only, since a scope's rows exceed the step-output cap |
| `workers/activities/capture/list-stale-capture-scopes.ts` | **new**: `executeListStaleCaptureScopesActivity({ afterScopeId })`, calling `listStaleCaptureScopes` in `src/server/services/capture/`. One page of `CAPTURE_REPLAY_PAGE_SIZE` scope ids, keyset by id, where `projected_version` is null or below `CAPTURE_PROJECTOR_VERSION` |
| `workers/workflows/capture/replay-projection.ts` | **new**: `capture-replay-projection`, triggered by `capture/projection.replay-requested`, `singleton: { mode: "skip" }`. Loops pages, each a `step.run` then a `step.sendEvent` of `capture/scope.appended` per scope, the fan-out shape of `workers/workflows/company-context/schedule-sources.ts:15-41` |
| `workers/workflows/functions.ts` | Register both |

`capture-project-scope`'s options:

```ts
{
  id: "capture-project-scope",
  retries: CAPTURE_PROJECTION_RETRIES,
  debounce: {
    key: "event.data.scopeId",
    period: CAPTURE_PROJECTION_DEBOUNCE,
    timeout: CAPTURE_PROJECTION_MAX_WAIT,
  },
  concurrency: [
    { key: "event.data.scopeId", limit: 1 },
    { limit: CAPTURE_PROJECTION_GLOBAL_CONCURRENCY },
  ],
}
```

- **`timeout`** bounds the wait during a busy session: without it, a hook every few seconds would postpone projection until the candidate paused.
- **The global limit** keeps a replay from flooding the database.
- **No `onFailure`:** a failed run leaves the last good projection and its watermark, and the next event retries.

`step.invoke` from the session record builder is PR 4's.

### 10. Ops scripts

Both follow `scripts/ops/backfill-capture-scopes.ts`: `parseArgs`, `--dry-run`, and `db` from `@/server/db/client`. Each gets a `package.json` entry next to the other `ops:*` scripts.

| Script | Does |
|---|---|
| `scripts/ops/replay-capture-projection.ts` | Sends `capture/projection.replay-requested`. `--dry-run` prints how many scopes are stale and sends nothing |
| `scripts/ops/compare-capture-projection.ts` | Read-only. `--assessment <id>` prints L1 beside the old rows for one attempt: turns against `PromptSubmitted` events; code changes grouped by origin and status, with line sums, against `assessment_code_edit`; each live metric against its `assessment_activity_metrics` column. Each difference is labelled **expected** (the list in [Done when](#done-when)) or **unexpected** |

## Migration

Generated and additive:
- new types;
- seven new tables;
- new columns on `capture_stream` and `capture_scope`;
- `ADD VALUE`-free.

`claude_permission_mode` and `claude_stop_failure_kind` are new pgEnums, so their extra values are part of `CREATE TYPE`. It needs no hand fix and no rename prompt.

What you run:

1. `bun run db:generate`, from this branch rebased onto the latest `main`.
2. Merge.
3. `bun run db:migrate`.
4. With the stack running, `bun run ops:replay-capture-projection` to project the scopes PR 1 already filled. Use `--dry-run` first to see how many.

## Tests

New in `tests/unit/capture-projector/`:

| File | Covers |
|---|---|
| `project-turns.test.ts` | Close by `Stop`, `StopFailure` (each kind, and an unknown one → `other`), the next prompt (→ `interrupted`), `SessionEnd`; an interrupt via `is_interrupt`; a blocked prompt (a turn with no spans); an open turn; `expanded_command`; `plan_text`; `permission_mode`; a sub-agent's work on the parent's turn |
| `project-agent-sessions.test.ts` | A sub-agent linked by `agent_result.agentId`; the same sub-agent before its `PostToolUse` lands (no parent span, parent's open turn); `start_source`; `model` from `SessionStart` then `PostModelSwitch`; a sub-agent's `resolvedModel`; `ended_at` |
| `pair-permissions.test.ts` | Allow; deny; deny then retry (two requests, two pairs); an edit paired by path within 5 s; unpaired at turn end → `open`; past 600 s → `open` |
| `to-verification-category.test.ts` | Each row of the table; `FOO=1 bun run test:unit`; `cd x && npx vitest`; `cargo test`; `go vet ./...`; `python -m pytest`; `ls tests/`, `cat build.log` and `grep -r test` → null |
| `project-edit-changes.test.ts` | Applied; modified (with `proposed_patch`); failed; rejected at turn end; a sub-agent's proposal rejected at `SubagentStop`; a late `PreToolUse` fills only `proposed_at`; no edit body → empty patch, truncated; a sensitive path → no content |
| `project-snapshot-changes.test.ts` | 03's seven [attribution fixtures](03-canonical-model.md#done-when), plus: a `headMoved` window attributes nothing; a partly explained residue keeps only its unexplained hunks; one Bash in a turn → `agent_shell` with `span_id`; a background shell still listed at `Stop` writing before the next prompt → not `human`; a command naming the path among two candidates → `inferred`; a lost Post whose proposal explains the residue → the change becomes `applied` |
| `apply-edit-retention.test.ts` | The cases of today's retention test, asserted per change |
| `dedup-keyless-hooks.test.ts` | Two identical `PermissionRequest`s 200 ms apart → one; 2 s apart → two; different payloads → two |
| `project-commits.test.ts` | Baseline, merge and non-candidate commits dropped; the same sha in two scopes → two ids |
| `project-media-coverage.test.ts` | Segments merged within the tolerance; interior gaps before the stamp; stamped gaps and reasons after it |
| `project-scope.test.ts` | Shuffled input gives identical rows; a snapshot before its explaining hook equals one after; every id is stable across two runs |
| `diff-scope-projection.test.ts` | Identical sets → empty diff; one changed column → one update; a vanished row → one delete |

New elsewhere:

| File | Covers |
|---|---|
| `tests/unit/capture-features/compute-capture-features.test.ts` | Each metric on a fixture scope. A missing capability writes no row (V4: no `compaction_count`; V6: no `manual_lines_changed`). An empty denominator gives null |
| `tests/unit/capture-features/activity-metrics-parity.test.ts` | The `tests/unit/harness/claude-hook-fixtures.ts` sessions, run through both today's path (`mapClaudeHookEvent` → `computeActivityMetrics`) and L1 (`toHookCaptureEvent` → `projectScope` → `computeCaptureFeatures`). Every metric matches, except the expected differences, which are asserted as such |
| `tests/unit/capture/project-capture-scope.test.ts` | On the recording database: the first run inserts and sets the watermark; a second run with no new events writes no L1 row (statement count); a removed event deletes its rows; live annotations are replaced in place; a scope with no streams still gets its watermark |
| `tests/unit/capture/load-scope-projection-input.test.ts` | The bodies its events name ride on the input; a named body the scope lacks throws |
| `tests/unit/capture-projector/externalize-projection-bodies.test.ts` | A verbatim prompt and reply share the L0 body; the same text in two rows is one body; a missing text is a null ref |
| `tests/unit/capture/send-capture-scope-appended.test.ts` | `sendAttemptCaptureScopeAppended` for both scope kinds; no scope → no send; a failed lookup or send is swallowed |

Updated:

- `tests/unit/capture/append-capture-events.test.ts`: sends once when it inserts, and not on a redelivery.
- `finalize-assessment-recording.test.ts` and `purge-assessment-recording-footage.test.ts`: each sends once per scope, and not when there is nothing to change. `confirmSegment` and `ingestAssessmentCommits` have no suite; the sender test covers the send.

## Done when

- `bun run check` passes.
- After the replay, every stream and scope is caught up: `projected_event_count = event_count` and `projected_version = CAPTURE_PROJECTOR_VERSION`.
- On the dev stack (you run it), during a fresh own-harness attempt:
  - L1 rows appear within about 10 s of a hook, and within a minute during constant activity;
  - live metric annotations appear with them;
  - a `.env` write has no `code_change` content.
- `ops:compare-capture-projection` on two or three real attempts shows no **unexpected** difference. Expected on purpose:
  - in-turn hand edits move from `agent_shell` to `human`;
  - background-task writes after `Stop` move off `human`;
  - overlapping writers from two sessions become `unattributed`;
  - `interrupt_count` counts real interrupts;
  - `manual_lines_changed` counts snapshot hand edits;
  - `agent_turn_count` has no counterpart.
- Re-running `capture-project-scope` on a caught-up scope writes nothing.
- A commit pushed after the last hook, and a confirmed recording segment, each project without a new hook.
- The attempt's dashboard metrics, evals and detail page look as they did before the PR.

## Out of scope

- **PR 3:**
  - the transcript, with its columns and the `assistant_message` and `api_error` span kinds;
  - tokens, including the sub-agent totals already in `agent_result.usage`;
  - `human_action` and the extension;
  - per-command snapshots, `command_window` in practice, and the save rule for mixed windows.
- **PR 4:**
  - the session record and frozen metrics;
  - `capture_annotation_run`, `session_record_id`, `run_id` and `quote`;
  - `prompt_intent`;
  - the retention and recording metrics (`agent_lines_*`, `recording_coverage_ratio`, `unrecorded_*`);
  - `step.invoke` of the projector.
- **PR 5:** evidence-key parsing and `resolveEvidence`.
- **PR 6:** switching any reader, and deleting today's mapping, rollup, helpers and `code_edit_*` enums.
- The workbench.
