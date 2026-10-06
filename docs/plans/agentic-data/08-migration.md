# 08 — Cut over from today's tables

Part of [README](README.md). Covers moving from today's capture tables to the whole layer, 01–07 and 10: what's dropped, what stays, every reader that switches, the migration and how the one PR is built.

**Cut over, no backfill, old data deleted** (decided 2026-10-02). There's no dual-write window. Old rows aren't converted: nothing reads them after the switch, and the data is dev and test data. Every reader switches in the same change that drops its table, so `main` is never half-migrated.

**Superseded by [pr-plan](pr-plan.md):** the series ships as six stacked PRs. Today's tables are written beside L0 until PR 6, which is this doc's cut over; its build doc, [pr6](pr6-cut-over.md), wins where they differ (workbench removed, live rule rows dropped, lineage moved to eval-chain PR 3, purge before migrate). The two paragraphs below describe PR 6. The purge script lives in `scripts/ops/`, and its step 3 ships early as PR 1's scope backfill.

**One cut over, everything at once** (decided 2026-10-02). The product is still in testing and downtime doesn't matter, so nothing is bridged: no reader is ported to keep working until a later doc replaces it. Every doc in the series except [09](09-analytics-export.md), which has no code, ships in one PR. The AI-collaboration eval is [paused](#ai-collaboration-paused-until-eval-chain-07) rather than ported, and the copilot gets [07](07-query-api.md)'s tools directly.

## What's dropped, what stays

### Dropped

| Table / enum | Replaced by |
|---|---|
| `assessment_code_edit`; `code_edit_origin`, `code_edit_status` | L1 `code_change`; `code_change_origin`, `code_change_status` with the same values ([03](03-canonical-model.md#code_change)) |
| `assessment_activity_metrics` | L3 `metric` rows ([05](05-annotations.md#todays-metrics)) |
| `assessment_recording_coverage.unrecorded_prompt_count`, `unrecorded_edit_count` | Frozen metrics `unrecorded_prompt_count`, `unrecorded_edit_count` ([04](04-session-record.md#derived-values)) |
| `assessment_worktree.last_snapshot_at` | Snapshot attribution in the projector ([03](03-canonical-model.md#snapshot-attribution)) |
| `assessment_ai_collaboration_digest` | Dropped now, not by [eval-chain 07](../eval-chain/07-ai-collaboration-judge.md): the digest pipeline is deleted with the [pause](#ai-collaboration-paused-until-eval-chain-07), so nothing writes it |
| `ai_collaboration` rows of `assessment_eval_run` (and their `assessment_eval_run_event` rows) | Deleted: their `E:` and `M:` citations point into deleted data. `code` and `engineering_process` runs stay: they cite files, `C:`, `P:` and `T:`, which survive |

### Removed with the workbench

**Superseded 2026-10-05:** this section kept `assessment_session_event`, `assessment_agent_session` and `assessment_agent_message` as the workbench's own tables. [PR 6](pr6-cut-over.md#decisions) removes the in-attempt workbench instead, so they drop with the cut over. Dropped with them:

- `candidate_agent_credential` and `assessment_worktree`;
- their enums;
- `assessment_sandbox.purpose`, since every sandbox left is a follow-up box;
- the `workbench` value of `assessment_environment`.

The follow-up sandbox, its daemon pty/fs/git channels and its final diff stay. [pr6, Checkpoint 3](pr6-cut-over.md#checkpoint-3--workbench-removed) has the file list.

### Stays unchanged

- **External inputs** ([02](02-raw-capture.md#external-inputs)): `assessment_recording`, `assessment_recording_segment`, the GitHub mirrors, the simulation call tables.
- **`assessment_recording_coverage`**, minus the two counts. It's the recording's finalize stamp and carries the footage purge state (`footage_deleted_at`), so it stays with the recording subsystem. The projector reads it as part of the recording input and projects `media_coverage` from its window and gaps. This amends the README row that mapped it straight to `media_coverage`.
- `assessment_sandbox`, minus `purpose` ([PR 6](pr6-cut-over.md#schema-and-enums)). `assessment_worktree` is dropped with the workbench.

## Readers that switch

Every reader of the dropped tables, and every reader outside the workbench of the workbench-only ones, from an inventory of `main` on 2026-10-02.

### Ingest

| File | After |
|---|---|
| `server/routes/harness.ts` (`/hooks/claude-code`, `/hooks/claude-code/snapshot`, `/telemetry`) | `appendCaptureEvents` ([02](02-raw-capture.md#ingest)) |
| `ingest-claude-hook-event.ts` | Parse, gate, redact, reply. The mapping half goes |
| `record-code-edits.ts`, `record-snapshot-window.ts`, `ensure-harness-agent-session.ts`, `record-redacted-on-device-notes.ts` | Deleted. Pure helpers move to the projector ([03](03-canonical-model.md#projector-layout)) |
| `ingest-telemetry-batch.ts` | Deleted with the workbench ([PR 6](pr6-cut-over.md#31-server-and-services)). The harness route already stopped calling it |
| `send-activity-metrics-rollup.ts`, `src/app/api/workbench/telemetry/route.ts`'s rollup call | Rollup sends removed; `capture/scope.appended` replaces them for own-harness |
| `load-harness-identity.ts` (`/me`) | Reads `agent_turn` and `code_change`; `worktreeId` becomes the scope id, so the response shape stays ([PR 6, 1.3](pr6-cut-over.md#13-harness-identity-and-activity)) |
| `load-harness-activity.ts` (candidate own-harness card) | Reads `capture_stream.last_event_at` per source |
| `server/middleware/harness-auth.ts` | Resolves the scope ([01](01-scope-and-streams.md#resolving-the-scope-at-ingest)) |

### Metrics and recording

| File | After |
|---|---|
| `recompute-activity-metrics.ts`, `upsert-activity-metrics.ts`, `workers/{workflows,activities}/workbench/rollup-activity-metrics.ts` | Deleted. Metrics are frozen on the session record; PR 6 drops the projector's live rows ([05](05-annotations.md#how-they-run)) |
| `load-workbench-disclosure.ts` ("how they worked") | Replaced by `loadWorkingWithAi`: frozen metrics via `loadRecordMetrics`, prompts from the record's turns, live L1 counts before submission ([PR 6, 1.1](pr6-cut-over.md#11-the-working-with-ai-loader)) |
| `list-workbench-prompt-views.ts` | `agent_turn` |
| `finalize-assessment-recording.ts`, `count-unrecorded-agent-activity.ts` | Finalize stops counting; the counts are frozen metrics. The helper's rule moves into the metric's feature function |
| Recording card and sheet (`assessment-recording-section.tsx`, `assessment-recording-detail.tsx`) | Unrecorded counts from metrics |
| `purge-assessment-recording-footage.ts`, `list-expired-recording-assessments.ts`, `helpers.ts` (`findRecordingCoverageStamp`), `read-recording-eval-stamp.ts` | Unchanged: the stamp stays |

### Evals

| File | After |
|---|---|
| `resolve-eval-evidence-keys.ts` | PR 6: `C:`, `P:` and `T:` only, since no judge cites capture keys yet. Eval-chain PR 3: checks keys against the run's pinned session record through `resolveEvidence` ([06](06-insight-lineage.md#citations-resolve-against-the-record)) |
| `src/lib/helpers/assessment-evals/to-eval-evidence-key.ts`, `classify-evidence-key.ts`, `verify-evidence-key-citations.ts` | New key kinds; `M:` removed |
| The AI-collaboration digest pipeline, including `verify-session-digest-citations.ts` | Deleted ([below](#ai-collaboration-paused-until-eval-chain-07)) |
| `summarize-ai-collaboration-turns.ts`, `summarize-agent-edit-retention.ts` | Deleted. Their rules are in the projector and the metric feature functions |
| `load-engineering-process-inputs.ts`, `code-review/*` | Unchanged: GitHub and the repository only |

### Evidence and UI

| File | After |
|---|---|
| `resolve-assessment-evidence.ts` (detail page snippets, copilot `resolve_evidence`) | PR 6 trims it to GitHub keys as `resolveGithubEvidence`, behind `resolveEvidence`'s `Github` arm. Record-first resolution lands with eval-chain PR 3 ([06](06-insight-lineage.md)) |
| `eval-evidence-content.tsx`, `eval-evidence-chip.tsx`, `describe-citation-chip.ts` | New key kinds; the "Agent transcript" snippet becomes a turn or span snippet |
| Org detail page, Working with AI section, candidate person page (`candidate-person-kpi-strip.tsx`, `candidate-working-summary.tsx`, `candidate-current-assessment.tsx`) | Through `loadBusinessAssessmentDashboard`, which reads metrics and L1. "Couldn't see" from a missing metric row, never 0 ([05](05-annotations.md#seen-nothing-vs-couldnt-see)) |
| Candidate assessment page (`assessment-progress.tsx`, `own-harness-tool-card.tsx`) | Through `loadCandidateAssessmentDashboard` and `load-harness-activity.ts` |
| `/org/[orgSlug]/assessments/[assessmentId]/events` (`list-business-session-events.ts`) | Repointed to L0: a raw `capture_event` list per stream. It's the cheapest way to check ingest by hand while verifying this layer |

### Copilot and MCP

Replaced by [07](07-query-api.md#copilot-tools)'s tools in this change: `list_turns`, `get_window`, `list_changes`, and `get_assessment_overview`, `list_agent_sessions`, `search_activity` and `resolve_evidence` over the attempt's newest ready session record, once it's submitted. `list_prompts`, `get_transcript_window` and `list_terminal_commands` are retired. `compare` (`compare-copilot-subjects.ts`) reads metrics.

`src/server/services/copilot/helpers.ts` (`loadAssessmentTranscriptWindow`) is deleted. The workspace MCP server picks the tools up unchanged through `build-copilot-tools.ts`.

### Model labels

`prompt_intent` ([05](05-annotations.md#prompt_intent)) ships here, labelled after each session record is built. Its first reader is the copilot's `list_turns` intent filter. Approach (eval-chain 11) reads it when it lands.

### AI collaboration paused until eval-chain 07

Today's AI-collaboration eval digests windows of `assessment_agent_message` and judges the digests. Eval-chain 07 replaces the whole pipeline with a judge over the session record. Rather than port the digests to L1 for the time between, the eval is paused (decided 2026-10-02):

- The `ai_collaboration` workflow keeps its trigger and settles every run `not_assessable` with a new TS-only `AssessmentEvalSettleReason`, `BeingRebuilt` ("AI collaboration is being rebuilt"). The answer board shows that line; nothing else changes in the UI.
- The digest pipeline is deleted now: every step, service and helper in eval-chain 07's [Removed](../eval-chain/07-ai-collaboration-judge.md) list, and `assessment_ai_collaboration_digest`. Eval-chain 07 then only adds.
- `code` and `engineering_process` run as today.

## The migration

One generated migration, from `schema.ts` alone. It needs no hand fix:

- **New types and tables** (01–05): `capture_scope`, `capture_stream`, `capture_event`, the seven L1 tables, `session_record`, `capture_annotation`, `capture_annotation_run`, and every new pgEnum. All are new types, so their values can be used in the same migration; the Postgres rule against using a value added by `ADD VALUE` in the same transaction doesn't apply.
- ~~**Lineage** (06)~~: moved to eval-chain PR 3 ([pr6](pr6-cut-over.md#decisions)).
- **Drops:** `assessment_code_edit`, `assessment_activity_metrics`, `assessment_ai_collaboration_digest`, `code_edit_origin`, `code_edit_status`, the two coverage columns, `last_snapshot_at`, and any enum only the digest table used. Drizzle orders `DROP TABLE` before `DROP TYPE`.
- ~~**No enum value removals on kept types.**~~ Superseded: PR 6 removes the workbench, so `assessment_environment` loses `workbench` and `sandbox_termination_reason` loses `assessment_frozen` and `assessment_closed`. drizzle-kit's drop-and-recreate fails on rows still holding a removed value, which is why the purge now runs **before** the migration ([pr6, Migration](pr6-cut-over.md#migration)).

**The rename prompt.** Moot as built: `code_change` and its enums shipped in PR 2, so PR 6's migration creates nothing and drizzle-kit has nothing to pair. The original note: `code_change_origin` and `code_change_status` replace `code_edit_*` with identical values, and `code_change` appears as `assessment_code_edit` disappears. drizzle-kit will ask whether each is a rename. Answer **create** for all of them: a rename would keep old rows' shape, and the cut over wants them gone. The prompt is an arrow-key menu, so generating it non-interactively needs driving the menu under `expect`, as earlier renames did. Read the SQL before it's pushed.

## Deleting the old data

**Superseded by [pr6, 4.4](pr6-cut-over.md#44-the-purge-script):** the script lives at `scripts/ops/purge-pre-capture-data.ts` and runs **before** `db:migrate`. It kills and deletes work sandboxes, deletes live annotation rows, AI-collaboration runs and workbench attempts, and switches workbench roles to own-harness. Step 3 below shipped as PR 1's backfill. The original plan, a script run after the migration:

1. deletes every row of `assessment_session_event`, `assessment_agent_message` and `assessment_agent_session`;
2. deletes the `ai_collaboration` rows of `assessment_eval_run`, cascading their events (the digest table is already dropped);
3. inserts a `capture_scope` for every accepted assessment that has none, copying its fields as the accept service does ([01](01-scope-and-streams.md#when-a-scope-is-created)), with `ended_at` from `submitted_at`/`closed_at`.

Step 3 is what makes in-flight attempts keep working: without a scope, their next hook is rejected as unauthorised. Submitted assessments get one too, so every reader can assume an accepted assessment has a scope. Their L1 is empty.

The script is idempotent: a second run deletes nothing new and inserts no scopes. It's a script rather than SQL in the migration because migrations are generated, never hand-written.

## Building it

Superseded by [pr-plan](pr-plan.md), which merges after each step below instead of building them all on one branch. The steps and checks still hold.

One PR, built in layer order on one branch. Each step is checked on real sessions before the next is built on it, so a wrong eval at the end has one place to look, not four:

1. **Scope and L0** (01, 02). Check: an own-harness attempt fills `capture_event`, visible on the repointed events page.
2. **L1 and live metrics** (03, 05's rule features). Check: the L1 rows match what happened in the session, by hand, on two or three attempts.
3. **Transcript** ([10](10-claude-code-transcript.md)). Check: token totals and intermediate replies appear on L1 with the stream present, and stay null without it.
4. **Session record and frozen metrics** (04). Check: the record matches L1, and its `sources` counts match the streams.
5. **Model labels and lineage** (05's `prompt_intent`, 06). Check: a record gets a labelling run; an eval run pins its inputs.
6. **Query API and readers** (07, every row in [Readers that switch](#readers-that-switch)). Check: the [Done when](#done-when) list.

A projector bug found at step 4 or later is cheap: fix it, bump the version, and replay ([03](03-canonical-model.md#versioning-and-replay)).

## Deploying

Downtime is fine, so there's no ordering to manage:

- **`db:generate` pushes the migration and `schema.ts` to `origin/main`** through `scripts/db/migration-sync.ts`, after which typecheck on `main` fails until the PR merges. Generate from a branch rebased onto the latest `main`, right before merging. A stale `schema.ts` is how migration 0037 reverted a merged schema.
- **`db:migrate` re-checks out the migrations from `main`** before applying, so nothing is fixed locally.
- **Stop the stack while migrating.** In-flight Inngest runs that fail across the deploy are re-run by hand.
- **Old clients keep working.** Candidate repositories keep their committed settings and hook URLs; the routes don't change. The CLI's `/telemetry` posts are accepted until it's retired ([01](01-scope-and-streams.md#open-questions)).
- Queued `assessment/activity-metrics.rollup` events for the deleted function are dropped by Inngest.

## What the user runs

After the PR is approved:

Superseded by [pr6, After merge](pr6-cut-over.md#after-merge): purge before migrate, and rebuild the E2B daemon template. The original list:

1. `bun run db:generate`. Answer **create** at each rename prompt, then check the SQL.
2. Merge the PR.
3. `bun run db:migrate`.
4. `bun scripts/db/purge-pre-capture-data.ts`.
5. Rebuild nothing: the E2B templates and the extension are unaffected. Only repositories provisioned after the cut over upload transcripts, because the committed settings version is bumped ([10](10-claude-code-transcript.md)); test on a freshly issued assessment.

## Files

| File | Change |
|---|---|
| `src/server/db/schema.ts` | Everything in [The migration](#the-migration) |
| `src/server/db/types.ts` | Drop `AssessmentActivityMetrics`; add L1 row types' Drizzle counterparts |
| `src/lib/enums/harness.ts` | `CodeEditOrigin`, `CodeEditStatus` → `CodeChangeOrigin`, `CodeChangeStatus` in `src/lib/enums/capture.ts` |
| `scripts/db/purge-pre-capture-data.ts` | **new** |
| Every file in [Readers that switch](#readers-that-switch) | As listed |
| The files in 01–07 and 10 | As listed in each doc |
| `src/lib/enums/assessment-evals.ts` | `AssessmentEvalSettleReason.BeingRebuilt`; `AssessmentEvalRunEventKind` with `InputsPinned` ([06](06-insight-lineage.md#files)) |
| `workers/workflows/assessment-evals/evaluate-ai-collaboration.ts` | Settles `BeingRebuilt`; digest steps deleted |
| `tests/unit/harness/ingest-claude-hook-event.test.ts`, `tests/unit/assessment-evals/resolve-eval-evidence-keys.test.ts`, `tests/unit/assessment-recordings/finalize-assessment-recording.test.ts` | Rewritten against L0 and L1 |
| `tests/unit/workbench/*` | Unchanged |

## Done when

- `grep` finds no reference to `assessmentCodeEdit`, `assessmentActivityMetrics`, `codeEditOriginEnum` or `codeEditStatusEnum`.
- `grep` finds no reference to `assessmentSessionEvent`, `assessmentAgentSession` or `assessmentAgentMessage` anywhere (PR 6 removes the workbench).
- `bun run check` passes.
- On the dev stack, after the purge: an own-harness attempt with committed settings fills L0, L1 and live metrics; submitting it builds a session record, frozen metrics and a `prompt_intent` run; the detail page, the person page, the candidate page and the copilot's new tools show it; AI collaboration settles `BeingRebuilt`; code and engineering process complete as before; a follow-up still opens.
- Every doc's own Done when list holds, except 09's.
- The purge script, run twice, changes nothing the second time.

## Open questions

1. ~~**Workbench tables.** This doc keeps three tables alive for a deprioritised feature. The alternative is to remove the workbench in the same change, dropping them and its routes, daemon telemetry and pages. That's a larger PR but leaves one capture model. Recommendation: keep them now; remove the workbench in its own plan.~~ **Decided 2026-10-05: remove the in-attempt workbench in PR 6**, keeping the follow-up sandbox ([pr6](pr6-cut-over.md#decisions)).
