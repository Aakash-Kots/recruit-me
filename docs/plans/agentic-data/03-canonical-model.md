# 03 — Canonical model (L1)

Part of [README](README.md). Reads L0 ([02](02-raw-capture.md)) and the external inputs. Read by the session record builder ([04](04-session-record.md)), rule features ([05](05-annotations.md)), analytics and the query API ([07](07-query-api.md)).

L1 is the vocabulary, defined once: what a turn is, what a tool call is, which permission gated which edit, whether an edit landed, which command was a test run. A projector reads every L0 event in a scope, in time order, and writes typed rows. It's ordinary deterministic code with no model: same events in, same rows out.

Every consumer reads these rows. No consumer re-derives a turn, an edit outcome or a verify run from raw events.

## Common columns

Every L1 table has:

| Column | Notes |
|---|---|
| `id` | text pk, [deterministic](#deterministic-ids). The row's evidence key without its prefix |
| `scope_id` | fk → `capture_scope`, cascade. Indexed |
| `projector_version` | integer. The version that wrote the row ([Versioning](#versioning-and-replay)) |

Every timestamp is L0's corrected `occurred_at`, copied as-is: server clock everywhere. Columns analytics filters on are typed columns, never inside jsonb.

## Tables

### `agent_session`

One per agent session or sub-agent. Evidence key `S:<id>`.

| Column | Notes |
|---|---|
| `provider` | `agent_provider` |
| `provider_session_id` | The Claude `session_id`, or the sub-agent's `agent_id` |
| `parent_session_id` | fk → `agent_session`, nullable. Set for a sub-agent |
| `parent_span_id` | fk → `agent_span`, nullable. The `Task`/`Agent` tool call that launched the sub-agent |
| `subagent_type` | text, nullable. As Claude Code names it (`Explore`, `general-purpose`, a custom agent) |
| `start_source` | `claude_session_start_source` pgEnum, nullable: `startup`, `resume`, `clear`, `compact`, `fork` |
| `model` | text, nullable. The last model seen ([10](10-claude-code-transcript.md) fills it per message) |
| `started_at`, `ended_at` | `ended_at` from `SessionEnd`/`SubagentStop`, else the last event |
| `input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_creation_tokens` | integer, nullable. Null without `token_usage` ([01](01-scope-and-streams.md#capabilities)) |

### `agent_turn`

One per prompt. Evidence key `E:<id>`.

| Column | Notes |
|---|---|
| `session_id` | fk → `agent_session` (top-level only; sub-agents have no prompts) |
| `ordinal` | Position in the session. For display; never part of a key |
| `prompt_sha256` | fk `(scope_id, prompt_sha256)` → `capture_body`, cascade. The prompt, redacted and capped at ingest. Copied verbatim, so it hashes to the L0 prompt body and shares its row |
| `prompt_chars` | |
| `prompt_truncated` | boolean |
| `expanded_command` | text, nullable. The slash command or skill name when the prompt was one (`UserPromptExpansion`) |
| `permission_mode` | `claude_permission_mode` pgEnum, nullable. The mode when the prompt was sent |
| `outcome` | `agent_turn_outcome` pgEnum: `completed`, `interrupted`, `failed`, `blocked`, `open` |
| `failure_kind` | `claude_stop_failure_kind` pgEnum, nullable. Set iff `failed` |
| `started_at`, `ended_at` | `ended_at` null iff `open` |
| `final_reply_sha256` | Nullable, fk → `capture_body` the same way. `Stop.last_assistant_message`, capped at `CAPTURE_MESSAGE_TEXT_MAX_CHARS` at ingest |
| `plan_sha256` | Nullable, fk → `capture_body` the same way. The plan if the turn exited plan mode (`ExitPlanMode` input), capped the same way |
| `final_reply_truncated`, `plan_truncated` | boolean |
| `model` | text, nullable. [10](10-claude-code-transcript.md#projection) |
| `input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_creation_tokens` | integer, nullable. [10](10-claude-code-transcript.md#projection) |
| `thinking_block_count`, `thinking_chars` | integer, nullable. [10](10-claude-code-transcript.md#projection). Never the text |

### `agent_span`

Everything that happens inside a turn, in one table with a `kind`. Evidence key `E:<id>`.

**One table, not one per kind** (README open question 2). The main reads are timelines ("everything in this turn", "everything in this window"), which one table serves with one indexed query and per-kind tables would turn into a union. The kinds share most columns. Kind-specific detail that nothing filters on goes in a typed `detail` jsonb, validated by a per-kind Zod schema; anything a query filters on gets a column.

| Column | Notes |
|---|---|
| `turn_id` | fk → `agent_turn`, nullable. Null only for spans between turns (a `SessionStart` compaction, a config change) |
| `session_id` | fk → `agent_session`. The sub-agent's session for a sub-agent's spans |
| `parent_span_id` | fk → `agent_span`, nullable. The sub-agent launch for a sub-agent's spans |
| `kind` | `agent_span_kind` pgEnum: `tool_call`, `permission`, `subagent`, `compaction`, `task`, `assistant_message`, `api_error`, `config_change`, `model_switch`, `instructions_loaded`, `notification` |
| `tool_name` | text, nullable |
| `tool_use_id` | text, nullable. Joins hooks to the transcript |
| `target_paths` | text array. Files the call reads or writes, scope-relative |
| `outcome` | `agent_span_outcome` pgEnum, nullable: `succeeded`, `failed`, `interrupted`, `allowed`, `denied`, `open` |
| `verification_category` | `verification_category` pgEnum, nullable: `test`, `build`, `lint`, `typecheck`. Set on a `Bash` tool call whose command runs a check ([Verification](#verification)); its pass or fail is `outcome` |
| `started_at`, `ended_at` | |
| `text` | text, nullable. For `assistant_message`: the reply, copied in ([10](10-claude-code-transcript.md)) |
| `detail` | jsonb, typed per kind: a tool call's redacted input summary (plus, on a check, its output tail), a compaction's trigger and pre-compact tokens, a task's subject, an API error's status and retry |

### `code_change`

One per file per edit. Today's `assessment_code_edit` ledger, without `worktree_id`. Evidence key `D:<id>`.

| Column | Notes |
|---|---|
| `origin` | `code_change_origin` pgEnum: `agent_tool`, `agent_shell`, `human` (today's values), plus `unattributed` and `untracked` ([Snapshot attribution](#snapshot-attribution)) |
| `attribution_basis` | `code_change_attribution_basis` pgEnum: `edit_hook`, `command_window`, `turn_window`, `no_agent_writer`, `inferred`, `idle_window`. How the origin was decided, so an assumption is never silent |
| `candidate_span_ids` | text[], nullable. For `unattributed`: the agent spans that could have written it. For a turn-window `agent_shell`: the turn's Bash spans |
| `status` | `code_change_status` pgEnum: `proposed`, `applied`, `modified`, `rejected`, `failed` (today's values) |
| `path` | Scope-relative |
| `turn_id`, `span_id` | Nullable. The turn and tool call it belongs to |
| `session_id` | fk → `agent_session`, nullable. Null for `human` |
| `patch_sha256` | fk `(scope_id, patch_sha256)` → `capture_body`, cascade. What landed: a derived body (redacted, capped, re-serialised), so it gets its own row |
| `proposed_patch_sha256` | Nullable, fk → `capture_body` the same way. What the agent proposed, when the candidate changed it |
| `before_sha256`, `after_sha256` | Nullable, fk → `capture_body` the same way. The whole file before and after the change: an edit hook's original file and the content it rebuilds, or a snapshot gap's two ends. Null when either side is unknown, binary or withheld as sensitive |
| `patch_truncated` | boolean |
| `lines_added`, `lines_removed` | |
| `kept_lines`, `rewritten_lines`, `reverted_lines` | integer, nullable. Agent rows only ([Edit retention](#edit-retention)) |
| `proposed_at`, `resolved_at` | |

### `human_action`

One per candidate-side action. Evidence key `E:<id>`.

| Column | Notes |
|---|---|
| `kind` | `human_action_kind` pgEnum: `file_saved`, `terminal_command`, `diff_viewed`, `idle` |
| `path` | Nullable |
| `command` | Nullable. Redacted terminal command |
| `exit_code` | Nullable |
| `verification_category` | `verification_category` pgEnum, nullable. Set on a terminal command that runs a check ([Verification](#verification)); its pass or fail is `exit_code` |
| `started_at`, `ended_at` | Equal for point actions; an interval for `idle` and `diff_viewed` |
| `duration_ms` | |

### `commit`

One per counted candidate commit, from the GitHub [external input](02-raw-capture.md#external-inputs). Evidence key `C:<sha>`, as today. Columns: `sha`, `message`, `authored_at`, `pushed_at`, `lines_added`, `lines_removed`, `files_changed`, `after_deadline`.

### `media_coverage`

One per covered span or gap of a recording, from the recording external input. Evidence key `R:<id>`. Columns: `recording_kind` (screen, camera), `covered` (boolean), `gap_reason` (today's gap reason enum, nullable), `started_at`, `ended_at`.

## Normalisation rules

Each rule is a pure function in `src/lib/helpers/capture-projector/`, used only by the projector.

### Turns

- A turn opens at `UserPromptSubmit` and closes at the first of: `Stop` (`completed`), `StopFailure` (`failed`), the session's next `UserPromptSubmit`, or `SessionEnd`. A turn still open at the end of the events is `open`.
- **Interrupted:** a `PostToolUseFailure` with `is_interrupt` inside the turn, or a turn closed by the next prompt with no `Stop`, is `interrupted`.
- **Blocked:** the prompt hook's payload has `blocked: true` ([02](02-raw-capture.md#routes)). The turn exists, with no spans.
- `permission_mode` is the mode carried by the prompt hook. The plan is the `ExitPlanMode` tool input inside the turn, if any.

### Sub-agents

- A `SubagentStart` opens a sub-agent `agent_session` whose `parent_span_id` is the open `Task`/`Agent` tool call in the parent session with the matching tool-use id, and whose parent turn is that span's turn.
- Every hook carrying the sub-agent's `agent_id` becomes a span on the sub-agent's session with `turn_id` set to the **parent's** turn. Sub-agent work belongs to the turn that launched it.

### Permission pairing

A `PermissionRequest` becomes a `permission` span. It's paired with the gated action by:

- the next `PostToolUse`/`PostToolUseFailure` with the same `tool_name` (and, for edits, the same path within ±5 s), or a `PermissionDenied` for it;
- within the earlier of the turn's end and 600 s.

Each outcome pairs with at most one request, the earliest unpaired one. So a request that's denied and then retried pairs the denial with the first request and the retry's outcome with the second, instead of both outcomes landing on the first (a known gap in the PR 3a port).

The pair sets the permission span's `outcome` (`allowed` or `denied`) and links the tool call through `parent_span_id`. An unpaired request at turn end is `open`. These are the rules of the decision-point builder that eval-chain PR 1 deleted (`build-decision-points.ts`, 709aa3cf), restored here as the one definition.

### Edit outcome

Today's merge rules (`merge-code-edit.ts`) move here unchanged:

- `PreToolUse` on an edit tool opens a `proposed` change; `PostToolUse` lands it as `applied`, or `modified` when the input the tool ran differs from the proposal; `PostToolUseFailure` makes it `failed`.
- Observed outcomes outrank an inferred one and never replace one another. `PreToolUse` is async, so it may come after its own `PostToolUse`; a late proposal only fills `proposed_at` and the proposed patch.
- **Rejected is inferred at turn end:** a change still `proposed` when its turn closes is `rejected`.

### Snapshot attribution

Replaces today's classification (`classify-snapshot-window.ts`), which labels everything left in a window `agent_shell` if a turn spanned it, else `human`. That rule credits a candidate's hand edit during a turn to the agent, even in a turn with no Bash at all, and credits a background task's writes after `Stop` to the candidate.

1. **Rebuild each checkout's chain.** A `working_tree_snapshot` stream is one checkout ([01](01-scope-and-streams.md#sources)). Order its windows by their paired hook event's `occurred_at` ([02](02-raw-capture.md#clock-correction)) and check each link: a window's `prevTree` must be the previous window's `tree`. A missing link marks that range as a gap; nothing in it is attributed.
2. **Replay each file through its agent edits.** A window carries file versions, not a patch ([02](02-raw-capture.md#snapshot-upload)): each changed path's git blob sha before and after. Walk the agent edits that landed on the path inside the window, in order. Each names the whole file it saw and left (`before_sha256`, `after_sha256`), so it splits the window into **gaps**: window start to the first edit's before, one edit's after to the next one's before, the last edit's after to the window's end. A gap whose two ends differ is diffed (`to-content-diff.ts`); that diff is residue. An edit whose content is unknown (no original file, sensitive path) can't split the window, so it joins the gap around it as an unsettled edit, and the gap falls back to subtracting its hunks (`subtract-explained-hunks.ts`). A version the upload skipped (over the size cap) leaves the gap's text unknown, so its residue is opaque: no patch, `patch_truncated`.
3. **Build writer intervals** for the checkout from `agent_hooks`, across every session whose `cwd` is in it:
   - a foreground Bash call: its `PostToolUse` `occurred_at` minus `duration_ms`, to that `PostToolUse`;
   - a background shell (`run_in_background`, `backgroundTaskId`): from launch until a hook shows it finished, else session end;
   - a background sub-agent: `SubagentStart` to `SubagentStop`, and anything still listed in `Stop`'s `background_tasks`;
   - an MCP tool call: its Pre to its Post.
4. **Label each gap's residue by the agent writers overlapping the gap:**
   - **none, and no turn of the checkout's sessions ran in the gap → `human`**, basis `idle_window`. `human` needs that positive evidence;
   - **none, but a turn was running → `untracked`**, basis `no_agent_writer`. Something no hook reported wrote it: the candidate, or a lost hook. It is never credited to either;
   - **one → `agent_shell`** on that span, basis `command_window` when the window is that command's own Pre/Post bracket, else `turn_window`;
   - **two or more → `unattributed`**, basis `turn_window`, with `candidate_span_ids`. If exactly one candidate's command names the path (`sed -i … f`, `biome format f`), it is `agent_shell` with basis `inferred`.
5. **A lost edit hook is not a human.** Residue in a gap holding an edit tool's `PreToolUse` with no landed `PostToolUse` is matched against that proposal. If the proposal explains it, the proposal landed; if not, it is `unattributed`, not `human`.
6. **Turn-level windows use the same rule.** Before V9/V10 there is no per-command snapshot ([pr-plan, PR 3](pr-plan.md#pr-3--transcript--editor-extension)): one Bash call in the turn gets the residue; none, and no background task, makes it `untracked`; several make it turn-level `agent_shell` with basis `turn_window` and every Bash span as a candidate.

With per-command windows, only a hand edit made *while* a command runs stays mixed, and it is `unattributed`. From V9/V10 an `editor_file_saved` on the same path inside the gap makes it `human`.

**Known limit.** Only paths the window's manifest lists are replayed. A file agent edits changed and something else changed back inside one window is net-unchanged, so it isn't listed and its interleaved writes aren't seen.

Because the projector sees every event before it attributes, a snapshot that arrived before the hook that explains it gives the same answer as one that arrived after. Today's `last_snapshot_at` guard isn't needed.

### Edit retention

Walk landed changes in time order. Every line an `agent_tool` change adds goes into a per-path pool. A later change of any origin that removes a pooled line counts it as `rewritten` (its hunk adds lines) or `reverted` (it only removes). What's left at the end is `kept`. Counts are stored on the agent change that added the line. Truncated patches and sensitive paths count as unknown and leave the three columns null. This is `summarize-agent-edit-retention.ts` moved, writing per change instead of per scope.

### Verification

A check (a test, build, lint or typecheck run) is a **label on the row that ran it**, not a row of its own. Every check is already a Bash span or a terminal command; a separate table would copy the command a second time to attach one fact. `toVerificationCategory(command)` is the one definition, and the projector sets `verification_category` with it:

- **Agent:** on a `Bash` tool call span. `VERIFY_COMMAND_PATTERN` (moved from `summarize-ai-collaboration-turns.ts` to `src/lib/constants/capture.ts`) is matched against the **program and its script name** of each `&&`/`;`/`|` segment (`bun run test`, `npx vitest`, `cargo test`), after stripping env assignments, not anywhere in the string. Today's whole-string match counts `ls tests/` and `cat build.log` as verify runs. The span's `outcome` is its result: `failed` on `PostToolUseFailure` or a non-zero exit code in the response, else `succeeded`. Its `detail` keeps the last `CAPTURE_OUTPUT_TAIL_CHARS` (1,000) characters of output.
- **Candidate:** on an `editor_terminal_command` `human_action` matching the same pattern ([pr-plan, PR 3](pr-plan.md#pr-3--transcript--editor-extension)). `exit_code` is its result, null when the extension saw no exit code.
- **CI:** not projected. Check runs stay in the GitHub mirror (`assessment_check_run`), which the engineering-process eval already reads.

The category comes from which alternative of the pattern matched.

### Keyless hook dedup

Hooks with no prompt or tool-use id have a random `seq` ([02](02-raw-capture.md#idempotency)). Two events of one such kind on one stream with identical payload hashes within `CAPTURE_KEYLESS_DEDUP_WINDOW_MS` (1 s) project as one. Nothing else is deduped here: every other source is idempotent at ingest.

### Human activity

The editor extension emits idle spans and diff views, so the five browser-derived metrics in [05](05-annotations.md#todays-metrics) are kept:

- `editor_idle_started`/`editor_idle_ended` pairs become `idle` actions. `active_ms` is the scope's span minus idle.
- `editor_diff_file_viewed` becomes a `diff_viewed` action; `editor_diff_panel_dwell` gives its duration.
- `review_after_turn_rate` is the share of completed turns followed by a `diff_viewed` action before the next prompt.

A scope with no `editor_extension` stream has no `idle` or `diff_review` capability, so those metrics have no row ([05](05-annotations.md#seen-nothing-vs-couldnt-see)).

## Deterministic ids

No L1 id is random. Each is UUIDv5 over the L0 identity of what opens the row, in its own namespace per table:

| Table | Derived from |
|---|---|
| `agent_session` | `stream_id` + `provider_session_id` (or the sub-agent's `agent_id`) |
| `agent_turn` | The prompt event's id |
| `agent_span` | The opening event's id: `PreToolUse` (or `PostToolUse` when the pre-hook is missing, keyed by `tool_use_id` so either opens the same id), `PermissionRequest`, `SubagentStart`, `PreCompact`, a transcript line |
| `code_change` | Session + tool-use id + path, as `client_edit_id` is today; for snapshot changes, the window's event id + path + gap index |
| `human_action` | The opening event's id |
| `commit` | The sha |
| `media_coverage` | The segment id + covered/gap + start |

**Ordinal keys are dropped.** Today's transcript key `M:<sessionId>#<ordinal>` names a position. A late event that lands earlier in the session shifts every ordinal after it, so a stored citation would silently point at a different row after the next projection. Spans take `E:<id>` instead. `ordinal` stays as a display column. The [README](README.md#evidence-keys) is updated to match.

**Key prefixes.** `E:` (turns, spans, human actions; `resolveEvidence` looks up the id across the three tables, so a check is cited by its span's or action's `E:` key), `S:`, `D:`, `R:` are new or redefined; `C:` is unchanged; `P:`, `T:` and `O:` aren't capture keys and are untouched.

## Projector

### Projector layout

```text
src/lib/helpers/capture-projector/
  project-scope.ts            pure: (events, external inputs) → L1 rows
  project-turns.ts            turns, sub-agent attribution
  pair-permissions.ts
  project-code-changes.ts     edit outcome, snapshot attribution, retention
  to-verification-category.ts the check pattern, per command segment
  project-human-actions.ts
  project-transcript.ts       [10]
src/server/services/capture/
  load-scope-events.ts        L0 + external inputs, one snapshot
  write-scope-projection.ts   upsert, delete, watermark
workers/workflows/capture/
  project-capture-scope.ts    the Inngest function
```

`projectScope` is pure and has no I/O, so every rule above is unit-tested from fixture events with no database. The pure helpers moved from `src/lib/helpers/harness/` (`map-claude-edit-hook.ts`, `merge-code-edit.ts`, `subtract-explained-hunks.ts`) live here. The patch-based snapshot helpers (`classify-snapshot-window.ts`, `split-snapshot-patch.ts`, `to-snapshot-code-edits.ts`) are deleted: replay needs the file versions, not a patch.

### Triggering

`project-capture-scope` runs on `capture/scope.appended`, debounced per `scope_id` (`CAPTURE_PROJECTION_DEBOUNCE`, 10 s), with concurrency 1 per scope. It's also `step.invoke`d by the session record builder before freezing ([04](04-session-record.md#the-function)) and by the replay job.

### Writing

One run:

1. **Load** every event of the scope's streams, the bodies they name, the file versions their snapshot windows name, and the external inputs, in **one repeatable-read transaction**, so an in-flight ingest is seen entirely or not at all. A named body that's missing throws.
2. **Project** with `projectScope`. The rules work on text in memory. Its last step, `externalizeProjectionBodies`, hashes each turn's and code change's texts into their `*_sha256` refs and returns the bodies beside the rows, so the diff compares hashes, not patches.
3. **Write** in one transaction: insert the bodies the upserted rows name that no stored row already names (`ON CONFLICT DO NOTHING`), so a version bump that rewrites every row resends no text; upsert every row by id; delete the scope's rows in each table whose id the run didn't produce; set each stream's `projected_event_count` to the highest `ingest_ordinal` step 1 read, `projected_version` and `projected_at`; run the live rule features ([05](05-annotations.md#how-they-run)).

A full recompute is a few thousand events per scope. If a scope ever gets large enough for that to matter, the fix is to cap scope size, not to go incremental: incremental projection reintroduces arrival-order dependence.

### Watermark for external inputs

External inputs have no `event_count`. The projector stores what it read on `capture_scope`: `projected_recording_segment_count`, `projected_commit_count`. The session record compares them with the live counts to report coverage the same way it does for streams.

### Versioning and replay

`CAPTURE_PROJECTOR_VERSION` in `src/lib/constants/capture.ts`. Any change to a rule, a table's columns or an id derivation bumps it. A bump ships with a replay: an Inngest function that fans out `project-capture-scope` over every scope, throttled. Ids are deterministic, so the replay updates rows in place and stored citations keep resolving, as long as the change didn't alter an id derivation. **Changing an id derivation is a breaking change** that orphans citations; it needs its own plan.

A stream is caught up when `projected_event_count = event_count` and `projected_version = CAPTURE_PROJECTOR_VERSION`. Ordinals are gapless ([02](02-raw-capture.md#ingest)), so the highest one read is the count read, and it names exactly which events the run saw.

## Not in this cut

- **Voice-call rows.** Simulation turns and events are an external input ([02](02-raw-capture.md#external-inputs)), but no L1 table is defined for them until a simulation consumer needs one. The first one defines `call_turn` beside `agent_turn`.
- **Cursor and Copilot-specific spans.** Their hooks project through the same rules; anything they emit that Claude Code doesn't is ignored until own-harness 09 needs it.

## Where today's tables go

| Today | L1 |
|---|---|
| `assessment_agent_session` | `agent_session` |
| `assessment_session_event` (agent kinds) | `agent_turn`, `agent_span` |
| `assessment_session_event` (editor kinds) | `human_action` |
| `assessment_agent_message` | `agent_turn.final_reply_sha256`, `agent_span` (`assistant_message`, `tool_call`) |
| `assessment_code_edit` | `code_change` |
| `assessment_recording_coverage` | `media_coverage` |
| Turn, verify and retention logic in `summarize-ai-collaboration-turns.ts`, `summarize-agent-edit-retention.ts`, `load-ai-collaboration-inputs.ts` | The rules above. The eval loaders read L1 |

## Files

| File | Change |
|---|---|
| `src/server/db/schema.ts` | The seven tables; `agent_turn_outcome`, `agent_span_kind`, `agent_span_outcome`, `verification_category` (a column on `agent_span` and `human_action`), `human_action_kind`, `claude_permission_mode`, `claude_session_start_source`, `claude_stop_failure_kind` pgEnums; `code_change_origin`/`code_change_status` replace the `code_edit_*` enums (origin gains `unattributed` and `untracked`); `code_change_attribution_basis` (with `idle_window`); `code_change.before_sha256`/`after_sha256`; external-input counts on `capture_scope` |
| `src/lib/enums/capture.ts` | The matching TS enums (reusing the existing Claude enums where they exist) |
| `src/lib/types/capture.ts` | L1 row types. These are the session record's types too ([04](04-session-record.md#contents)) |
| `src/lib/constants/capture.ts` | Projector version, debounce, keyless dedup window, `VERIFY_COMMAND_PATTERN`, text caps |
| `src/lib/helpers/capture-projector/*` | **new**, see [layout](#projector-layout) |
| `src/server/services/capture/load-scope-events.ts`, `write-scope-projection.ts` | **new** |
| `workers/workflows/capture/project-capture-scope.ts`, `replay-capture-projection.ts` | **new** |
| `src/lib/helpers/assessment-evals/to-eval-evidence-key.ts` | `S:`, `D:`, `R:`; `E:` resolves across turns, spans and human actions; `M:` removed |

## Done when

- `projectScope` over the same events in any input order produces identical rows.
- A snapshot arriving before the hook that explains its hunks yields the same `code_change` rows as one arriving after.
- Replaying a scope at the same version is a no-op; at a new version, every id that existed before still exists.
- Fixture tests cover: a sub-agent turn, a permission allow and deny, an interrupted turn, a blocked prompt, a modified edit, a rejected edit, a hand edit between turns, an agent shell edit, a verify pass and fail, idle and diff spans.
- Snapshot attribution fixtures cover:
  - a hand edit during a turn with no Bash → `untracked`, not `human`;
  - a write while no turn ran → `human`, basis `idle_window`;
  - an agent edit and a hand edit to one file in one window → the agent edit's lines are not residue, the hand edit's are;
  - a file version the upload skipped → opaque residue, `patch_truncated`;
  - one Bash call's Pre/Post window → `agent_shell` on that span, `command_window`;
  - two sub-agents' overlapping Bash calls → `unattributed` with both spans;
  - a background sub-agent still running at `Stop` writing before the next prompt → not `human`;
  - two sessions' windows interleaved in one checkout's stream form one chain;
  - a missing link → a gap, nothing attributed;
  - an edit `PreToolUse` with a lost `PostToolUse` → `unattributed`.
- The watermark reports caught up exactly when every committed event has been projected at the current version.

## Open questions

1. **`agent_span.detail` vs. columns.** The first cut types only `tool_name`, `target_paths` and `outcome`. If incident finders ([eval-chain 05](../eval-chain/05-incidents.md)) filter on a tool's command or a compaction's trigger, those move from `detail` to columns in the same projector version.
