# 08c — Committed capture: per-edit AI diffs

## Context

This is the third PR of [08](08-committed-claude-capture.md). **Goal:** an exact before/after for every file the agent edits, inside the session, with nothing installed. The PR ships:
- the `assessment_code_edit` ledger, with its origin and status enums;
- the `PreToolUse` registration on edit tools;
- the mapper and service that turn `PreToolUse`/`PostToolUse`/`PostToolUseFailure`/`Stop` into ledger rows with a proposal, an exact patch and a resolution.

The ledger is the substrate for doc 09's commit attribution.

What it does **not** ship:
- **Shell-driven and hand edits.** These are the `agent_shell` and `human` origins, added by [08d](08d-working-tree-snapshots.md) from working-tree snapshots. This PR ships `code_edit_origin` with `agent_tool` only.
- **Presentation.** The recruiter transcript viewer linking each `tool_use` row to its ledger row is a doc-06 follow-on.
- **Tab completions.** The `tab_completion` origin is doc [09](09-cursor-hooks-and-attribution.md).

08b and 08c can ship in either order after 08a. If 08c ships first, sub-agent edits land on the parent session until 08b routes `agent_id`.

## Depends on

- **[08a](08a-committed-settings-provisioning.md):** the committed file, `HARNESS_CLAUDE_HOOK_EVENTS`, `HARNESS_COMMITTED_SETTINGS_VERSION` and `isOwnHarnessDisclosureVersion`.
- **02:** `PostToolUse`/`PostToolUseFailure`/`Stop` mapping, and the one transaction per hook in `ingest-claude-hook-event.ts`.
- **Existing:**
  - `assessment_worktree`, `assessment_agent_session` and `agentProviderEnum` in `src/server/db/schema.ts`;
  - `HARNESS_SENSITIVE_FILE_PATTERNS` in `src/lib/constants/harness.ts`;
  - `redactSecrets` in `src/lib/helpers/workbench/redact-secrets.ts`.

## Reconciliation with what shipped (read before coding)

- **The `diff` package is not a dependency.** The repo has `@codemirror/merge` for the workbench diff view, but no patch library. The `tool_input` fallback below needs `createTwoFilesPatch`, so run `bun add diff`, and check its bundled types before adding `@types/diff`.
- **The existing diff component** is the workbench diff panel: `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/components/diff-file-view.tsx`, which is fed by `reduce-workbench-diff.ts`. It lives under the workbench route group. The doc-06 follow-on that renders ledger patches for recruiters will need to lift it into `src/shared-components/`.
- **`CodeEditOrigin` and `CodeEditStatus` do not exist.** They go in `src/lib/enums/harness.ts`, twinned with the new pgEnums in the same change.

---

## Per-edit AI diffs

Two hook moments give the before/after:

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
- **`Stop` or `SubagentStop`** for the turn turns every still-`proposed` row of that session into `rejected`. A permission denial or a cancel fires no `PostToolUse*` (08 §1), so a proposal that never resolved was declined or interrupted.

**What this gives:**
- **Snapshots around each edit**, without a `PreToolUse` file read: `originalFile` *is* the before-snapshot, and the patched result is the after-snapshot.
- **The candidate's review behavior:** acceptance, modification and rejection rates. This PR adds `rejectedEditCount` to the rollup; 08b left it out because nothing could feed it.
- **The substrate for commit attribution** in doc 09.

`PreToolUse` exists here for the rejected and modified signals, not for the before-snapshot.

**Fallbacks:**
- **`tool_response` without `structuredPatch`/`originalFile`:** the patch is computed from `tool_input` with the `diff` package (`createTwoFilesPatch` on `old_string`→`new_string`). It has no line numbers and its hashes are null. It is still usable for line-content attribution.
- **A `Write` with no `originalFile`:** recorded as a create with the full content as added lines.

**Storage.** Full file contents are never stored. Each row keeps:
- the patch: a unified diff, capped at `HARNESS_CODE_EDIT_PATCH_MAX_CHARS = 262_144`, with a `patch_truncated` flag;
- the sha256 of the before and after contents;
- the added and removed line counts.

Redaction (`redactSecrets`) runs on the patch text. A path matching `HARNESS_SENSITIVE_FILE_PATTERNS` keeps its row and counts but drops its patch.

## The ledger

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
- A pure helper, `src/lib/helpers/harness/map-claude-edit-hook.ts`, turns a `PreToolUse`/`PostToolUse` payload into a `CodeEditUpsert`. The doc-02 mapper contract gains a `codeEdits` field, which doc 09's Cursor mapper also returns.
- `src/server/services/harness/record-code-edits.ts` upserts inside the same transaction as the hook's session events. Two rules apply:
  - `MultiEdit` is one row per file, since its edits all target one file.
  - The status transition is guarded: `proposed → applied|modified|failed|rejected`, never backwards. A late `PreToolUse` after its `PostToolUse` therefore cannot regress a row.
- **Version gating.** Ledger rows are written only for assessments whose `disclosureVersion` is V6 or later ([08 §6](08-committed-claude-capture.md#6-disclosure-versioning)). V4/V5 repositories already send `PostToolUse` with `tool_response`, but their candidates were not told about per-edit diffs.

**Latency.** `PreToolUse` on edit tools adds one synchronous RTT before each edit.
- It is bounded by the 3 s timeout, and a timed-out `PreToolUse` does not block the tool.
- The fixture step measures it against a tunneled Hono. It must stay under 300 ms p95.
- If it doesn't, the matcher is dropped and `rejected` falls back to "a `PermissionRequest` with no following `PostToolUse`". That fallback needs 08b's `PermissionRequest` registration.

`HARNESS_CLAUDE_HOOK_EVENTS` gains the `PreToolUse` row, tagged V6. `HARNESS_COMMITTED_SETTINGS_VERSION` is bumped.

## Disclosure

V6 is the previous version plus:
- **seen:** "every file edit the agent proposed, whether you accepted, changed or rejected it, and the resulting diff".

`resolve-environment-disclosure-version.ts` maps `OwnHarness → V6`, and `isOwnHarnessDisclosureVersion` includes V6. If 08c ships before 08b, it takes V5 and 08b takes V6. Either way, the version numbers follow merge order.

## Schema changes

- The `code_edit_origin` pgEnum (`agent_tool`) and the `code_edit_status` pgEnum, twinned by `CodeEditOrigin`/`CodeEditStatus` in `src/lib/enums/harness.ts`.
- The `assessment_code_edit` table above.

> After editing `src/server/db/schema.ts`, the user runs `bun run db:generate` then `bun run db:migrate`. Never hand-edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts`, `src/server/db/types.ts` | two enums, `assessment_code_edit`, row type |
| `src/lib/enums/harness.ts` | `CodeEditOrigin`, `CodeEditStatus` |
| `src/lib/constants/harness.ts` | `PreToolUse` row in `HARNESS_CLAUDE_HOOK_EVENTS`; `HARNESS_CODE_EDIT_PATCH_MAX_CHARS`; settings version bump |
| `src/lib/schemas.ts` | `PreToolUse` member; typed `tool_response` fields for edit tools (`.loose()`) |
| `src/lib/helpers/harness/map-claude-edit-hook.ts` | **new**, pure |
| `src/server/services/harness/record-code-edits.ts` | **new** |
| `src/server/services/harness/ingest-claude-hook-event.ts` | edit ledger writes; `rejected` sweep on `Stop`/`SubagentStop`; version gating |
| `server/lib/helpers/harness/render-committed-claude-settings.ts` | V6 hook set |
| `src/lib/enums/assessments.ts`, `src/lib/constants/assessments.ts`, `src/lib/helpers/assessments/resolve-environment-disclosure-version.ts`, `is-own-harness-disclosure-version.ts` | V6 |
| `package.json` | `diff` |
| `tests/unit/harness/*` | see Verification |

## Verification

1. **Fixtures.** Capture these with the current Claude Code version, in an interactive terminal, `claude -p` and an Agent SDK session:
   - an `Edit`, a `MultiEdit`, a `Write` create and a `Write` overwrite;
   - a `NotebookEdit`;
   - a rejected edit and a modified edit;
   - a failing edit.

   **Record whether `tool_response` for `Edit`/`Write` carries `originalFile`, `structuredPatch` and `userModified`.** The design above depends on the answer. Measure the `PreToolUse` p95 through a tunnel.
2. **`bun run check`** passes.
3. **Vitest:**
   - the edit-ledger transitions, including an out-of-order `PreToolUse` after its `PostToolUse` and `rejected` on `Stop`;
   - the patch built from `structuredPatch` and from the `tool_input` fallback;
   - a sensitive path keeping its counts but dropping its patch;
   - the patch cap and the `patch_truncated` flag;
   - no ledger rows for a pre-V6 assessment.
4. **Manual:** run a turn that edits two files. Reject one edit and modify another. Confirm the `applied`, `modified` and `rejected` ledger rows and the V6 disclosure at accept.

## Open questions carried to 08d / 09

- Does `PreToolUse` on edit tools stay under the 300 ms p95 budget through a tunnel, or does `rejected` fall back to `PermissionRequest` correlation?
