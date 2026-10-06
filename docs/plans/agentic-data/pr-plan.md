# PR plan

Part of [README](README.md). Shows how docs 01–08, 10 and 11 ship as six PRs plus PR 4b instead of the single cut over that [08](08-migration.md#building-it) describes. [09](09-analytics-export.md) contains no code.

The area docs hold the detail: file lists, schemas, rules. This doc says what each PR takes from them, what state the product is in once it merges, and how to check it. When this doc and an area doc disagree on **scope** or **order**, this doc wins. On **design**, the area doc wins.

## Overview

| # | PR | Docs | Migration | Needs |
|---|---|---|---|---|
| 1 | Scope + raw capture (L0) | [01](01-scope-and-streams.md); [02](02-raw-capture.md) for hooks and snapshots; CLI deletion. Build doc: [pr1](pr1-scope-and-raw-capture.md) | Generated, additive | — |
| 2 | Canonical model + live metrics | [03](03-canonical-model.md) for hooks, snapshots and the external inputs; [05](05-annotations.md)'s rule features, live; `capture/scope.appended` and the projector. Build doc: [pr2](pr2-canonical-model.md) | Generated, additive | 1 |
| 3 | Transcript + editor extension | [10](10-claude-code-transcript.md); the extension's L0 mapping and its L1 projection; snapshots around each Bash call; V9/V10 disclose all three. Build doc: [pr3](pr3-transcript-and-extension.md) | Generated, `ADD VALUE` on PR 1's enums | 2 |
| 4 | Session record + frozen metrics + `prompt_intent` | [04](04-session-record.md); [05](05-annotations.md)'s model labels. Build doc: [pr4](pr4-session-record.md). **Merged 2026-10-05** | Generated | 3 |
| 4b | Recording observations | [11](11-recording-observations.md); 07's `CaptureView` record source, `getWindow` and `renderCaptureRows`. Build doc: [pr4b](pr4b-recording-observations.md). **Merged 2026-10-05** | Generated, `ADD VALUE` + column adds | 4 |
| 5 | Query API + copilot tools | [07](07-query-api.md), the rest. Build doc: [pr5](pr5-query-api.md). **Merged via #197** | None | 4b |
| 6 | Cut over + workbench removal | [08](08-migration.md): every reader switches, the AI-collaboration pause, live rule rows dropped, the workbench removed (follow-up kept), drops, the purge. Build doc: [pr6](pr6-cut-over.md) | Generated, drops only; purge **before** `db:migrate` | 5 |

```text
1 ──► 2 ──► 3 ──► 4 ──► 4b ──► 5 ──► 6
```

The chain is linear. PR 4b was added after the first six were planned, hence its number. Each PR builds a layer on top of the one before, and each layer is checked on real sessions before anything is built on it. That is [08](08-migration.md#building-it)'s build order, with a merge between steps.

Every PR with a migration: the agent edits `schema.ts` only. You run `db:generate`, merge, then `db:migrate`.

## Before you start

- **Dual-write until PR 6.** PRs 1–5 add the new layers *beside* today's tables. The hook and snapshot routes write L0 and also keep running today's mapping (`ingestClaudeHookEvent`, `recordSnapshotWindow`). Every existing reader, metric, eval and page keeps working unchanged. This replaces 08's "no dual-write window". Two reasons:
  - `main` stays shippable between PRs.
  - PR 2's projector can be diffed against the old mapped rows (`assessment_session_event`, `assessment_code_edit`, the rollup) for the same sessions. That is the cheapest check that L1 is right.
- **PR 6 is the one hard cut.** It switches every reader, stops the old writes, drops the tables and runs the purge. No data needs preserving (decided 2026-10-02), so nothing is backfilled into L0 or L1.
- **Exception: the extension is cut from PR 1.** No own-harness disclosure (V3–V8) tells the candidate about saves, terminal commands, idle time or diff views (`src/lib/constants/assessments.ts`). V7 and V8 list "keystrokes" among what is not seen. From PR 1, `/api/harness/telemetry` accepts the batch and stores nothing, in both the old and the new tables. PR 3 adds V9/V10, which disclose the extension, and maps it into L0.
- **The capture CLI is deleted in PR 1.** `harness-cli/` (`@telos/cli`) posts pre-mapped events, transcript entries and sessions to `/telemetry`. The committed settings and transcript sync (PR 3) cover everything it captures, with nothing to install. The [candidate CLI plan](../candidate-cli/README.md) recreates a package for login and submit later, without capture.
- **The workbench is untouched until PR 6, which removes it.** Until then its daemon still writes `assessment_session_event` through `ingestTelemetryBatch` and `recordSessionEvents`. No PR here designs for, tests or extends it. PR 6 deletes the in-attempt workbench and keeps the follow-up sandbox ([pr6](pr6-cut-over.md#decisions)).

---

## PR 1 — Scope + raw capture (L0)

`feat(capture): capture scopes and raw L0 event store`

Build doc: [pr1-scope-and-raw-capture.md](pr1-scope-and-raw-capture.md).

### Scope

- `capture_scope`, `capture_stream` and `capture_event`, with their pgEnums and TS enums. Only the `agent_hooks` and `working_tree_snapshot` sources, their capabilities and their kinds.
- **Snapshot streams are keyed by checkout.** `capture_stream.source_key` (not `provider_session_id`) is the session id for hooks and the `worktreeKey` for snapshots. The snapshot seq is `<boundary>:<session_id>:<tool_use_id or prompt_id>:<prevTree>..<tree>`, so PR 3's per-command windows fit without a format change. Both are fixed before any row exists, because L1 ids derive from them ([pr1, Corrections](pr1-scope-and-raw-capture.md#corrections-to-01-and-02)).
- Payloads keep what PR 2 needs to know who else was writing: a snapshot's firing hook (`session_id`, `prompt_id`, `agent_id`, `tool_use_id`, `tool_name`, `cwd`), `Stop`'s `background_tasks` list, and Bash's `interrupted`, `backgroundTaskId` and `run_in_background`.
- Scopes are created at accept and at follow-up start, inside those transactions. `ended_at` is stamped by the services that end the subject.
- Harness auth resolves the scope. Ingest stays open while the attempt is InProgress and for the grace after `scope.ended_at`; Accepted and Ready still get a 401.
- `appendCaptureEvents`: redaction, blobs, an idempotent insert and the counters. Every edit tool's content goes to a blob; a sensitive path gets none. The hook and snapshot routes call it beside today's mapping.
- `/telemetry` is gated shut: the extension is not disclosed.
- `harness-cli/` is deleted, with its publish workflow, check step and tool-card line, and so is the transcript reader only it used.
- A daily cron sweeps orphaned `capture/<scope>/` blobs.
- The org events page reads L0, with keyset Older/Newer paging.
- `scripts/ops/backfill-capture-scopes.ts` gives in-flight attempts a scope.

### Migration

Generated and purely additive: new types and tables only.

### After merge

1. `bun run db:generate`, then merge.
2. `bun run db:migrate`.
3. `bun run ops:backfill-capture-scopes`. Without a scope, an attempt accepted before the deploy gets a 401 on its next hook.

### Done when

- An own-harness attempt fills `capture_stream` and `capture_event`. The events page shows them.
- A replayed hook or snapshot changes no row and no count.
- An extension batch stores nothing anywhere.
- Today's metrics, evals and pages behave exactly as before.
- Two Claude sessions in one checkout write one `working_tree_snapshot` stream.

---

## PR 2 — Canonical model + live metrics

`feat(capture): L1 projector and live rule metrics`

Build doc: [pr2-canonical-model.md](pr2-canonical-model.md).

### Scope

- [03](03-canonical-model.md) for what PR 1 captures:
  - `agent_session`, `agent_turn`, `agent_span`, `code_change`, `commit`, `media_coverage`. A check (test, build, lint, typecheck) is a `verification_category` column on the Bash span, not its own table; CI check runs stay in `assessment_check_run`;
  - the deterministic ids and evidence keys;
  - `projectScope`, with one projector file per source and per external input (recording, GitHub);
  - the keyless-hook dedup;
  - versioning and replay.
- The mapping helpers (`map-claude-hook-event.ts`, `map-claude-edit-hook.ts`, `merge-code-edit.ts`, `classify-snapshot-window.ts`, `subtract-explained-hunks.ts`, `split-snapshot-patch.ts`, `to-snapshot-code-edits.ts`) are **copied** into `src/lib/helpers/capture-projector/` and adapted there. The originals stay until PR 6 deletes the old path. (As built, the snapshot helpers went with the old snapshot path before PR 6, and the projector imports `subtract-explained-hunks.ts` from `helpers/harness/`, which stays; see [pr6, Corrections](pr6-cut-over.md#corrections-to-05-06-08-and-the-pr-plan).)
- `capture/scope.appended`, sent by `appendCaptureEvents` after commit, plus the debounced projector function. The external-input writers send it too: `confirmSegment`, the recording finalize and the GitHub commit ingest. Check-run upserts don't, because CI isn't projected. Otherwise a commit or a finished recording landing after the last hook is never projected until PR 4's record build forces it.
- **Large texts move to `capture_body`** ([02](02-raw-capture.md#capture_body)). One table keyed by `(scope_id, sha256)` replaces PR 1's Storage blobs, the Redis blob cache and the orphan sweep. Placement is by field: prompts, replies, compact summaries, tool output, plans, edit input and response, and snapshot patches all leave the payload (hook and snapshot `payload_version` 2). Ingest writes an event's bodies in its own transaction and names them in `capture_event.body_refs`; `agent_turn` and `code_change` hold `*_sha256` refs with composite foreign keys, so the diff compares hashes and a replay resends no text. The projector loads the bodies its events name in the same repeatable-read snapshot.
- The watermark columns (`projected_event_count`, `projected_version`, `projected_at`) on `capture_stream`, plus the external-input counts on `capture_scope`. `capture_event.ingest_ordinal` (unique per stream, gapless, assigned under the stream row lock) makes the watermark a position: `projected_event_count` is the highest ordinal read.
- **Snapshots carry file versions, not patches** ([02](02-raw-capture.md#snapshot-upload)). The script sends a `git diff-tree --raw` manifest, asks `/snapshot/missing` which blob shas the scope lacks, and uploads only those, verified by git blob sha into `capture_file_version`. `code_change` gains `before_sha256`/`after_sha256`, and attribution replays each file through its landed agent edits instead of subtracting hunks. Snapshot `payload_version` 3.
- `human_action` and `human_action_kind` wait for PR 3, which is the first PR that writes them.
- **Transcript-only columns wait for PR 3** too: `agent_turn.model`, the token columns on `agent_turn` and `agent_session`, `thinking_block_count` and `thinking_chars`, and the `assistant_message` and `api_error` span kinds. Hooks carry none of them. `model_switch` ships in PR 2 from the `PostModelSwitch` hook, and `agent_session.model` from `SessionStart` then `PostModelSwitch` (V5+).
- `capture_annotation` for live rule rows only, with [05](05-annotations.md)'s rule features computed live after each projection. It ships without `session_record_id` and `run_id`, and its unique key is `(scope_id, kind, metric_name, version, subject_key)`: both columns point at tables that only exist from PR 4, and only frozen and model rows set them.
- `code_change_origin` and `code_change_status` are new pgEnums, created beside today's `code_edit_*` enums. PR 6 drops the old ones. `code_change_origin` adds `unattributed` and `untracked`: `human` needs positive evidence (no turn ran, basis `idle_window`), so an unexplained write during a turn is `untracked`.
- **Snapshot attribution** ([03](03-canonical-model.md#snapshot-attribution)) replaces `classify-snapshot-window.ts`'s turn rule: chains rebuilt per checkout with gap detection, writer intervals from `agent_hooks`, and each leftover hunk labelled by how many agent writers overlap its window. Adds `code_change.attribution_basis` (its own pgEnum) and `candidate_span_ids`, and [05](05-annotations.md)'s `attributed_line_coverage`.

### Migration

Generated, additive.

### After merge

`db:generate`, merge, `db:migrate`. `capture_body` drops `capture_event`'s blob columns with no backfill, so dev capture data is cleared first (delete from `capture_scope`), and the objects already under `capture/` in the bucket are deleted by hand once: nothing sweeps them now. Then trigger `replay-capture-projection` ([03](03-canonical-model.md#versioning-and-replay)) once, to project the scopes PR 1 already filled.

### Done when

- On two or three real attempts, L1 matches the old mapped rows: turns ↔ `assessment_session_event` prompt and stop pairs, `code_change` ↔ `assessment_code_edit`, live metric annotations ↔ `assessment_activity_metrics`.
- Every difference is either explained by the source-faithful design (03 lists what changes on purpose) or fixed. Expected on purpose: in-turn hand edits move from `agent_shell` to `human`, background-task writes after `Stop` move off `human`, and overlapping writers become `unattributed`.
- Replaying a scope with the same projector version writes identical rows.
- A snapshot that arrives before the hook that explains it gives the same L1 as one that arrives after.

---

## PR 3 — Transcript + editor extension

`feat(capture): transcript sync, extension, per-command snapshots, V9/V10`

Build doc: [pr3-transcript-and-extension.md](pr3-transcript-and-extension.md).

### Scope

- All of [10](10-claude-code-transcript.md):
  - the committed script's `transcript` mode and the settings bump;
  - `POST /api/harness/hooks/claude-code/transcript`;
  - the `agent_transcript` source, its kinds and capabilities;
  - `project-transcript.ts`;
  - `projected_unmatched_count` on `capture_stream`;
  - the transcript-only L1 columns PR 2 left out: `agent_turn.model`, the token columns on `agent_turn` and `agent_session`, `thinking_block_count`, `thinking_chars`, and the `assistant_message` and `api_error` values of `agent_span_kind`.
- **The extension, disclosed:**
  - V9/V10 also add the extension's lines to **seen**: "the files you save, the terminal commands you run, when you're idle, which diffs you view".
  - `/telemetry` maps the extension's events into L0 on an `editor_extension` stream (02's kinds; `workbench_heartbeat` dropped; `seq` = the extension's `clientEventId`).
  - `correct-event-occurred-at.ts` moves to `src/lib/helpers/capture/` and corrects their clock.
- **Projection of the extension:** the `human_action` table and its enum, with `verification_category` set on terminal commands that run a check. An `editor_file_saved` on a path inside a mixed snapshot window makes that hunk `human` ([03](03-canonical-model.md#snapshot-attribution)).
- **Per-command Bash snapshots.** Claude Code uses Bash constantly, so a turn-level window can't say which command changed what. The committed script snapshots on Bash's `PreToolUse` and on its `PostToolUse` / `PostToolUseFailure` too (the matcher is one constant):
  - **Only the freeze blocks:** one `rev-parse` for toplevel, gitdir and HEAD, the lock, `git add -A` into the private index, `write-tree`, and writing `last`. `diff-tree`, the reflog scan, `merge-base`, `symbolic-ref`, the hash and `curl` move into the background subshell, for `prompt` and `stop` too. Trees are immutable, so the deferred diff can't race the next snapshot.
  - **A tool observation uploads only when `(tree, HEAD)` changed.** Most Bash calls (tests, grep, ls) change nothing and cost no event. The upload carries `openedBy` (`boundary`, `session_id`, hook key of the observation that opened the window, read from `last`) so the projector knows where a window began.
  - **The lock waits in 50 ms steps and gives up after about 1 s,** instead of up to five 1 s sleeps. A skipped observation only widens a window.
  - **Both hooks stay sync.** Pre must be; an async Post races the next tool call in the same message, whose writes would land in this command's window.
  - Measured on a 3k-file repo: about 35–40 ms per observation, 70–80 ms per Bash call; about 180 ms per call at 25k files.
  - `SnapshotBoundary` appends `tool_pre` and `tool_post`; PR 1's seq already holds them.
- **V9/V10 wording for snapshots.** V7/V8 say diffs are taken "when you send a prompt or the agent finishes" (`src/lib/constants/assessments.ts`). V9/V10 say "…when you send a prompt, before and after each shell command the agent runs, and when the agent finishes".
- **`shell_diffs` capability** on `working_tree_snapshot` at V9/V10, so consumers can tell per-command attempts from turn-level ones.
- `resolveEnvironmentDisclosureVersion` picks V9/V10 for own-harness attempts provisioned with the new settings.
- `resolveStreamCapabilities` gains the V9/V10 rows.

### Migration

Generated. It appends values to PR 1's `capture_source`, `capture_capability` (including `shell_diffs`) and `capture_event_kind`, and to PR 2's `agent_span_kind` and `capture_metric_name` (the save, terminal and idle metrics), with `ADD VALUE`. Nothing in the migration uses them, so the same-transaction rule isn't hit. `projected_unmatched_count` and the transcript columns are plain column adds.

### After merge

`db:generate`, merge, `db:migrate`. Only repositories provisioned after the merge upload transcripts and get V9/V10: test on a freshly issued assessment.

### Done when

- [10](10-claude-code-transcript.md#verification)'s list, minus its `harness-cli` check.
- A V9/V10 attempt's extension events reach L0 and project to `human_action`.
- A V7/V8 attempt's extension batch still stores nothing.
- On a V9/V10 attempt, a turn with several file-changing Bash calls yields one `snapshot_window` per changing command, each `agent_shell` on its own span with basis `command_window`. Bash calls that change nothing upload nothing.
- A hand edit made while the agent is thinking, between two Bash calls, projects as `human`.

---

## PR 4 — Session record + frozen metrics + `prompt_intent`

`feat(capture): L2 session record, frozen metrics and prompt intent`

Build doc: [pr4-session-record.md](pr4-session-record.md).

**Merged 2026-10-05**, with migration `0100`, and verified on the dev stack ([pr4, Verified](pr4-session-record.md#verified)). PR 4b is next.

### Scope

- All of [04](04-session-record.md):
  - `session_record` as a frozen copy of L1, carrying L1's body refs rather than the texts;
  - the build steps, which invoke the projector before freezing;
  - the frozen-metrics run.
- `capture_annotation_run`, plus `capture_annotation.session_record_id` and `run_id`, with 05's checks and both unique keys. The live-row unique key widens to include `session_record_id`.
- Eval-chain PR 3a, which was never built, is replaced by this.
- [05](05-annotations.md)'s model labels: `prompt_intent`, run eagerly after each record is built, with the model, context and items the README pins.

### Migration

Generated. It appends `prompt_intent` and `model` to PR 2's `capture_annotation_kind` and `capture_annotation_producer`, and the retention and recording metrics to `capture_metric_name`, with `ADD VALUE`.

### Done when

- Submitting an attempt builds a record whose `sources` counts match its streams.
- Its frozen metrics match the live ones at the cutoff.
- A `prompt_intent` run exists for it.

---

## PR 4b — Recording observations

`feat(capture): whole-session recording observations`

Build doc: [pr4b-recording-observations.md](pr4b-recording-observations.md).

**Merged 2026-10-05**, with migration `0101`, and verified on the dev stack ([pr4b, Verified](pr4b-recording-observations.md#verified)). Calibration on the scripted fixtures is still owed. PR 5 is next.

### Scope

- All of [11](11-recording-observations.md):
  - the `recording_observation` model kind, labelled eagerly from `capture/annotation.requested` and invocable by consumers;
  - eligibility from `readRecordingEvalStamp`; no run when footage is unavailable;
  - `buildObservationWindows` and one Inngest step per window, `RECORDING_OBSERVATION_PARALLEL_WINDOWS` at a time;
  - the neutral `recordingObservationSchema` (steps, unhooked AI moments, quotes, visibility); `decisions` and `notable` go;
  - one row per item plus one per window, with `range_start`, `range_end` and `item_key`;
  - `O:<annotation id>` evidence keys in `parseEvidenceKey` and the resolver;
  - `MODEL_RECORDING_OBSERVATION` back to `gemini-3.8-flash` on a paid key;
  - the calibration script retargeted at the new schema.
- **Three pieces of [07](07-query-api.md) move up from PR 5**, because each window's context is the record's L1 rows in its range: the `CaptureRowSet` and `CaptureView` types with the `record` source of `loadCaptureView`, `getWindow` (time ranges, with the observation rows that overlap), and `renderCaptureRows`. They're pure and have no copilot caller until PR 5.
- The old recording-analysis helpers that only served `observed_workflow` (`render-window-context.ts`, the decision-point enums) are deleted, unless [eval-chain 06](../eval-chain/06-targeted-recording-check.md) has landed and uses them.

### Migration

Generated. It appends `recording_observation` to `capture_annotation_kind` with `ADD VALUE`, adds `range_start`, `range_end` and `item_key` to `capture_annotation`, adds the range check, replaces the model-row unique with two partial unique indexes, `(run_id, item_key) where item_key is not null` and `(run_id, subject_key) where run_id is not null and item_key is null` ([pr4b](pr4b-recording-observations.md#corrections-to-11-07-and-the-pr-plan)), and widens the rule-row unique to include `item_key`: an observation window row has a null `subject_key`, so the rule key PR 4 widens would otherwise reject a run's second one ([pr4](pr4-session-record.md#corrections-to-04-05-and-the-pr-plan)). The check doesn't name the new enum value (both range columns set or both null, start not after end): `drizzle-kit migrate` applies pending migrations in one transaction, and Postgres rejects a new enum value used in the transaction that added it. That ranges appear only on `recording_observation` rows is enforced by the writer.

### After merge

1. `db:generate`, merge, `db:migrate`.
2. Set the paid `GEMINI_API_KEY` in every environment. A free-tier key works but hits the daily request cap within one attempt.
3. Run `bun run eval:recording` on the calibration fixtures and write the measured cost per 90 minutes into [11](11-recording-observations.md#model-and-cost).

### Done when

- [11](11-recording-observations.md#done-when)'s list, apart from the copilot item, which PR 5 checks.
- A take-home's record gets no run, and the eager trigger logs nothing as failed.
- PR 4's `prompt_intent` runs are unaffected: same rows, same unique key behaviour.

---

## PR 5 — Query API + copilot tools

`feat(capture): query API and copilot tools over the capture layers`

Build doc: [pr5-query-api.md](pr5-query-api.md).

### Scope

The rest of [07](07-query-api.md): the remaining pure read functions, the copilot's record view (the newest ready session record of a submitted attempt), the rendering budgets, and the new copilot tools. The copilot answers only about submitted attempts: its session tools say so while an attempt is in progress, and say the record isn't ready in the ~15 minutes after submission. `getWindow`, `renderCaptureRows` and the record view already shipped in PR 4b. `get_assessment_overview`, `list_agent_sessions`, `search_activity` and `resolve_evidence` switch in place under their names; `list_turns`, `get_window` and `list_changes` are added; `list_prompts`, `get_transcript_window` and `list_terminal_commands` stay as they are until PR 6 ([pr5, Decisions](pr5-query-api.md#decisions)).

### Migration

None.

### Done when

07's Done when list holds on an attempt from PR 4b, including a `get_window` over a stretch with no prompts returning its observation steps.

---

## PR 6 — Cut over

`refactor(capture): cut over to the capture layers and remove the workbench`

Build doc: [pr6-cut-over.md](pr6-cut-over.md). One PR in four checkpoints.

### Scope

- **Readers switch:**
  - the Working with AI loader (`loadWorkingWithAi`) over the newest ready record's frozen metrics;
  - `/me` and the harness activity card read L1 and `capture_stream`;
  - the recording's unrecorded counts come from the record's metrics (v2);
  - the activity SSE signal moves into `captureClaudeHookEvent`.
- **Live rule rows are dropped:** the projector stops writing `capture_annotation`, and `session_record_id` becomes `NOT NULL`.
- **Evals, evidence and copilot:**
  - AI collaboration settles `BeingRebuilt`, and the digest pipeline is deleted;
  - the old `E:`, `M:` and `O:<n>.<n>` keys are deleted, and `C:` moves into the eval key module;
  - the copilot's `list_prompts`, `get_transcript_window` and `list_terminal_commands` and their fallbacks are deleted.
- **The in-attempt workbench is removed.** Gone: its route, agent chat, credentials, worktrees, preview, browser and daemon telemetry, and the rollup. The follow-up sandbox, daemon pty/fs/git and final diff stay.
- **Dual-write removed:** the hook route stops calling `ingestClaudeHookEvent`; the old mapping services and helpers are deleted. The snapshot route is already capture-only.
- `scripts/ops/purge-pre-capture-data.ts` deletes the rows the migration would trip on: live annotation rows, work sandboxes, workbench attempts, and AI-collaboration runs.
- [06](06-insight-lineage.md) lineage moves to [eval-chain PR 3](../eval-chain/pr-plan.md#pr-3--chain--incidents), its first writer.

### Migration

Generated, and drops only, so there are no rename prompts. Two enum types are recreated without a value (`assessment_environment` loses `workbench`; `sandbox_termination_reason` loses `assessment_frozen` and `assessment_closed`). Generate from a branch rebased onto the latest `main`, right before merging.

### After merge

`db:generate`, merge, stop the stack, `bun run ops:purge-pre-capture-data`, **then** `db:migrate`, then rebuild the E2B daemon template ([pr6](pr6-cut-over.md#after-merge)).

### Done when

[pr6](pr6-cut-over.md#done-when)'s list.

---

## Decisions

| Decision | Status |
|---|---|
| The series ships as six stacked PRs, not one cut over | Decided 2026-10-02 |
| Today's tables are written beside L0 until PR 6, so `main` keeps working and L1 can be checked against the old rows | Decided 2026-10-02 |
| `harness-cli/` (`@telos/cli`) is deleted in PR 1, with its publish workflow; the candidate CLI plan recreates a package without capture | Decided 2026-10-02 |
| The editor extension stores nothing until V9/V10 disclose it (PR 3) | Decided 2026-10-02 |
| Both scope kinds ship in PR 1 | Decided 2026-10-02 |
| Copilot gets Claude Code's capabilities until a capture shows otherwise | Decided 2026-10-03 |
| Data scripts live in `scripts/ops/`, not `scripts/db/` (tooling only) | Decided 2026-10-02 |
| Each column and enum value lands with the PR that first writes it: watermark in PR 2, `projected_unmatched_count` and the transcript and extension values (including the transcript-only L1 columns) in PR 3, `capture_annotation_run` and the annotation's `session_record_id`/`run_id` in PR 4 | Decided 2026-10-03 |
| A check (test, build, lint, typecheck) is a `verification_category` label on the span or terminal command that ran it; there is no `verification_run` table, and CI check runs stay in `assessment_check_run` | Decided 2026-10-03 |
| ~~The projector reads L0 blobs through a Redis cache keyed by blob key~~ Superseded: large texts live once per scope in `capture_body`, read in the projection load; Storage blobs, the cache and the sweep are gone | Decided 2026-10-04 |
| The recording and GitHub writers send `capture/scope.appended`, so external inputs are projected without waiting for a hook | Decided 2026-10-03 |
| ~~Live rule rows stay beside the frozen ones; revisit at PR 6~~ Superseded: PR 6 drops them; rule metrics exist only on a session record ([pr6](pr6-cut-over.md#decisions)) | Decided 2026-10-05 |
| PR 6 removes the in-attempt workbench and keeps the follow-up sandbox; its tables, enums and daemon agent go with the cut over | Decided 2026-10-05 |
| [06](06-insight-lineage.md) lineage ships with eval-chain PR 3, the first eval that reads the session record, not with PR 6 | Decided 2026-10-05 |
| The purge runs before `db:migrate`, so the enum recreation and `NOT NULL` find no offending rows | Decided 2026-10-05 |
| The copilot answers only about submitted attempts, from the newest ready session record; 07's `live` view source is dropped ([pr5](pr5-query-api.md#decisions)) | Decided 2026-10-05 |
| Whole-session recording observations ship as PR 4b, between PRs 4 and 5, taking 07's record view, `getWindow` and `renderCaptureRows` with them | Decided 2026-10-04 |
