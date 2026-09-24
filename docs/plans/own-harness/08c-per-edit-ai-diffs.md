# 08c — Committed capture: per-edit AI diffs

## Context

This is the third PR of [08](08-committed-claude-capture.md). **Goal:** an exact before/after for every file the agent edits, inside the session, with nothing installed. The PR ships:
- the `assessment_code_edit` ledger, with its origin and status enums;
- the `PreToolUse` registration on the edit tools, as an async command hook;
- the mapper, the merge rule and the service that turn `PreToolUse`/`PostToolUse`/`PostToolUseFailure` into ledger rows, and the turn-end sweep that marks unresolved proposals `rejected`;
- two metrics, `rejectedEditCount` and `modifiedEditCount`, and disclosure V6.

The ledger is the substrate for 08d's shell and human subtraction and for doc 09's commit attribution.

Shipped against Claude Code 2.1.280. The edit fixtures in `tests/unit/harness/claude-hook-fixtures.ts` are real `claude -p` captures, anonymized.

What it does **not** ship:
- **Shell-driven and hand edits.** These are the `agent_shell` and `human` origins, added by [08d](08d-working-tree-snapshots.md) from working-tree snapshots. This PR ships `code_edit_origin` with `agent_tool` only.
- **Presentation.** The recruiter transcript viewer linking each `tool_use` row to its ledger row is a doc-06 follow-on. This PR renders only the two metric tiles.
- **Tab completions.** The `tab_completion` origin is doc [09](09-cursor-hooks-and-attribution.md).

## Depends on

- **[08a](08a-committed-settings-provisioning.md):**
  - the committed file and `HARNESS_CLAUDE_HOOK_EVENTS`;
  - `renderCommittedClaudeSettings` and its `disclosureVersion` selection;
  - `HARNESS_COMMITTED_SETTINGS_VERSION`.
- **[08b](08b-full-hook-set-and-subagents.md):**
  - the `matcher` on a hook registration;
  - `shouldIngestClaudeHookEvent`, which gates each event by `sinceDisclosureVersion`;
  - sub-agent child sessions, so a sub-agent's edits land on its own session;
  - the V5 metrics pattern this PR's metrics follow.
- **02:**
  - the `PostToolUse`/`PostToolUseFailure`/`Stop` mapping;
  - the one transaction per hook in `ingest-claude-hook-event.ts`.
- **Existing:**
  - `HARNESS_SENSITIVE_FILE_PATTERNS` in `src/lib/constants/harness.ts`;
  - `redactSecrets` in `src/lib/helpers/workbench/redact-secrets.ts`;
  - `toCwdRelativePath` in `src/lib/helpers/harness/to-cwd-relative-path.ts`.

## Reconciliation with what shipped (read before coding)

This section corrects the pre-08b draft of this doc.

- **There is no `isOwnHarnessDisclosureVersion`.** Every gate is numeric: `>= AssessmentDisclosureVersion.V6`. 08b took V5, so this PR takes V6.
- **The committed settings renderer** is `src/lib/helpers/harness/render-committed-claude-settings.ts`, not `server/lib/…`. It needed no change: the new row is selected by its `sinceDisclosureVersion`.
- **`MultiEdit` no longer exists.** Neither the SDK types nor 2.1.280 know it. The matcher is `Edit|Write|NotebookEdit`, built from the `ClaudeEditToolName` enum.
- **`NotebookEdit` names its target `notebook_path`**, not `file_path`. Its input is `{notebook_path, cell_id, new_source}`.
- **Paths are relative to the hook's `cwd`** (`toCwdRelativePath`), like every other harness path. An edit outside `cwd` writes no row. `cwd` drift after a `cd` is still 08d's question.
- **`PreToolUse` is an async command hook**, not a synchronous http one. It is `commandOnly: true`, the same curl transport as `SessionStart` and `PostToolBatch`.
  - It adds no latency to the candidate's edit, so the draft's latency budget, its `PermissionRequest` fallback and its open question are gone.
  - A proposal can now arrive **after** its own outcome. The merge rule below handles that.
  - The command transport truncates the body at 1 MB (`head -c`). An oversized `PreToolUse` fails the schema and is dropped; its `PostToolUse` still lands over http with the full result.
  - Cursor's replay of the command is tagged by `X-Harness-Host` and dropped, as for every command hook.
- **The doc-02 mapper contract did not gain a `codeEdits` field.** `mapClaudeEditHook` is a separate pure helper that returns one `CodeEditUpsert` or null. The ingest calls it next to `mapClaudeHookEvent`, which maps `PreToolUse` to no session event.
- **Modified rows keep both patches.** A nullable `proposed_patch` column holds what the agent asked for; `patch` holds what landed.
- **`updated_at` was added.** Doc 09's re-attribution needs "the earliest ledger row that changed".
- **The session index is `(agent_session_id, status)`**, not `(agent_session_id)`. It serves the sweep.
- **Two metrics, not one:** `rejectedEditCount` and `modifiedEditCount`.
- **Sub-agent edits land on the child session.** 08b shipped first, so there was no parent-session interim.
- **Two tests assumed V5 was every row.** `render-committed-claude-settings.test.ts` and `render-claude-setup-script.test.ts` now filter by version, and each gains a V6 case.

## What the fixtures answered

Captured with 2.1.280 under `claude -p`, using command hooks that wrote each payload to disk.

- **The result is under `tool_response`**, not `tool_output`, and it is an object.
  - **`Edit`:** `{filePath, oldString, newString, originalFile, structuredPatch, userModified, replaceAll}`. `structuredPatch` is `[{oldStart, oldLines, newStart, newLines, lines}]` with three lines of context.
  - **`Write`:** `{type: "create"|"update", filePath, content, structuredPatch, originalFile, userModified}`. A create has `structuredPatch: []` and `originalFile: null`.
  - **`NotebookEdit`:** `{new_source, old_source, cell_type, language, edit_mode, cell_id, error, notebook_path, original_file, updated_file}`. `updated_file` is re-serialized JSON, so a whole-file diff of a notebook is noisy.
- **`PreToolUse`** carries `tool_name`, `tool_input` and `tool_use_id`, plus the common fields (`session_id`, `cwd`, `prompt_id`, `permission_mode`, `transcript_path`). It shares `tool_use_id` with its `PostToolUse`.
- **A validation failure fires no hook at all.** An `old_string` that isn't in the file, or an `Edit` on a file the agent never read, fires neither `PreToolUse` nor `PostToolUseFailure`, so it writes no ledger row.
- **A permission denial fires `PreToolUse` and nothing after it.** The turn-end sweep therefore marks it `rejected`, which is the intended meaning.
- **An I/O failure fires `PreToolUse`, then `PostToolUseFailure`** with `{error, is_interrupt, duration_ms, tool_input, tool_use_id}`. A read-only file is not enough to trigger one, because Claude Code writes via a temp file and a rename. A read-only directory is.
- **Sub-agent hooks carry `agent_id`, `agent_type` and the parent's `prompt_id`.**
- **A background sub-agent's edit arrived after the parent's `Stop`.** The sweep is therefore scoped to one session, never to the whole assessment.

**Still owed (interactive):**
- a rejected edit;
- an Esc-cancelled turn;
- an edit modified in the VS Code diff view. This capture also answers whether `PostToolUse.tool_input` is the agent's original proposal or the candidate's modified one;
- an auto-mode classifier denial.

Until then, the `modified` path is tested against a synthetic fixture shaped by the SDK types (`userModified: true`).

---

## Per-edit AI diffs

Three hook moments feed one ledger row, keyed by `clientEditId = uuidv5(session_id | tool_use_id)` under its own namespace (`HARNESS_CODE_EDIT_NAMESPACE`):

- **`PreToolUse`** writes a `proposed` row. Its patch is diffed from `tool_input` alone:
  - `Edit` is `old_string → new_string`;
  - `Write` is `'' → content`;
  - `NotebookEdit` is `'' → new_source`.

  The line numbers are relative to the snippet, not the file, and the hashes are null.
- **`PostToolUse`** resolves the row to `applied`, or to `modified` when `userModified` is true. Its patch is exact:
  - **`Edit`:** Claude Code's own `structuredPatch` hunks. `beforeSha256` hashes `originalFile`. `afterSha256` hashes `originalFile` with the hunks replayed (`applyPatch`), or is null if the replay fails.
  - **`Write` update:** the reported hunks, with `afterSha256` hashing `content`.
  - **`Write` create:** diffed against an empty file, with `/dev/null` as the old name. `beforeSha256` is null.
  - **`NotebookEdit`:** diffed from `original_file` to `updated_file`, with both hashes.
  - **Fallback:** a result without `structuredPatch`/`originalFile` stores the `tool_input` patch with null hashes.
- **`PostToolUseFailure`** resolves the row to `failed`, with the `tool_input` patch.
- **`Stop`, `StopFailure`, `SubagentStop` or `SessionEnd`** marks that session's still-`proposed` rows `rejected`. Nothing else ever resolves a proposal, so one that is still open when the turn ends was denied or cancelled.

**Diffs** come from the `diff` package (v9): `structuredPatch` with three lines of context, to match Claude Code's hunks, and a 250 ms timeout. `formatPatch(…, FILE_HEADERS_ONLY)` renders them. Only proposals, creates and notebooks are diffed here; edits and overwrites reuse Claude Code's hunks. A notebook diff that times out falls back to the proposal.

**Storage.** Full file contents are never stored. Each row keeps:
- the patch as a unified diff. It is redacted first (`redactSecrets`), then capped at the last newline under `HARNESS_CODE_EDIT_PATCH_MAX_CHARS = 262_144`, which sets `patch_truncated`;
- the sha256 of the before and after contents;
- the added and removed line counts, taken from the unredacted, uncapped hunks.

A path matching `HARNESS_SENSITIVE_FILE_PATTERNS` keeps its row and line counts but drops its patch, its proposal and its hashes. The pattern check moved out of `map-claude-hook-event.ts` into `is-sensitive-file-path.ts`, so both mappers share it.

### The merge rule

`mergeCodeEdit` (`src/lib/helpers/harness/merge-code-edit.ts`) is the whole state machine as a pure function. `recordCodeEdit` inserts with `on conflict do nothing`. On a conflict it selects the row `for update`, merges, and updates in place. The row is never replaced, because doc 09's line references will cascade on its `id`.

- **Rank:** `proposed` (0) < `rejected` (1) < `applied` = `modified` = `failed` (2). An outcome writes only when it raises the rank.
  - A sweep-inferred `rejected` is overwritten by an observed outcome. That covers a `PostToolUse` whose transaction lost the race to the sweep.
  - Observed outcomes are final. A redelivered hook, or a second outcome, is a no-op.
- **An outcome replaces the proposal's patch** with what landed. On a `modified` row, the proposal the row already held moves into `proposed_patch`.
- **A late `PreToolUse`** never moves a status back. It only fills `proposed_at` if that is still null. On a `modified` row it also sets `proposed_patch`, because a proposal diffed from the agent's own input outranks one read back off the result.
- **An outcome without a `prompt_id`** keeps the one the proposal stored.

### Ingest wiring

In `ingest-claude-hook-event.ts`, inside the hook's transaction:
- **The ledger write** runs after the session is ensured. It is not gated on the session event inserting: `PreToolUse` records no session event, and the merge already makes a redelivery a no-op.
- **The sweep** runs when a turn-end event was accepted, for that session only. A parent's `Stop` never sweeps a running background child; the child is swept by its own `SubagentStop`.

A `PreToolUse` alone does not trigger the metrics rollup, since it inserts no session event. The `Stop` that sweeps does.

## The ledger

As shipped in `src/server/db/schema.ts`:

- **Enums:**
  - `code_edit_origin`: `agent_tool`. 08d adds `agent_shell` and `human`; doc 09 adds `tab_completion`.
  - `code_edit_status`: `proposed`, `applied`, `modified`, `rejected`, `failed`.

  Both are twinned by `CodeEditOrigin`/`CodeEditStatus` in `src/lib/enums/harness.ts`.
- **`assessment_code_edit`:**
  - **Links:** `assessment_id` and `worktree_id` (both cascade), `agent_session_id` (set null).
  - **Identity:** `provider`, `origin`, `status`, `client_edit_id`, `tool_use_id`, `prompt_id`, `tool_name`, and `path` (cwd-relative).
  - **Time:** `proposed_at`, `resolved_at`, `created_at`, `updated_at`.
  - **Content:** `before_sha256`, `after_sha256`, `patch`, `proposed_patch`, `patch_truncated`, `lines_added`, `lines_removed`.
  - **Indexes:** unique `(assessment_id, client_edit_id)`; `(assessment_id, path)`; `(agent_session_id, status)`.
- **`worktree_id`** comes from the session's worktree, which is 01's single default worktree until 08d.

## Metrics

`assessment_workbench_metrics` gains nullable `rejected_edit_count` and `modified_edit_count`.
- They are counted from the ledger, grouped by status, across all sessions, sub-agents included.
- They are null unless the harness reported under V6 or later, and 0 (not null) for a V6 run with an empty ledger.
- The metrics panel shows them as "Rejected edits" and "Modified edits".

## Disclosure

V6 is V5 plus:
- **seen:** "every file edit the agent proposed, whether you accepted, changed or rejected it, and the resulting diff, with secrets removed".

`resolve-environment-disclosure-version.ts` maps `OwnHarness → V6`. `HARNESS_COMMITTED_SETTINGS_VERSION` is 3.

V4/V5 repositories already send `PostToolUse` with `tool_response`, but their candidates were never told about per-edit diffs, so they write no ledger rows. They also never register `PreToolUse`.

## Schema changes

- The `code_edit_origin` and `code_edit_status` pgEnums.
- The `assessment_code_edit` table.
- `rejected_edit_count` and `modified_edit_count` on `assessment_workbench_metrics`.

> After editing `src/server/db/schema.ts`, the user runs `bun run db:generate` then `bun run db:migrate`. Never hand-edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts` | two enums, `assessment_code_edit`, two metric columns |
| `src/lib/enums/harness.ts` | `PreToolUse`; `ClaudeEditToolName`, `ClaudeWriteResultType`; `CodeEditOrigin`, `CodeEditStatus` |
| `src/lib/constants/harness.ts` | `PreToolUse` row (async command, edit matcher, V6); `HARNESS_CODE_EDIT_PATCH_MAX_CHARS`; `HARNESS_CODE_EDIT_NAMESPACE`; settings version 3 |
| `src/lib/schemas.ts` | `PreToolUse` member; loose edit-tool input and result schemas |
| `src/lib/types/harness.ts` | `CodeEditUpsert`, `CodeEditState`, `CodeEditChanges` |
| `src/lib/helpers/harness/map-claude-edit-hook.ts` | **new**, pure: hook → ledger upsert |
| `src/lib/helpers/harness/merge-code-edit.ts` | **new**, pure: the merge rule |
| `src/lib/helpers/harness/to-code-edit-status.ts` | **new**: reads a stored status back as the enum |
| `src/lib/helpers/harness/is-sensitive-file-path.ts` | **new**, extracted from `map-claude-hook-event.ts` |
| `src/lib/helpers/common/to-sha256-hex.ts`, `to-uuid-v5.ts` | **new**; the uuidv5 core is extracted from `to-harness-client-event-id.ts` |
| `src/lib/helpers/harness/map-claude-hook-event.ts` | `PreToolUse` maps to nothing; shared sensitive-path check |
| `src/server/services/harness/record-code-edits.ts` | **new**: `recordCodeEdit`, `rejectPendingCodeEdits` |
| `src/server/services/harness/ingest-claude-hook-event.ts` | ledger writes and the turn-end sweep, gated on V6 |
| `src/lib/helpers/workbench/compute-workbench-metrics.ts`, `resolve-workbench-disclosure.ts`, `src/lib/types/workbench.ts`, `src/server/services/workbench/recompute-workbench-metrics.ts`, `upsert-workbench-metrics.ts`, `claim-reasoning-snapshot.ts`, `src/shared-components/workbench-metrics-panel.tsx` | the two metrics |
| `src/lib/enums/assessments.ts`, `src/lib/constants/assessments.ts`, `src/lib/helpers/assessments/resolve-environment-disclosure-version.ts` | V6 |
| `package.json` | `diff` |
| `tests/unit/harness/*`, `tests/unit/workbench/*` | see Verification |

## Verification

1. **Fixtures.** The `claude -p` captures above are in `claude-hook-fixtures.ts`. The interactive captures listed under "Still owed" are still to do.
2. **`bun run check`** passes.
3. **Vitest:**
   - `map-claude-edit-hook.test.ts`:
     - a proposal from `tool_input`;
     - the exact `Edit` patch and both hashes;
     - a proposal and its outcome sharing one id;
     - `modified` keeping the proposal;
     - the fallback without `originalFile`;
     - a `Write` create and overwrite;
     - `NotebookEdit`;
     - a failure;
     - a sub-agent edit;
     - a sensitive path;
     - redaction;
     - the cap and `patch_truncated`;
     - nothing below V6;
     - a path outside `cwd`.
   - `merge-code-edit.test.ts`:
     - each outcome over a proposal;
     - an outcome over a sweep-inferred `rejected`;
     - a late proposal filling only `proposed_at`, or `proposed_patch` on a `modified` row;
     - redelivery as a no-op.
   - `should-ingest-claude-hook-event.test.ts`: `PreToolUse` is dropped at V5 and kept at V6.
   - `compute-workbench-metrics.test.ts`: the two metrics are counted at V6, null below V6 or without the harness, and 0 on an empty ledger.
   - The settings renderers: V5 without `PreToolUse`; V6 with it as an async command on the edit matcher.

   The ledger service and the sweep are DB-bound and are checked by hand.
4. **Manual:**
   - provision a fresh own-harness assessment and confirm V6 at accept;
   - confirm the committed settings carry the async `PreToolUse` command;
   - run a turn that edits two files, rejecting one and modifying the other in the VS Code diff view;
   - confirm the `applied`, `modified` and `rejected` rows, `proposed_patch` on the modified one, and both metric tiles.

## Carried to 08d / 09

- **08d must re-point ledger rows with their sessions.** When 08d moves a session onto a real git worktree, it must move that session's `assessment_code_edit.worktree_id` rows too.
- **Snapshot lines must be redacted the same way.** 08d's added-line subtraction compares snapshot lines against ledger patches, and ledger patches are redacted, so snapshot lines must pass through `redactSecrets` first.
- **Truncated rows under-attribute.** A `patch_truncated` row carries only a prefix of its lines. Doc 09 should treat the rest as unknown, not as human.
- **Truncation of `proposed_patch` is not flagged.** Only `patch` has a truncated flag.
- **Renames have no `previous_path`.** 08d owns renames.
- **Which proposals end up `rejected`:** permission denials and (per 08 §1) auto-mode classifier denials do, and so do cancels. Validation failures never produce a row.
- **A late proposal can stay open.** A `PreToolUse` that lands after its session's sweep, for an edit that never ran, stays `proposed` until that session's next turn end.
- **Notebook diffs are noisy.** `updated_file` is re-serialized JSON, so a one-cell change can diff as a whole-file rewrite. The ledger keeps what is on disk; doc 09 may prefer the cell-level `old_source`/`new_source`.
- **An index for doc 06.** The transcript follow-on that links `tool_use` rows to ledger rows will want an index on `(agent_session_id, tool_use_id)`.
