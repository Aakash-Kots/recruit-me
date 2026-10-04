# 02 — Raw capture (L0)

Part of [README](README.md). Writes into the streams of [01](01-scope-and-streams.md). Read only by the projector ([03](03-canonical-model.md)).

L0 is what the outside world sent us: one append-only row per event, in the source's own shape, with consent and redaction already applied and the time corrected once to the server clock. Ingest routes write L0 and nothing else. Every mapping into our vocabulary (turns, edits, permission pairings, snapshot classification) moves out of the routes and into the projector.

## Why move the mapping out of ingest

Today each route maps as it ingests: the hook route turns a hook into an `assessment_session_event` of our kind, upserts `assessment_agent_session`, writes `assessment_agent_message` rows and merges `assessment_code_edit` rows; the snapshot route classifies the window against the edits it can see *at that moment* and advances `assessment_worktree.last_snapshot_at`. Three problems follow:

- **Arrival order changes the answer.** A snapshot that arrives before the `PostToolUse` that explains its hunks counts those hunks as the agent's shell or the human's. The same events in a different order produce different rows.
- **A mapping bug is permanent.** The raw hook is gone once mapped, so a fix only helps future sessions.
- **The vocabulary is defined per route.** Each route decides what a turn or an edit is, and the loaders decide again.

With L0 source-faithful and the projector doing a full recompute per scope, order stops mattering and a fix replays.

## `capture_event`

| Column | Type | Notes |
|---|---|---|
| `id` | text pk | Deterministic: UUIDv5 of `(stream_id, seq)`. The "L0 identity" that L1 ids derive from ([03](03-canonical-model.md#deterministic-ids)) |
| `stream_id` | fk → `capture_stream`, cascade | |
| `seq` | text | Unique per stream. See [Idempotency](#idempotency) |
| `ingest_ordinal` | integer | 1, 2, 3… in arrival order within the stream, unique per stream. Taken under the stream row's lock, so it has no gaps and a redelivery takes none. The [watermark](README.md#projection-watermark) is the highest ordinal a run read |
| `kind` | `capture_event_kind` pgEnum + TS enum `CaptureEventKind` | Source-faithful. See [Kinds](#kinds) |
| `payload_version` | integer | Schema version of `payload` for this kind. Bumped when we change what we keep, not when the source changes |
| `payload` | jsonb | Small. Typed per kind by a Zod schema in `src/lib/schemas.ts`. Redacted before insert |
| `body_refs` | jsonb, default `{}` | `CaptureBodyField` → sha256 of each large text the event carries, stored in [`capture_body`](#capture_body). No foreign key: the bodies are written in the event's own transaction |
| `emitter_occurred_at` | timestamp, nullable | As sent. Audit only; projectors never read it |
| `sent_at` | timestamp, nullable | The batch's `sentAt`, as sent. Null for unbatched sources |
| `received_at` | timestamp | Server clock |
| `occurred_at` | timestamp | Corrected once at ingest ([Clock correction](#clock-correction)). The only time projectors read |

Unique on `(stream_id, seq)` and `(stream_id, ingest_ordinal)`. Index on `(stream_id, occurred_at)`.

There is no `scope_id` on the event: the stream carries it, and the projector reads a scope's events through its streams.

### Kinds

Kinds name what the source called the event, prefixed by source so two sources can't collide:

| Source | Kinds |
|---|---|
| `agent_hooks` | One per `ClaudeHookEventName`: `hook_session_start`, `hook_user_prompt_submit`, `hook_user_prompt_expansion`, `hook_pre_tool_use`, `hook_post_tool_use`, `hook_post_tool_use_failure`, `hook_post_tool_batch`, `hook_permission_request`, `hook_permission_denied`, `hook_stop`, `hook_stop_failure`, `hook_subagent_start`, `hook_subagent_stop`, `hook_pre_compact`, `hook_post_compact`, `hook_notification`, `hook_instructions_loaded`, `hook_config_change`, `hook_post_model_switch`, `hook_cwd_changed`, `hook_task_created`, `hook_task_completed`, `hook_session_end` |
| `agent_transcript` | One per transcript line type the parser keeps ([10](10-claude-code-transcript.md#what-is-kept)) |
| `editor_extension` | `editor_file_saved`, `editor_terminal_command`, `editor_idle_started`, `editor_idle_ended`, `editor_diff_file_viewed`, `editor_diff_panel_dwell` |
| `working_tree_snapshot` | `snapshot_window` |

The extension's `workbench_heartbeat` is dropped at ingest: it only kept the workbench's presence indicator alive. Every other workbench-only kind in today's `assessment_session_event_kind` (sandbox, worktree, preview, panel, tab) has no source after the cut over and isn't carried.

A hook the server doesn't recognise is rejected by the schema, as today. A new Claude Code hook is a new kind appended to the enum.

### What a payload keeps

The payload is the source's body **after** the consent gate and redaction, trimmed to what a projector can use. It is not our vocabulary: a `hook_post_tool_use` payload has `tool_name`, `tool_use_id`, `tool_input`, `tool_response`, not a "span".

- **Redaction runs at ingest, unchanged.** `to-stored-prompt-text.ts`, `redact-tool-use-detail.ts` and `is-sensitive-file-path.ts` apply before the insert. What they remove is never written.
- **Consent-gated fields are dropped at ingest.** `should-ingest-claude-hook-event.ts` keeps deciding which hooks a disclosure version admits; a hook it rejects is not written.
- **A snapshot keeps its file list, not a patch.** `files` is the window's manifest: each changed file's path, its name before a rename, and git's blob sha before and after (null for a created or deleted file); `filesTruncated` says the script cut it. The contents are [file versions](#capture_file_version) keyed by those shas.
- **A snapshot keeps the hook that fired it.** `hook_event_name`, `session_id`, `prompt_id`, `agent_id`, `tool_use_id`, `tool_name` and `cwd`, plus the detected provider, since the stream itself is the checkout's. The tool ids pair the window with its hook event ([Clock correction](#clock-correction)).
- **Facts about other writers survive the output cap.** `Stop` keeps its `background_tasks` list (`id`, `type`, `status`, `agent_type`). A `Bash` result keeps `interrupted` and `backgroundTaskId` as fields, and its input keeps `run_in_background`. The projector builds writer intervals from them ([03](03-canonical-model.md#snapshot-attribution)).
- **Large texts are bodies, by field, never by size.** These always leave the payload for [`capture_body`](#capture_body) and are named in `body_refs` (TS enum `CaptureBodyField`, no pgEnum): the prompt, an assistant message (`Stop`, `StopFailure`, `SubagentStop`), a compact summary, a tool's output or error text, an `ExitPlanMode` plan, an edit tool's input and response (two JSON bodies, so a `PreToolUse` and its `PostToolUse` share the input), and an edit's prior file text (`edit_original_file`, Edit's `originalFile` or NotebookEdit's `original_file`). That last one is redacted as a [file version](#capture_file_version) is and never capped, so the file the edit started from and the snapshot's version of it are one body. Short strings stay inline: a Bash `command`, paths, labels, counts and truncation flags. Texts are capped and redacted before they become bodies, as `classifyClaudeTool` and `redact-tool-use-detail.ts` do today; a plan is capped at `CAPTURE_MESSAGE_TEXT_MAX_CHARS` like a reply, not at the 2,000-character input cap. A full tool output is never stored.

### Idempotency

Every source retries, so every source needs a stable `seq`. A redelivered event conflicts on `(stream_id, seq)` and is dropped without bumping `event_count`.

| Source | `seq` |
|---|---|
| `agent_hooks` | `toHarnessClientEventId` as today: UUIDv5 of `session_id|hook|discriminator`, where the discriminator is the prompt or tool-use id |
| `agent_transcript` | The line's `uuid` |
| `editor_extension` | The client event id the extension already sends |
| `working_tree_snapshot` | `<boundary>:<session_id>:<hookKey>:<prevTree>..<tree>`, where `hookKey` is the firing hook's `tool_use_id`, else its `prompt_id`, else empty. The script uploads the same window again on retry, with the same values. `session_id` keeps sessions apart in a checkout's shared stream ([01](01-scope-and-streams.md#sources)); `hookKey` keeps apart the many windows of one prompt once snapshots run around each Bash call ([pr-plan, PR 3](pr-plan.md#pr-3--transcript--editor-extension)); the trees keep apart a `Stop` re-fired for one prompt |

**Keyless hooks aren't idempotent.** A hook with no prompt or tool-use id (`Notification`, `ConfigChange`, `CwdChanged`, `PreCompact`, `InstructionsLoaded`, `SessionStart`) gets a random `seq`, as today, so a redelivery is stored twice. Redelivery is rare: it needs one request to reach us twice. The projector dedups these kinds by `(kind, occurred_at within 1 s, payload hash)` when it builds spans. That is a heuristic, applied only to kinds with no key, and it is listed in [03](03-canonical-model.md#keyless-hook-dedup) so it is defined once.

## Ingest

Every route follows the same steps, through one service, `appendCaptureEvents` in `src/server/services/capture/append-capture-events.ts`:

1. **Resolve the scope** from the push token ([01](01-scope-and-streams.md#resolving-the-scope-at-ingest)).
2. **Consent gate** ([below](#consent-gate)).
3. **Parse and redact** per kind, dropping what the disclosure doesn't admit.
4. **Correct the clock** ([below](#clock-correction)).
5. **Hash the bodies.** Replace NUL with U+FFFD (Postgres `text` rejects it), make the text well-formed, and take the sha256 of its UTF-8 bytes. A batch's identical bodies collapse to one.
6. **One transaction:** ensure the stream and lock its row (`FOR UPDATE`); read which of the batch's seqs it already holds; insert the bodies and any [file versions](#capture_file_version) (`ON CONFLICT DO NOTHING`); insert the new events with ordinals `event_count + 1…` in batch order; bump `event_count`, `first_event_at` and `last_event_at` by what was inserted. The lock serialises appends to one stream, so ordinals never collide or skip.
7. **After commit:** send `capture/scope.appended` with the `scope_id`. The projector is debounced on it ([03](03-canonical-model.md#triggering)).

A request whose transaction fails leaves nothing behind, and no stored event ever names a missing body.

### Routes

| Route | Source | Today | After |
|---|---|---|---|
| `POST /api/harness/hooks/claude-code` | `agent_hooks` | `ingest-claude-hook-event.ts` maps the hook into session events, agent session rows, transcript rows and code edits | One `capture_event` per hook. The reply (block or allow) is unchanged |
| `POST /api/harness/hooks/claude-code/snapshot/missing` | `working_tree_snapshot` | Doesn't exist | **New**. Takes the window's manifest and answers, one per line, the shas the scope holds no version of. Writes nothing ([below](#snapshot-upload)) |
| `POST /api/harness/hooks/claude-code/snapshot` | `working_tree_snapshot` | `record-snapshot-window.ts` classified the window against stored edits and advanced `last_snapshot_at` (deleted) | One `snapshot_window` event with the manifest and git context in its payload, plus the uploaded file versions. Classification is the projector's |
| `POST /api/harness/telemetry` | `editor_extension` | `ingest-telemetry-batch.ts` writes session events and the CLI's transcript entries and sessions | Events go to the `editor_extension` stream. `transcript` and `sessions` are rejected once the CLI is retired ([01](01-scope-and-streams.md#open-questions)) |
| `POST /api/harness/hooks/claude-code/transcript` | `agent_transcript` | Doesn't exist | **New**, [10](10-claude-code-transcript.md) |

**Hook replies stay at ingest.** Some hooks get an answer that changes what Claude Code does: eval-chain PR 2's prompt block for an unrecorded timed attempt (`should-gate-unrecorded-prompt.ts`) is the one today. That decision is policy, and it has to happen before the reply, so it stays in the route. Its outcome is written into the event's payload (`blocked: true`) so the projector sees what the candidate saw.

**The hook route gets faster.** Today it does several reads and writes per hook. After, it does one transaction with one insert and one counter update, plus whatever its reply needs.

### Consent gate

Every route checks the scope's `disclosure_version` before it writes:

- the version must be an own-harness version (`isOwnHarnessDisclosureVersion`);
- the source must be disclosed at that version (the transcript needs the version that adds it, [10](10-claude-code-transcript.md#disclosure));
- per-kind admission (`should-ingest-claude-hook-event.ts`) applies on top.

A rejected request answers 200 with nothing stored, never an error. A hook that errors shows the candidate a warning in Claude Code for something that is our policy, not their fault.

Today `/api/harness/telemetry` doesn't gate on disclosure at all. It does after this change.

### Clock correction

As the [README](README.md#clock) sets out, once, at ingest:

| Source | `occurred_at` |
|---|---|
| `agent_hooks` | `received_at`. Hooks are sent as they fire |
| `editor_extension` | Emitter time shifted by `received_at − sent_at`, clamped to `[scope.started_at, received_at]`. `correct-event-occurred-at.ts`, moved from `src/lib/helpers/workbench/` to `src/lib/helpers/capture/` |
| `working_tree_snapshot` | `received_at` of the upload. The script uploads in the background, so on retry this can trail the observation by 20 s or more. The projector orders a window by its paired hook event's `occurred_at` (matched by `tool_use_id`, or `prompt_id` and the boundary), and falls back to `received_at` when there is none |
| `agent_transcript` | The line's `timestamp`, shifted and clamped the same way, using the upload's `sentAt` ([10](10-claude-code-transcript.md#clock)) |

`occurred_at` never changes after insert. Nothing recomputes it.

### After the scope ends

Ingest accepts events after `scope.ended_at` until the late-telemetry grace ([01](01-scope-and-streams.md#after-the-scope-ends)). After the grace it answers 200 and stores nothing, like the consent gate.

## External inputs

Data that already lives in its own tables, with its own clock and retention, isn't copied into L0. The projector reads it beside the scope's streams, through one loader per input:

| Input | Tables | Clock | Projected into |
|---|---|---|---|
| Screen and camera recording | `assessment_recording`, `assessment_recording_segment` | Server-clock segment bounds | L1 `media_coverage` |
| GitHub | `assessment_commit`, `assessment_pull_request`, `assessment_check_run` | GitHub's timestamps for display; `after_deadline` already decided | L1 `commit`. Check runs aren't projected; their readers use `assessment_check_run` directly ([03](03-canonical-model.md#verification)) |
| Voice call (simulation assessments) | `simulation_conversation_turn`, `simulation_conversation_event` | Server clock | L1 rows defined with the first simulation consumer ([03](03-canonical-model.md#not-in-this-cut)) |

External inputs count toward the watermark the same way: each loader returns a row count, and the projector stores it per input ([03](03-canonical-model.md#watermark-for-external-inputs)).

## Snapshot upload

The snapshot script runs at each prompt and `Stop`. It writes the working tree into a private index, takes its tree, and diffs it against the last window's tree:

1. **Manifest.** `git diff-tree -r -z -M --raw --no-abbrev <prevTree> <tree>`, excluding credential files and diff-ignored paths (lockfiles, build output, `linguist-generated`), cut at `HARNESS_SNAPSHOT_MANIFEST_MAX_BYTES`. A cut sets `filesTruncated`. No manifest when HEAD moved or the trees match.
2. **Missing.** The script posts the manifest to `/snapshot/missing`. The server parses it as ingest would and answers the shas with no `capture_file_version` in the scope.
3. **Upload.** The script reads each answered sha with `git cat-file`, skipping one over `HARNESS_SNAPSHOT_FILE_MAX_BYTES` or past `HARNESS_SNAPSHOT_BLOBS_MAX_BYTES` in total, and posts the event, the manifest and those blobs, each a `blob` part named by its sha.

A file's text crosses the network once however many windows touch it. Any failure along the way answers or uploads nothing: the window still lands, and a file whose version never arrived projects as a change of unknown size ([03](03-canonical-model.md#snapshot-attribution)).

**At ingest** `parseSnapshotManifest` keeps whole records only (a cut one sets `filesTruncated`), drops credential paths, submodules (mode `160000`) and byte-identical renames, redacts paths, and stops at `HARNESS_SNAPSHOT_MAX_FILES`. `readSnapshotFileVersions` keeps a blob only if the manifest names its sha and `toGitBlobSha` of its bytes matches, so a client can't file content under another sha. A blob with a NUL or invalid UTF-8 is binary and keeps no text; a text blob is redacted and becomes a body.

## `capture_file_version`

One state of one file in the candidate's checkout, keyed by git's own blob sha.

| Column | Type | Notes |
|---|---|---|
| `scope_id` | fk → `capture_scope`, cascade | |
| `git_sha` | text | Checked against the uploaded bytes before the row is written |
| `content_kind` | `capture_file_content_kind` pgEnum (`text`, `binary`) + TS enum `CaptureFileContentKind` | |
| `byte_size` | integer | Of the bytes as uploaded, before redaction |
| `body_sha256` | text, null | The redacted text's [`capture_body`](#capture_body), composite fk. Set exactly when `content_kind` is `text` (a check) |
| `created_at` | timestamp | |

Primary key `(scope_id, git_sha)`. Written in the snapshot event's transaction, `ON CONFLICT DO NOTHING`. The projector loads the versions a scope's windows name and reads each file's before and after text through them.

## `capture_body`

Every large text, stored once per scope and keyed by its own hash. Events (`body_refs`) and L1 rows (the `*_sha256` columns, [03](03-canonical-model.md#agent_turn)) hold the hash, never the text. This replaces the Storage blobs, their Redis cache and the orphan sweep that PRs 1 and 2 first built (decided 2026-10-04).

| Column | Type | Notes |
|---|---|---|
| `scope_id` | fk → `capture_scope`, cascade | |
| `sha256` | text | Lowercase hex sha256 of the content's UTF-8 bytes |
| `content` | text | Already redacted and capped |
| `created_at` | timestamp | |

- **Primary key `(scope_id, sha256)`.** The same text twice in a scope is one row: a `PreToolUse` and `PostToolUse` sharing an edit input, or a prompt the turn copies verbatim. Dedup stops at the scope, so deleting a scope deletes its bodies and nothing else's, by cascade.
- **A check ties the key to the content:** `sha256 = encode(sha256(convert_to(content, 'UTF8')), 'hex')`. A body can't be stored under the wrong hash, so readers don't re-check.
- **Written in the same transaction as what names it.** Ingest inserts an event's bodies just before the event; the projector inserts an L1 row's derived bodies just before its upsert ([03](03-canonical-model.md#writing)). So no body is orphaned by a failed request, and a referenced body that's missing means a broken write path: the projection load throws `CaptureBodyMissingError`.
- **No size, media-type or preview columns.** The field name says how to parse a body, `octet_length(content)` gives its size, and Postgres's default TOAST compression applies.
- **A derived body a later projection stops naming stays** until the scope is deleted. It's small and bounded; [04](04-session-record.md)'s freeze is the place to collect them if that ever matters.

## What's deleted

Cut over, no backfill ([README](README.md#decisions); the full list is in [08](08-migration.md)):

- own-harness writes to `assessment_session_event`, `assessment_agent_session` and `assessment_agent_message`. The tables themselves stay as the workbench's own until the workbench is removed ([08](08-migration.md#workbench-only-from-the-cut-over));
- `assessment_code_edit` and its origin and status enums move to L1 `code_change` ([03](03-canonical-model.md#code_change));
- the mapping services: `ingest-claude-hook-event.ts`'s mapping half, `record-code-edits.ts`, `ensure-harness-agent-session.ts`. Their pure helpers (`map-claude-hook-event.ts`, `map-claude-edit-hook.ts`, `merge-code-edit.ts`, `subtract-explained-hunks.ts`) move into the projector ([03](03-canonical-model.md#projector-layout));
- **already gone** (PR 2, 2026-10-04): the snapshot route's own writer `record-snapshot-window.ts`, which wrote `assessment_code_edit` rows, with `classify-snapshot-window.ts`, `split-snapshot-patch.ts`, `to-snapshot-code-edits.ts` and `to-redacted-snapshot-patch.ts`; and `assessment_worktree.last_snapshot_at` with its arrival-order guard. Snapshot attribution is the projector's alone.

`assessment_sandbox` and `assessment_worktree` stay: they are workbench infrastructure, not capture data.

## Files

| File | Change |
|---|---|
| `src/server/db/schema.ts` | `capture_event` (with `ingest_ordinal`), `capture_body`, `capture_file_version`; `capture_event_kind` and `capture_file_content_kind` pgEnums; the deletions above |
| `src/lib/enums/capture.ts` | `CaptureEventKind`, `CaptureBodyField`, `CaptureFileContentKind` |
| `src/lib/helpers/harness/render-snapshot-script.ts` | Manifest, the missing call, blob upload ([Snapshot upload](#snapshot-upload)) |
| `src/lib/helpers/harness/parse-snapshot-manifest.ts`, `to-git-blob-sha.ts`; `src/lib/helpers/capture/read-snapshot-file-versions.ts` | **new**: the ingest side of the upload |
| `src/server/services/capture/find-missing-file-versions.ts` | **new**: answers `/snapshot/missing` |
| `src/lib/schemas.ts` | One payload schema per kind |
| `src/lib/constants/capture.ts` | **new**: payload string caps, keyless-dedup window, payload versions |
| `src/lib/helpers/capture/correct-event-occurred-at.ts` | Moved from `src/lib/helpers/workbench/` |
| `src/server/services/capture/append-capture-events.ts` | **new**: steps 4–7 of [Ingest](#ingest) |
| `server/routes/harness.ts` | Every capture route calls `appendCaptureEvents`; the gate on `/telemetry` |
| `src/server/services/harness/ingest-claude-hook-event.ts` | Parse, gate, redact, reply; no mapping |
| `src/server/services/workbench/ingest-telemetry-batch.ts` | No longer called by the harness route; kept for the workbench daemon route ([08](08-migration.md#ingest)) |

## Done when

- Every capture route writes only `capture_event` and `capture_stream`.
- Replaying any route's request is a no-op: same rows, same `event_count`.
- A request for a disclosure that doesn't admit the source stores nothing and answers 200.
- `occurred_at` for every event is within the scope's bounds and at or before `received_at`.
- A snapshot that arrives before the hook that explains it produces the same L1 rows as one that arrives after ([03](03-canonical-model.md#done-when)).
- No code outside `src/server/services/capture/` and the projector reads `capture_event`.

## Open questions

1. ~~**Payload trimming per kind.**~~ Resolved 2026-10-04 by [`capture_body`](#capture_body): large texts are bodies by field, written in the ingest transaction, so the hook route makes no Storage round trip. A non-edit tool's `tool_input` stays inline, capped at `CAPTURE_PAYLOAD_STRING_MAX_CHARS`; if a consumer needs one whole, it becomes a body field like the others.
