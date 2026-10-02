# 08 — Cut over from today's tables

Part of [README](README.md). Covers moving from today's capture tables to the layer in 01–03 and 05: what's dropped, what stays, every reader that switches, the migration and the order of work.

**Cut over, no backfill, old data deleted** (decided 2026-10-02). There's no dual-write window. Old rows aren't converted: nothing reads them after the switch, and the data is dev and test data. Every reader switches in the same change that drops its table, so `main` is never half-migrated.

## What's dropped, what stays

### Dropped

| Table / enum | Replaced by |
|---|---|
| `assessment_code_edit`; `code_edit_origin`, `code_edit_status` | L1 `code_change`; `code_change_origin`, `code_change_status` with the same values ([03](03-canonical-model.md#code_change)) |
| `assessment_activity_metrics` | L3 `metric` rows ([05](05-annotations.md#todays-metrics)) |
| `assessment_recording_coverage.unrecorded_prompt_count`, `unrecorded_edit_count` | Frozen metrics `unrecorded_prompt_count`, `unrecorded_edit_count` ([04](04-session-record.md#derived-values)) |
| `assessment_worktree.last_snapshot_at` | Snapshot classification in the projector ([03](03-canonical-model.md#edit-outcome)) |
| `assessment_ai_collaboration_digest` rows | Deleted. The table stays until [eval-chain 07](../eval-chain/07-ai-collaboration-judge.md) drops it ([AI collaboration](#ai-collaboration-until-eval-chain-07)) |
| `ai_collaboration` rows of `assessment_eval_run` (and their `assessment_eval_run_event` rows) | Deleted: their `E:` and `M:` citations point into deleted data. `code` and `engineering_process` runs stay: they cite files, `C:`, `P:` and `T:`, which survive |

### Workbench-only from the cut over

`assessment_session_event`, `assessment_agent_session` and `assessment_agent_message` **stay**, as the workbench's own tables. The workbench's live agent chat, daemon bootstrap, orphaned-session recovery and terminal log all run on them. Dropping them means rewriting the workbench, which is deprioritised ([CLAUDE.md](../../../CLAUDE.md)).

So the cut over:

- stops every **own-harness** path writing them (hooks, snapshots, the extension and CLI batch): those go to L0 ([02](02-raw-capture.md#routes));
- switches every **reader outside the workbench** to L1 and L3 ([Readers](#readers-that-switch));
- leaves the workbench's writers and readers alone: the daemon telemetry route, browser telemetry, sandbox lifecycle events, the chat, the transcript viewer, the terminal log.

Workbench attempts still get a `capture_scope` at accept, but no streams. Outside the workbench they read as "couldn't see" everywhere, and the AI-collaboration eval settles them `not_assessable`. The three tables, their enums and the workbench writers are dropped together when the workbench is removed. That's its own plan.

This amends [02](02-raw-capture.md#whats-deleted) and the [README](README.md#where-todays-tables-go), which listed them as dropped.

### Stays unchanged

- **External inputs** ([02](02-raw-capture.md#external-inputs)): `assessment_recording`, `assessment_recording_segment`, the GitHub mirrors, the simulation call tables.
- **`assessment_recording_coverage`**, minus the two counts. It's the recording's finalize stamp and carries the footage purge state (`footage_deleted_at`), so it stays with the recording subsystem. The projector reads it as part of the recording input and projects `media_coverage` from its window and gaps. This amends the README row that mapped it straight to `media_coverage`.
- `assessment_sandbox`, `assessment_worktree` (bar `last_snapshot_at`).

## Readers that switch

Every reader of the dropped tables, and every reader outside the workbench of the workbench-only ones, from an inventory of `main` on 2026-10-02.

### Ingest

| File | After |
|---|---|
| `server/routes/harness.ts` (`/hooks/claude-code`, `/hooks/claude-code/snapshot`, `/telemetry`) | `appendCaptureEvents` ([02](02-raw-capture.md#ingest)) |
| `ingest-claude-hook-event.ts` | Parse, gate, redact, reply. The mapping half goes |
| `record-code-edits.ts`, `record-snapshot-window.ts`, `ensure-harness-agent-session.ts`, `record-redacted-on-device-notes.ts` | Deleted. Pure helpers move to the projector ([03](03-canonical-model.md#projector-layout)) |
| `ingest-telemetry-batch.ts` | Stays for the workbench daemon route only. The harness route stops calling it. Its `sendActivityMetricsRollup` call is removed |
| `send-activity-metrics-rollup.ts`, `src/app/api/workbench/telemetry/route.ts`'s rollup call | Rollup sends removed; `capture/scope.appended` replaces them for own-harness |
| `load-harness-identity.ts` (`/me`) | Reads `capture_stream` |
| `load-harness-activity.ts` (candidate own-harness card) | Reads `capture_stream.last_event_at` per source |
| `server/middleware/harness-auth.ts` | Resolves the scope ([01](01-scope-and-streams.md#resolving-the-scope-at-ingest)) |

### Metrics and recording

| File | After |
|---|---|
| `recompute-activity-metrics.ts`, `upsert-activity-metrics.ts`, `workers/{workflows,activities}/workbench/rollup-activity-metrics.ts` | Deleted. Live metrics are written by the projector ([05](05-annotations.md#how-they-run)) |
| `load-workbench-disclosure.ts` ("how they worked") | Metrics via `loadScopeMetrics`; prompts from `agent_turn`; sessions from `agent_session` |
| `list-workbench-prompt-views.ts` | `agent_turn` |
| `finalize-assessment-recording.ts`, `count-unrecorded-agent-activity.ts` | Finalize stops counting; the counts are frozen metrics. The helper's rule moves into the metric's feature function |
| Recording card and sheet (`assessment-recording-section.tsx`, `assessment-recording-detail.tsx`) | Unrecorded counts from metrics |
| `purge-assessment-recording-footage.ts`, `list-expired-recording-assessments.ts`, `helpers.ts` (`findRecordingCoverageStamp`), `read-recording-eval-stamp.ts` | Unchanged: the stamp stays |

### Evals

| File | After |
|---|---|
| `resolve-eval-evidence-keys.ts` | Checks `E:` against `agent_turn`, `agent_span`, `human_action`; `S:`, `D:`, `V:`, `R:` against their tables; `M:` removed ([03](03-canonical-model.md#deterministic-ids)) |
| `src/lib/helpers/assessment-evals/to-eval-evidence-key.ts`, `classify-evidence-key.ts`, `verify-evidence-key-citations.ts`, `verify-session-digest-citations.ts` | New key kinds; `M:` removed |
| `helpers.ts`, `list-ai-collaboration-sessions.ts`, `load-ai-collaboration-session-windows.ts`, `load-ai-collaboration-window.ts`, `load-ai-collaboration-inputs.ts` | Ported to L1 ([below](#ai-collaboration-until-eval-chain-07)) |
| `summarize-ai-collaboration-turns.ts`, `summarize-agent-edit-retention.ts` | Their rules are in the projector; the AI-collaboration inputs read L1 rows and metrics |
| `load-engineering-process-inputs.ts`, `code-review/*` | Unchanged: GitHub and the repository only |

### Evidence and UI

| File | After |
|---|---|
| `resolve-assessment-evidence.ts` (detail page snippets, copilot `resolve_evidence`) | Lookups against L1, as above. An `E:` span renders its tool name and target; a turn its prompt |
| `eval-evidence-content.tsx`, `eval-evidence-chip.tsx`, `describe-citation-chip.ts` | New key kinds; the "Agent transcript" snippet becomes a turn or span snippet |
| Org detail page, Working with AI section, candidate person page (`candidate-person-kpi-strip.tsx`, `candidate-working-summary.tsx`, `candidate-current-assessment.tsx`) | Through `loadBusinessAssessmentDashboard`, which reads metrics and L1. "Couldn't see" from a missing metric row, never 0 ([05](05-annotations.md#seen-nothing-vs-couldnt-see)) |
| Candidate assessment page (`assessment-progress.tsx`, `own-harness-tool-card.tsx`) | Through `loadCandidateAssessmentDashboard` and `load-harness-activity.ts` |
| `/org/[orgSlug]/assessments/[assessmentId]/events` (`list-business-session-events.ts`) | Repointed to L0: a raw `capture_event` list per stream. It's the cheapest way to check ingest by hand while verifying this layer |

### Copilot and MCP

Ported in place, same tool names. [07](07-query-api.md) redesigns them later; the cut over only keeps them working.

| Tool | After |
|---|---|
| `get_assessment_overview` | Metrics and L1 counts |
| `list_prompts` | `agent_turn`, `E:` keys |
| `list_agent_sessions` | `agent_session` |
| `get_transcript_window` | A window of turns and spans; keys become `E:`. The input schema changes from an ordinal range to a turn range |
| `list_terminal_commands` | `human_action` terminal commands and agent `Bash` spans, not workbench terminal events |
| `search_activity` | Turn prompts, `human_action` commands, commits |
| `resolve_evidence` | The new resolver |
| `compare` (`compare-copilot-subjects.ts`) | Metrics |

`src/server/services/copilot/helpers.ts` (`loadAssessmentTranscriptWindow`) is replaced. The workspace MCP server picks the tools up unchanged through `build-copilot-tools.ts`.

### AI collaboration until eval-chain 07

Today's AI-collaboration eval digests windows of `assessment_agent_message` and judges the digests. Eval-chain 07 replaces the whole pipeline, but not in this change. Between the two, the eval reads L1:

- **Sessions:** top-level `agent_session` rows with at least one turn.
- **Windows:** a run of consecutive turns, split by the same size budget as today. Rendered from `agent_turn` (prompt, final reply, plan) and its `agent_span` rows (tool calls, permissions, intermediate replies when the transcript stream exists), with their `E:` keys.
- **Inputs:** retention and turn counts from the live metrics and L1 rows.
- **Settle:** the existing settle state is untouched; it moves to the session record with eval-chain PR 3a ([04](04-session-record.md#cutoff)).

`AI_COLLABORATION_PROMPT_VERSION` is bumped, because the window text changes. The digests table keeps its schema until 07 deletes it.

## The migration

One generated migration, from `schema.ts` alone. It needs no hand fix:

- **New types and tables** (01, 02, 03, 05): `capture_scope`, `capture_stream`, `capture_event`, the eight L1 tables, `capture_annotation`, `capture_annotation_run`, and every new pgEnum. All are new types, so their values can be used in the same migration; the Postgres rule against using a value added by `ADD VALUE` in the same transaction doesn't apply.
- **Drops:** `assessment_code_edit`, `assessment_activity_metrics`, `code_edit_origin`, `code_edit_status`, the two coverage columns, `last_snapshot_at`. Drizzle orders `DROP TABLE` before `DROP TYPE`.
- **No enum value renames or removals on kept types.** The workbench-only tables keep their enums as they are, including the harness kinds nothing writes any more. Removing values from a kept enum means drizzle-kit's drop-and-recreate, which fails on existing rows and had to be hand-fixed in [migration 0090](../eval-chain/01-eval-catalog-changes.md); it waits for the workbench's removal.

**The rename prompt.** `code_change_origin` and `code_change_status` replace `code_edit_*` with identical values, and `code_change` appears as `assessment_code_edit` disappears. drizzle-kit will ask whether each is a rename. Answer **create** for all of them: a rename would keep old rows' shape, and the cut over wants them gone. The prompt is an arrow-key menu, so generating it non-interactively needs driving the menu under `expect`, as earlier renames did. Read the SQL before it's pushed.

**`session_record`** ([04](04-session-record.md#storage)) is not in this migration. It ships with the record, after the foundation.

## Deleting the old data

Rows in the workbench-only tables and the AI-collaboration runs aren't dropped by the migration. A one-off script, `scripts/db/purge-pre-capture-data.ts`, run by the user after the migration:

1. deletes every row of `assessment_session_event`, `assessment_agent_message` and `assessment_agent_session`;
2. deletes the `ai_collaboration` rows of `assessment_eval_run` (cascading their events) and every `assessment_ai_collaboration_digest` row;
3. inserts a `capture_scope` for every accepted assessment that has none, copying its fields as the accept service does ([01](01-scope-and-streams.md#when-a-scope-is-created)), with `ended_at` from `submitted_at`/`closed_at`.

Step 3 is what makes in-flight attempts keep working: without a scope, their next hook is rejected as unauthorised. Submitted assessments get one too, so every reader can assume an accepted assessment has a scope. Their L1 is empty, and re-running their evals settles AI collaboration `not_assessable`.

The script is idempotent: a second run deletes nothing new and inserts no scopes. It's a script rather than SQL in the migration because migrations are generated, never hand-written.

## Order of work

1. **Foundation PR** (01, 02, 03, 05's storage and live rule features, this doc). Schema, ingest, projector, live metrics, every reader in [Readers that switch](#readers-that-switch), the AI-collaboration port, the purge script. One PR, because a reader left on a dropped table breaks the build.
2. **Session record PR** (04), with eval-chain PR 3a rebased onto it.
3. **Transcript PR** ([10](10-claude-code-transcript.md)), whenever it's ready.
4. **Model labels** (05's `capture_annotation_run`, `prompt_intent`) with eval-chain PR 7.

If the foundation PR is too large to review, it splits along the layers (scope and L0, then L1 and readers), but only the last of the split may drop tables.

## Deploying

- **`db:generate` pushes the migration and `schema.ts` to `origin/main`** through `scripts/db/migration-sync.ts`. From then on, `main` has the new schema and the old code, and typecheck on `main` fails until the PR merges. Generate right before merging, from a branch rebased onto the latest `main`, and merge straight after. A stale `schema.ts` is how migration 0037 reverted a merged schema.
- **`db:migrate` re-checks out the migrations from `main`** before applying, so nothing is fixed locally.
- **Deploy with no AI-collaboration run in flight.** A run that loaded inputs from the old tables before the deploy and reads them after fails. A manager re-run settles it.
- **Old clients keep working.** Candidate repositories keep their committed settings and hook URLs; the routes don't change. The CLI's `/telemetry` posts are accepted until it's retired ([01](01-scope-and-streams.md#open-questions)).
- Queued `assessment/activity-metrics.rollup` events for the deleted function are dropped by Inngest. Nothing waits on them.

## What the user runs

After the foundation PR is approved:

1. `bun run db:generate`. Answer **create** at each rename prompt, then check the SQL.
2. Merge the PR.
3. `bun run db:migrate`.
4. `bun scripts/db/purge-pre-capture-data.ts`.
5. Rebuild nothing: the E2B templates and the extension are unaffected.

## Files

| File | Change |
|---|---|
| `src/server/db/schema.ts` | Everything in [The migration](#the-migration) |
| `src/server/db/types.ts` | Drop `AssessmentActivityMetrics`; add L1 row types' Drizzle counterparts |
| `src/lib/enums/harness.ts` | `CodeEditOrigin`, `CodeEditStatus` → `CodeChangeOrigin`, `CodeChangeStatus` in `src/lib/enums/capture.ts` |
| `scripts/db/purge-pre-capture-data.ts` | **new** |
| Every file in [Readers that switch](#readers-that-switch) | As listed |
| `tests/unit/harness/ingest-claude-hook-event.test.ts`, `tests/unit/assessment-evals/resolve-eval-evidence-keys.test.ts`, `tests/unit/assessment-recordings/finalize-assessment-recording.test.ts` | Rewritten against L0 and L1 |
| `tests/unit/workbench/*` | Unchanged |

## Done when

- `grep` finds no reference to `assessmentCodeEdit`, `assessmentActivityMetrics`, `codeEditOriginEnum` or `codeEditStatusEnum`.
- Outside `src/server/services/workbench/`, the workbench routes and the workbench pages, `grep` finds no reference to `assessmentSessionEvent`, `assessmentAgentSession` or `assessmentAgentMessage`.
- `bun run check` passes.
- On the dev stack, after the purge: an own-harness attempt with committed settings fills L0, L1 and live metrics; the detail page, the person page, the candidate page and the copilot tools show it; AI collaboration completes on it; a workbench attempt's chat still works and its evals settle `not_assessable`.
- The purge script, run twice, changes nothing the second time.

## Open questions

1. **Workbench tables.** This doc keeps three tables alive for a deprioritised feature. The alternative is to remove the workbench in the same change, dropping them and its routes, daemon telemetry and pages. That's a larger PR but leaves one capture model. Recommendation: keep them now; remove the workbench in its own plan.
2. **AI collaboration in between.** The port above is throwaway once eval-chain 07 lands. The alternative is to pause the eval (settle `not_assessable` with a "being rebuilt" reason) from the cut over until 07. Recommendation: port, so the product keeps an AI-collaboration result for demos.
