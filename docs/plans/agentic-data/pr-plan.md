# PR plan

Part of [README](README.md). Shows how docs 01–08 and 10 ship as six PRs instead of the single cut over that [08](08-migration.md#building-it) describes. [09](09-analytics-export.md) contains no code.

The area docs hold the detail: file lists, schemas, rules. This doc says what each PR takes from them, what state the product is in once it merges, and how to check it. When this doc and an area doc disagree on **scope** or **order**, this doc wins. On **design**, the area doc wins.

## Overview

| # | PR | Docs | Migration | Needs |
|---|---|---|---|---|
| 1 | Scope + raw capture (L0) | [01](01-scope-and-streams.md); [02](02-raw-capture.md) for hooks and snapshots; CLI deletion. Build doc: [pr1](pr1-scope-and-raw-capture.md) | Generated, additive | — |
| 2 | Canonical model + live metrics | [03](03-canonical-model.md) for hooks, snapshots and the external inputs; [05](05-annotations.md)'s rule features, live; `capture/scope.appended` and the projector | Generated, additive | 1 |
| 3 | Transcript + editor extension | [10](10-claude-code-transcript.md); the extension's L0 mapping and its L1 projection; V9/V10 disclose both | Generated, `ADD VALUE` on PR 1's enums | 2 |
| 4 | Session record + frozen metrics + `prompt_intent` | [04](04-session-record.md); [05](05-annotations.md)'s model labels | Generated | 3 |
| 5 | Query API + copilot tools | [07](07-query-api.md) | None expected | 4 |
| 6 | Cut over | [08](08-migration.md): every reader switches, [06](06-insight-lineage.md) lineage, the AI-collaboration pause, drops, the purge | Generated; answer **create** at every rename prompt | 5 |

```text
1 ──► 2 ──► 3 ──► 4 ──► 5 ──► 6
```

The chain is linear. Each PR builds a layer on top of the one before, and each layer is checked on real sessions before anything is built on it. That is [08](08-migration.md#building-it)'s build order, with a merge between steps.

Every PR with a migration: the agent edits `schema.ts` only. You run `db:generate`, merge, then `db:migrate`.

## Before you start

- **Dual-write until PR 6.** PRs 1–5 add the new layers *beside* today's tables. The hook and snapshot routes write L0 and also keep running today's mapping (`ingestClaudeHookEvent`, `recordSnapshotWindow`). Every existing reader, metric, eval and page keeps working unchanged. This replaces 08's "no dual-write window". Two reasons:
  - `main` stays shippable between PRs.
  - PR 2's projector can be diffed against the old mapped rows (`assessment_session_event`, `assessment_code_edit`, the rollup) for the same sessions. That is the cheapest check that L1 is right.
- **PR 6 is the one hard cut.** It switches every reader, stops the old writes, drops the tables and runs the purge. No data needs preserving (decided 2026-10-02), so nothing is backfilled into L0 or L1.
- **Exception: the extension is cut from PR 1.** No own-harness disclosure (V3–V8) tells the candidate about saves, terminal commands, idle time or diff views (`src/lib/constants/assessments.ts`). V7 and V8 list "keystrokes" among what is not seen. From PR 1, `/api/harness/telemetry` accepts the batch and stores nothing, in both the old and the new tables. PR 3 adds V9/V10, which disclose the extension, and maps it into L0.
- **The capture CLI is deleted in PR 1.** `harness-cli/` (`@telos/cli`) posts pre-mapped events, transcript entries and sessions to `/telemetry`. The committed settings and transcript sync (PR 3) cover everything it captures, with nothing to install. The [candidate CLI plan](../candidate-cli/README.md) recreates a package for login and submit later, without capture.
- **The workbench is untouched.** Its daemon still writes `assessment_session_event` through `ingestTelemetryBatch` and `recordSessionEvents`. No PR here designs for, tests or extends it.

---

## PR 1 — Scope + raw capture (L0)

`feat(capture): capture scopes and raw L0 event store`

Build doc: [pr1-scope-and-raw-capture.md](pr1-scope-and-raw-capture.md).

### Scope

- `capture_scope`, `capture_stream` and `capture_event`, with their pgEnums and TS enums. Only the `agent_hooks` and `working_tree_snapshot` sources, their capabilities and their kinds.
- Scopes are created at accept and at follow-up start, inside those transactions. `ended_at` is stamped by the services that end the subject.
- Harness auth resolves the scope. The late-telemetry grace reads `scope.ended_at`.
- `appendCaptureEvents`: redaction, blobs, an idempotent insert and the counters. The hook and snapshot routes call it beside today's mapping.
- `/telemetry` is gated shut: the extension is not disclosed.
- `harness-cli/` is deleted, with its publish workflow, check step and tool-card line.
- A daily cron sweeps orphaned `capture/<scope>/` blobs.
- The org events page reads L0.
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

---

## PR 2 — Canonical model + live metrics

`feat(capture): L1 projector and live rule metrics`

### Scope

- [03](03-canonical-model.md) for what PR 1 captures:
  - `agent_session`, `agent_turn`, `agent_span`, `code_change`, `verification_run` (agent-run and CI), `commit`, `media_coverage`;
  - the deterministic ids and evidence keys;
  - `projectScope`, with one projector file per source and per external input (recording, GitHub);
  - the keyless-hook dedup;
  - versioning and replay.
- The mapping helpers (`map-claude-hook-event.ts`, `map-claude-edit-hook.ts`, `merge-code-edit.ts`, `classify-snapshot-window.ts`, `subtract-explained-hunks.ts`, `split-snapshot-patch.ts`, `to-snapshot-code-edits.ts`) are **copied** into `src/lib/helpers/capture-projector/` and adapted there. The originals stay until PR 6 deletes the old path.
- `capture/scope.appended`, sent by `appendCaptureEvents` after commit, plus the debounced projector function.
- The watermark columns (`projected_event_count`, `projected_version`, `projected_at`) on `capture_stream`, plus the external-input counts on `capture_scope`.
- `human_action` and `human_action_kind` wait for PR 3, which is the first PR that writes them.
- `capture_annotation` and `capture_annotation_run`, with [05](05-annotations.md)'s rule features computed live after each projection.
- `code_change_origin` and `code_change_status` are new pgEnums, created beside today's `code_edit_*` enums. PR 6 drops the old ones.

### Migration

Generated, additive.

### After merge

`db:generate`, merge, `db:migrate`. Then trigger `replay-capture-projection` ([03](03-canonical-model.md#versioning-and-replay)) once, to project the scopes PR 1 already filled.

### Done when

- On two or three real attempts, L1 matches the old mapped rows: turns ↔ `assessment_session_event` prompt and stop pairs, `code_change` ↔ `assessment_code_edit`, live metric annotations ↔ `assessment_activity_metrics`.
- Every difference is either explained by the source-faithful design (03 lists what changes on purpose) or fixed.
- Replaying a scope with the same projector version writes identical rows.
- A snapshot that arrives before the hook that explains it gives the same L1 as one that arrives after.

---

## PR 3 — Transcript + editor extension

`feat(capture): transcript sync, extension capture and V9/V10`

### Scope

- All of [10](10-claude-code-transcript.md):
  - the committed script's `transcript` mode and the settings bump;
  - `POST /api/harness/hooks/claude-code/transcript`;
  - the `agent_transcript` source, its kinds and capabilities;
  - `project-transcript.ts`;
  - `projected_unmatched_count` on `capture_stream`.
- **The extension, disclosed:**
  - V9/V10 also add the extension's lines to **seen**: "the files you save, the terminal commands you run, when you're idle, which diffs you view".
  - `/telemetry` maps the extension's events into L0 on an `editor_extension` stream (02's kinds; `workbench_heartbeat` dropped; `seq` = the extension's `clientEventId`).
  - `correct-event-occurred-at.ts` moves to `src/lib/helpers/capture/` and corrects their clock.
- **Projection of the extension:** the `human_action` table and its enum, plus candidate-run `verification_run` rows from terminal commands.
- `resolveEnvironmentDisclosureVersion` picks V9/V10 for own-harness attempts provisioned with the new settings.
- `resolveStreamCapabilities` gains the V9/V10 rows.

### Migration

Generated. It appends values to PR 1's `capture_source`, `capture_capability` and `capture_event_kind` with `ADD VALUE`. Nothing in the migration uses them, so the same-transaction rule isn't hit. `projected_unmatched_count` is a plain column add.

### After merge

`db:generate`, merge, `db:migrate`. Only repositories provisioned after the merge upload transcripts and get V9/V10: test on a freshly issued assessment.

### Done when

- [10](10-claude-code-transcript.md#verification)'s list, minus its `harness-cli` check.
- A V9/V10 attempt's extension events reach L0 and project to `human_action`.
- A V7/V8 attempt's extension batch still stores nothing.

---

## PR 4 — Session record + frozen metrics + `prompt_intent`

`feat(capture): L2 session record, frozen metrics and prompt intent`

### Scope

- All of [04](04-session-record.md):
  - `session_record` as a frozen copy of L1;
  - the build steps, which invoke the projector before freezing;
  - the frozen-metrics run.
- Eval-chain PR 3a, which was never built, is replaced by this.
- [05](05-annotations.md)'s model labels: `prompt_intent`, run eagerly after each record is built, with the model, context and items the README pins.

### Migration

Generated.

### Done when

- Submitting an attempt builds a record whose `sources` counts match its streams.
- Its frozen metrics match the live ones at the cutoff.
- A `prompt_intent` run exists for it.

---

## PR 5 — Query API + copilot tools

`feat(capture): query API and copilot tools over the capture layers`

### Scope

All of [07](07-query-api.md): the pure read functions over a record or over live L1, the rendering budgets, and the new copilot tools. Today's copilot tools stay registered beside them until PR 6.

### Migration

None expected.

### Done when

07's Done when list holds on an attempt from PR 4.

---

## PR 6 — Cut over

`refactor(capture): switch readers to the capture layers and drop the old tables`

### Scope

- [08](08-migration.md):
  - every row in [Readers that switch](08-migration.md#readers-that-switch);
  - [06](06-insight-lineage.md) lineage (`session_record_id`, `inputs_pinned`);
  - the AI-collaboration pause (`BeingRebuilt`);
  - the drops.
- **Dual-write removed:** the hook and snapshot routes stop calling `ingestClaudeHookEvent`'s mapping and `recordSnapshotWindow`. The old mapping services and helpers are deleted.
- Today's copilot tools that 07 replaces are deleted.
- `scripts/ops/purge-pre-capture-data.ts` runs 08's purge steps 1 and 2. Step 3 (scopes for accepted assessments) already shipped in PR 1's backfill.

### Migration

Generated; answer **create** at every rename prompt ([08](08-migration.md#the-migration)). Generate from a branch rebased onto the latest `main`, right before merging.

### After merge

`db:generate` (answering create), merge, `db:migrate`, then `bun run ops:purge-pre-capture-data`.

### Done when

[08](08-migration.md#done-when)'s list.

---

## Decisions

| Decision | Status |
|---|---|
| The series ships as six stacked PRs, not one cut over | Decided 2026-10-02 |
| Today's tables are written beside L0 until PR 6, so `main` keeps working and L1 can be checked against the old rows | Decided 2026-10-02 |
| `harness-cli/` (`@telos/cli`) is deleted in PR 1, with its publish workflow; the candidate CLI plan recreates a package without capture | Decided 2026-10-02 |
| The editor extension stores nothing until V9/V10 disclose it (PR 3) | Decided 2026-10-02 |
| Both scope kinds ship in PR 1 | Decided 2026-10-02 |
| Data scripts live in `scripts/ops/`, not `scripts/db/` (tooling only) | Decided 2026-10-02 |
| Each column and enum value lands with the PR that first writes it: watermark in PR 2, `projected_unmatched_count` and the transcript and extension values in PR 3 | Decided 2026-10-02 |
