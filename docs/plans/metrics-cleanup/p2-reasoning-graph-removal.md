# P2 — Reasoning graph removal

**PR title:** `refactor(workbench): remove the 09c reasoning graph`

Part of [README](README.md) · Track: Performance · Parallel-safe with: P3, B2, B3, B5. Sequence with: P1 (this PR carries P1's topic 2), P4 (query counts shift), B1 (one call site disappears), B4 (item (b) and one error code disappear). See [Depends on](#depends-on).

## Context

The user decided D2: delete the 09c reasoning graph ([09c doc](../workbench/09c-reasoning-graph.md), PR #56). The platform evals (R1–R3) now describe how the work went, so the graph is no longer needed. This replaces the old P2, which only bounded the graph's reads.

What the graph costs today, all of which this PR removes:

- **An hourly cron that scans forever.** `workbench-schedule-reasoning-snapshots` (`WORKBENCH_REASONING_SCHEDULE_CRON` = `"0 * * * *"`) calls `listReasoningSnapshotCandidates`. That loads every instrumented assessment in any in-progress or terminal status, with no end date. It then reads all of their commits, snapshot rows and sandbox rows, only to count them in JS.
- **Up to 8 full-history reads per run.** `deriveReasoningSlice` selects every session event, transcript row and commit of the assessment, then filters them in JS. A run calls it once in claim, once in each judge step (up to `WORKBENCH_REASONING_MAX_CHUNKS_PER_RUN` = 6) and once in complete. Heartbeats alone add a row every 15 s on the workbench and every 30 s on the harness.
- **Up to 6 LLM calls per run.** Each judge step is one `createStructuredCompletion` on `MODEL_WORKBENCH_REASONING_GRAPH` with a 120 s timeout (`WORKBENCH_REASONING_TIMEOUT_MS`). A run fires every 3 or more new counted commits, plus once at freeze.
- **R2 waits up to 10 minutes for it.** `evaluate-ai-collaboration.ts:79–87` polls up to 10 times, 60 s apart (20 steps), for the final snapshot. The judge then reads only its narrative, which the citation contract marks as never citable.
- **2 queries on every dashboard disclosure load and 2 more on every copilot `search_activity`** (`loadLatestReasoningSnapshot` reads the latest completed row plus a count).
- **A write-only column.** `metrics_snapshot` has no reader (README D6).

Three things surprised the audit and shape the change:

- **The org assessment board's Approach card is built entirely on the graph.** Removing the graph removes the Approach card, its sheet and its `?section=approach` entry. The board drops to Delivered + Working with AI.
- **The candidate sees the graph too.** Their own dashboard (`assessment-progress.tsx:127–131`) renders it under "How you worked".
- **Some "reasoning" code is not the graph and must stay.** R2 builds its windows with `buildReasoningSlice`. Every eval cites evidence through `toReasoningEvidenceKey` / `parseReasoningEvidenceKey`, `ReasoningEvidenceKind` and `reasoningEvidenceRefSchema`, because `EvalEvidenceRef` (`types/assessment-evals.ts:315–318`) is a union over `ReasoningEvidenceRef`.

## Depends on

- Nothing unmerged. Verified against main `60b8edf`.
- **P1 (topic 2 is folded into this PR).** R2 polls for the final snapshot and reads its narrative, so this PR can't compile without P1's topic 2 option (a). This PR applies that change as P1 specifies it (see [Change → R2](#2-r2-drop-the-snapshot-wait-and-narrative)). P1 keeps topic 1 only. If P1 has already landed in full, skip that block.
- **P1 topic 1 and the slice trim.** Both edit `build-reasoning-slice.ts` and `BuildReasoningSliceInput`. P1 adds `toolTranscriptSessionIds` and reads `slice.refIndex`; this PR removes other inputs and keeps `refIndex`. Whichever lands second rebases, which is mechanical.
- **P4.** This PR removes `loadLatestReasoningSnapshot` from `loadWorkbenchDisclosure` and from `SearchActivity`. P4's counts change:

  | Call | P4 "Before" today | P4 "Before" after P2 | P4 "After" after P2 |
  |---|---|---|---|
  | dashboard `loadWorkbenchDisclosure` | 10 | 8 | 8 |
  | `list_prompts` | 11 | 9 | 3 |
  | `search_activity` | 1 + 10 + 2 = 13 | 1 + 8 = 9 | 1 + 2 = 3 |

  P4's `SearchActivity` edit (`build-assessment-tools.ts:346–382`) rebases on this PR's removal of the snapshot branch in that `Promise.all`.
- **B1.** Drop the `judge-reasoning-chunk.ts:175` call site (table line 83), the snapshot `modelId` notes (104, 109) and the Decision 2 row (322). B1's header already says so.
- **B4.** (b) is dropped. The `REASONING_SNAPSHOT_SEQUENCE_CONFLICT` error goes here. (d) owns `06-evals.md`, so this PR doesn't edit it.
- **README.** D2 is decided. The "reasoning watermark bugs" and the `assessment_reasoning_snapshot.metrics_snapshot` item in D6 are moot. In "Consolidation", `judge-reasoning-chunk` leaves the cited-completion loop list, and "reasoning open threads rendered 3 ways" goes away. The dead `ReasoningGraphView.carriedOverRemainder` and `snapshotCount` go with the type.

## Current code (read before coding)

Line numbers are at `60b8edf`.

**Pipeline.**

- `workers/workflows/workbench/schedule-reasoning-snapshots.ts` (44 lines): cron `workbench-schedule-reasoning-snapshots`.
- `workers/workflows/workbench/snapshot-reasoning.ts` (79): `workbench-snapshot-reasoning`, a skipping singleton; `onFailure` calls fail.
- `workers/workflows/assessments/freeze-repository.ts:73–83`: after the grace sleep and `final-metrics-rollup`, sends `final-reasoning-snapshot`. Imports at 4 (`INNGEST_EVENT_WORKBENCH_REASONING_SNAPSHOT`) and 7–10 (`ReasoningSnapshotTrigger`).
- `workers/workflows/functions.ts`: imports 20 and 22, entries 49 and 51.
- `workers/workflows/inngest-client.ts`: imports 19 and 38, event map entry 72–74.
- `src/lib/constants/inngest-events.ts:56–58`: `INNGEST_EVENT_WORKBENCH_REASONING_SNAPSHOT`.

**Services, activities, helpers.**

| Layer | Files (lines) |
|---|---|
| `src/server/services/workbench/` | `claim-reasoning-snapshot.ts` (193), `complete-reasoning-snapshot.ts` (198), `fail-reasoning-snapshot.ts` (42), `derive-reasoning-slice.ts` (171), `judge-reasoning-chunk.ts` (247), `list-reasoning-snapshot-candidates.ts` (234), `load-latest-reasoning-snapshot.ts` (66) |
| `workers/activities/workbench/` | `claim-reasoning-snapshot.ts`, `complete-reasoning-snapshot.ts`, `fail-reasoning-snapshot.ts`, `judge-reasoning-chunk.ts`, `list-reasoning-snapshot-candidates.ts` |
| `src/lib/helpers/workbench/` | `build-reasoning-messages.ts` (154), `merge-reasoning-graph-delta.ts` (151), `verify-reasoning-evidence.ts` (67), `build-reasoning-strip.ts` (112), `split-narrative-lead.ts` (24) |

- Each helper's only importers are the services above, the Approach section, and its own test.
- `workers/activities/workbench/to-inngest-error.ts:9, 35`: maps `ReasoningSnapshotSequenceConflictError` (`src/lib/errors/workbench.ts:174–178`) to a non-retriable error.

**The slice builder R2 keeps.** `src/lib/helpers/workbench/build-reasoning-slice.ts` (414). Its only callers are `derive-reasoning-slice.ts:160` (deleted) and `load-ai-collaboration-session-windows.ts:121–128`, which passes `commits: []`, `priorLastNodeEndedAt: null`, `chunkMaxChars` and `detail: ReasoningSliceDetail.Full`. Parts only 09c uses:

- `priorLastNodeEndedAt` and the `(late)` tag: 309–312, 321, 349.
- The Compact arm: `SLICE_TEXT_LIMITS` Compact 73–76, the `detail` default at 243, the `isFull` branches at 163, 169, 250 and 256.
- The `commits` input and commit items: 286–296. The clip at 295 is the only non-Compact use of `WORKBENCH_REASONING_ASSISTANT_MAX_CHARS`.
- The `chunkMaxChars` default at 375 (`WORKBENCH_REASONING_CHUNK_MAX_CHARS`).
- `refKeys` and `promptKeys` on each chunk: 388–391, read only by the judge, complete and `verify-reasoning-evidence`.
- `refIndex` (376, 398) is read only by the judge today. P1 topic 1 reads it for window bounds.

`groupReasoningChunksIntoWindows` reads only `chunk.text` (85).

**Readers.**

- `src/server/services/workbench/load-workbench-disclosure.ts`: import 22, `reasoning` in the destructure at 64, the call at 111, the pass-through at 209. (The comment at 145–146 about "the first snapshot" is about 08d worktree snapshots. Keep it.)
- `src/lib/helpers/workbench/resolve-workbench-disclosure.ts:89, 117`; `ResolveWorkbenchDisclosureInput.reasoning` and the Available arm's `reasoning` at `src/lib/types/workbench.ts:1712–1713, 1729`.
- Candidate dashboard: `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress.tsx`, import 35, render 127–131.
- Org candidate page: `src/app/org/[orgSlug]/candidates/[candidateProfileId]/components/candidate-working-summary.tsx`, `ReasoningSummary` at 28–30 and 49–79, imports 8, 12 and 14, destructure 96, render 107, JSDoc 87.
- Org assessment page: `src/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-body.tsx`, imports 3–6, `reasoning` at 268, the Approach entry at 300–313. It renders `AssessmentApproachCard` / `AssessmentApproachDetail` from `assessment-approach-section.tsx` (217), which renders `reasoning-strip.tsx` (155).
- The Approach section also lives in `AssessmentDetailSection.Approach` (`src/lib/enums/assessments.ts:216`, TS-only), `ASSESSMENT_DETAIL_SECTION_LABELS` (`src/lib/constants/assessments.ts:571`), `SECTION_ICONS` (`assessment-answer-card.tsx:58`) and the side rail (`src/lib/helpers/assessments/list-assessment-detail-sections.ts:20`).
- `use-assessment-detail-url-state.ts:66–70` resolves `?section=` with `Object.values(AssessmentDetailSection).find(...) ?? null`, so an old `?section=approach` link opens no sheet.
- The board makes the last card full width when the count is odd (`assessment-detail-body.tsx:346–347`), so two cards lay out as one row.

**Copilot.**

- `src/server/services/copilot/build-assessment-tools.ts`: imports 23, 33 and 50; the `GetReasoningGraph` tool at 294–330; `SearchActivity`'s description at 349, its snapshot read at 355–358 and `reasoningNodes` at 376; comment at 80.
- `src/server/services/copilot/helpers.ts`: `ReasoningNode` import at 43, the `reasoningNodes` input at 137–138, `reasoningHits` at 632–641 and the spread at 665, the comment and JSDoc at 607–609, the V1 message at 376. `toReasoningEvidenceKey` (42) has four other callers in the file and stays.
- `src/lib/enums/copilot.ts`: `GetReasoningGraph` (18), `CopilotSearchHitKind.ReasoningNode` (147).
- `src/lib/constants/copilot.ts:315, 352, 392`: the label, effect and entity-arg entries.
- `src/lib/types/copilot.ts`: `CopilotReasoningNode` 537–546, `CopilotReasoningGraph` 548–555, imports 36–37 and 46–47.
- `src/lib/helpers/copilot/build-copilot-messages.ts:67`: rule 11 says "The reasoning graph and prompt scores are advisory model outputs".
- Stored threads keep tool names in `copilot_message.payload` (jsonb, not parsed on read). An unknown name renders a blank label (`copilot-tool-card.tsx:70`, `copilot-steps-summary.tsx:46`) and is replayed to the model as-is (`build-copilot-messages.ts:219–245`).

**Schema and shared types.**

- `src/server/db/schema.ts`: `reasoningSnapshotTriggerEnum` 476–479, `reasoningSnapshotStatusEnum` 481–485, the table and its comment 1925–1992 (two indexes), type imports 36–37 (`ReasoningGraph`, `ReasoningOpenThread`), 53 (`ReasoningSessionWatermarks`), 54 (`WorkbenchMetrics`, used only by `metricsSnapshot`). `llm_call_stage` keeps `"workbench_reasoning_graph"` at 234.
- `src/server/db/types.ts`: import 13, `AssessmentReasoningSnapshot` 130–131 (no importers).
- `src/lib/schemas.ts`: enum imports 149–153; the "Reasoning graph" section 1971–2058 (`reasoningEvidenceRefSchema` 1977–1989 stays; node, edge, open thread, graph and delta schemas 1992–2058 go); `workbenchReasoningSnapshotEventSchema` 4305–4312; `getReasoningGraphInputSchema` 4409–4417.
- `src/lib/enums/workbench.ts`: `ReasoningSnapshotTrigger` 669, `ReasoningSnapshotStatus` 676, `ReasoningStepKind` 684, `ReasoningEdgeKind` 699, `ReasoningEvidenceKind` 711 (stays), `ReasoningSliceDetail` 719, `ReasoningConfidence` 728, `ReasoningStepFamily` 736.
- `src/lib/constants/workbench.ts`: enum imports 4–6; the "Reasoning graph" section 580–717.
- `src/lib/constants/models.ts:48–51`: `MODEL_WORKBENCH_REASONING_GRAPH` and its comment.
- `src/lib/enums/ai.ts:63`: `LlmCallStage.WorkbenchReasoningGraph`, with no JSDoc.
- `src/lib/types/workbench.ts`: imports 34–36 and 67–71; the "Reasoning graph" section 1740–1893; `ReasoningStripSegment` 1901, `ReasoningFamilyShare` 1912, `ReasoningStrip` 1920, `NarrativeLead` 1952.

**R2.** As in [P1 topic 2](p1-ai-collaboration-eval-latency.md): `evaluate-ai-collaboration.ts:79–87`; `read-ai-collaboration-settle-state.ts` (service 25–60, activity JSDoc 17); `load-ai-collaboration-inputs.ts:34, 177–179, 188, 216, 238–245`; `build-ai-collaboration-messages.ts:5, 22, 50, 145–171, 203, 208`; `types/assessment-evals.ts:31, 506, 722–727` and `AiCollaborationInputs.narrative`; `constants/assessment-evals.ts:298, 301–304, 338–339`.

## Change

Pure deletion plus the edits that keep the rest compiling. No behaviour changes outside the graph, the Approach card and R2's wait and narrative.

### 1. Pipeline and services (delete)

- Delete the 2 workflows, 5 activities, 7 services and 3 judge helpers (`build-reasoning-messages`, `merge-reasoning-graph-delta`, `verify-reasoning-evidence`) listed above.
- `functions.ts`, `inngest-client.ts`: drop the two functions and the event.
- `inngest-events.ts`: delete `INNGEST_EVENT_WORKBENCH_REASONING_SNAPSHOT`.
- `freeze-repository.ts`: delete the `final-reasoning-snapshot` send (73–83) and its two imports. Keep the grace sleep and `final-metrics-rollup`; the rollup still needs the grace.
- `errors/workbench.ts` and `to-inngest-error.ts`: delete `ReasoningSnapshotSequenceConflictError` and its mapping.
- `models.ts`: delete `MODEL_WORKBENCH_REASONING_GRAPH`.
- Any in-flight `workbench/reasoning.snapshot` event or cron run fails as "function not found" after deploy. Nothing depends on it.

### 2. R2: drop the snapshot wait and narrative

P1 topic 2 option (a), verbatim. Skip if P1 landed first.

- `evaluate-ai-collaboration.ts`: delete the poll loop at 79–87. Keep `read-settle-state-0` and `sleepUntil`.
- `read-ai-collaboration-settle-state.ts`: drop the snapshot select and the `ReasoningSnapshot*` imports. `AiCollaborationSettleState` becomes `{ settleAt: string }`. Update both JSDocs and the 25–27 comment.
- `load-ai-collaboration-inputs.ts`: drop `loadLatestReasoningSnapshot` and `narrative`. Update the JSDoc at 179 and the comment at 177.
- `types/assessment-evals.ts`: delete `AiCollaborationNarrative`, `AiCollaborationInputs.narrative` and the `ReasoningOpenThread` import.
- `build-ai-collaboration-messages.ts`: drop `<reasoning_narrative>` from the contract line (50), the coverage line (154), `renderNarrative` and its call.
- `constants/assessment-evals.ts`: delete `ASSESSMENT_EVAL_AI_SETTLE_POLL_MS`, `ASSESSMENT_EVAL_AI_SETTLE_POLL_ROUNDS`, `ASSESSMENT_EVAL_AI_NARRATIVE_MAX_CHARS`. Bump `AI_COLLABORATION_PROMPT_VERSION` to 2, so existing runs show as stale in A1.
- R2 doc (`docs/plans/timed-assessments/mvp/r2-ai-collaboration-eval.md`, 93 and 113–117): remove the wait and the narrative input.

### 3. Trim the slice builder to what R2 uses

`no dead code` requires this once 09c's inputs have no caller.

- Remove `priorLastNodeEndedAt` and the `(late)` tag.
- Remove `detail`, the Compact limits and the `ReasoningSliceDetail` enum. Full becomes the only rendering. `SLICE_TEXT_LIMITS` collapses to the Full constants.
- Remove the `commits` input, commit items and `ReasoningSliceCommit`.
- Make `chunkMaxChars` required. R2 always passes `ASSESSMENT_EVAL_AI_SESSION_CHUNK_CHARS`.
- Remove `refKeys` and `promptKeys` from `ReasoningSliceChunk`.
- **Keep `refIndex`.** P1 topic 1 reads it. If P1 topic 1 is dropped, remove it too.
- `load-ai-collaboration-session-windows.ts:121–128`: drop the removed arguments and the `ReasoningSliceDetail` import.
- Don't rename anything. `Reasoning*` → `Activity*`, and moving the builder under `assessment-evals/`, belongs to the README's consolidation track.

### 4. Shared enums, constants, schemas, types

- `enums/workbench.ts`: delete `ReasoningSnapshotTrigger`, `ReasoningSnapshotStatus`, `ReasoningStepKind`, `ReasoningEdgeKind`, `ReasoningSliceDetail`, `ReasoningConfidence`, `ReasoningStepFamily`. Keep `ReasoningEvidenceKind`.
- `constants/workbench.ts`: keep `GAP_MIN_MS` and the four `FULL_*` limits, and rename the section divider to "Activity slice". Delete the other 20 `WORKBENCH_REASONING_*` constants and the five `REASONING_STEP_*` / `REASONING_EDGE_*` label maps, with the imports at 4–6.
- `schemas.ts`: keep `reasoningEvidenceRefSchema`. Delete the node, edge, open-thread, graph and delta schemas, `workbenchReasoningSnapshotEventSchema` and `getReasoningGraphInputSchema`, plus the `ReasoningConfidence`, `ReasoningEdgeKind`, `ReasoningStepKind` and `ReasoningSnapshotTrigger` imports.
- `types/workbench.ts`: delete `ReasoningSessionWatermarks`, `ReasoningGraphView`, every judge, claim, merge and verify type in 1811–1893, the strip types and `NarrativeLead`. Keep `ReasoningSliceChunk`, `ReasoningSlice`, `ReasoningSliceEvent`, `ReasoningSliceMessage` and `BuildReasoningSliceInput`. Fix the section comment at 1743.
- `enums/ai.ts`: keep `WorkbenchReasoningGraph` and add "Retired reasoning graph; kept because persisted usage rows carry it." It matches the pgEnum value, which stays.

### 5. UI

- Delete `src/shared-components/workbench-reasoning-graph.tsx`.
- `assessment-progress.tsx`: drop the graph from "How you worked".
- `candidate-working-summary.tsx`: delete `ReasoningSummary`, its render and the imports that go unused (`MarkdownContent`, `CaretRight`, the graph). Update the JSDoc at 87.
- Delete the Approach section: `assessment-approach-section.tsx`, `reasoning-strip.tsx`, `build-reasoning-strip.ts`, `split-narrative-lead.ts`.
- `assessment-detail-body.tsx`: drop the imports, `reasoning` and the Approach entry.
- Remove `AssessmentDetailSection.Approach` and its entries in `ASSESSMENT_DETAIL_SECTION_LABELS`, `SECTION_ICONS` (and the `Path` import) and `list-assessment-detail-sections.ts`.
- `src/shared-components/timeline.tsx` stays. The dev kit (`src/app/dev/kit/components/kit-detail-preview.tsx`) still uses it.

### 6. Disclosure

- `load-workbench-disclosure.ts`: drop the snapshot read (10 → 8 queries).
- `resolve-workbench-disclosure.ts` and its input and output types: drop `reasoning`.

### 7. Copilot

- `build-assessment-tools.ts`: unregister `GetReasoningGraph`. In `SearchActivity`, drop the snapshot read and `reasoningNodes`, and remove "and reasoning nodes" from the description. Fix the comment at 80.
- `helpers.ts`: drop `reasoningNodes` and `reasoningHits`. Update the comment and JSDoc at 607–609. Drop "and reasoning" from the V1 message at 376.
- `enums/copilot.ts`: delete `CopilotSearchHitKind.ReasoningNode`. Hits only reach tool-result strings, so no stored value depends on it.
- Keep `CopilotToolName.GetReasoningGraph` as a retired member: "Retired reasoning-graph read; kept so stored threads still label it." Keep its three constant entries. Old threads then still show "Read the reasoning graph" instead of a blank label.
- `types/copilot.ts`: delete `CopilotReasoningNode` and `CopilotReasoningGraph` and their imports.
- `build-copilot-messages.ts:67`: rule 11 becomes "Prompt scores are advisory model outputs; describe them as such when you quote them." (09b removal takes the rest later.)

### 8. Docs

- `docs/plans/workbench/09c-reasoning-graph.md`: add one line under the title: "Removed in `refactor(workbench): remove the 09c reasoning graph`; the platform evals replace it."
- `docs/plans/workbench/README.md:129`: mark the 09c schema row as dropped.
- Leave other historical plan docs alone. B4(d) owns `06-evals.md`.

## Schema changes

In `src/server/db/schema.ts` only:

- Drop the table `assessment_reasoning_snapshot`, with `assessment_reasoning_snapshot_sequence_idx` and `assessment_reasoning_snapshot_assessment_status_idx`.
- Drop the pgEnums `reasoning_snapshot_trigger` and `reasoning_snapshot_status`, and their TS mirrors in the same change.
- Keep `workbench_reasoning_graph` in `llm_call_stage`. `llm_usage` rows carry it.
- No other table has a reasoning column.

The user runs `bun run db:generate`, then `bun run db:migrate`. The migration is destructive: every stored graph is lost. No export is planned (Decision 3).

## Files added / changed

**Deleted (27).**

| Area | Files |
|---|---|
| Workflows (2) | `workers/workflows/workbench/schedule-reasoning-snapshots.ts`, `snapshot-reasoning.ts` |
| Activities (5) | `workers/activities/workbench/{claim,complete,fail}-reasoning-snapshot.ts`, `judge-reasoning-chunk.ts`, `list-reasoning-snapshot-candidates.ts` |
| Services (7) | `src/server/services/workbench/{claim,complete,fail}-reasoning-snapshot.ts`, `derive-reasoning-slice.ts`, `judge-reasoning-chunk.ts`, `list-reasoning-snapshot-candidates.ts`, `load-latest-reasoning-snapshot.ts` |
| Helpers (5) | `src/lib/helpers/workbench/build-reasoning-messages.ts`, `merge-reasoning-graph-delta.ts`, `verify-reasoning-evidence.ts`, `build-reasoning-strip.ts`, `split-narrative-lead.ts` |
| UI (3) | `src/shared-components/workbench-reasoning-graph.tsx`; `src/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-approach-section.tsx`, `reasoning-strip.tsx` |
| Tests (5) | `tests/unit/workbench/build-reasoning-messages.test.ts`, `merge-reasoning-graph-delta.test.ts`, `verify-reasoning-evidence.test.ts`, `build-reasoning-strip.test.ts`, `split-narrative-lead.test.ts` |

**Edited, 09c removal (31).**

| Area | Files |
|---|---|
| Workers (4) | `workers/workflows/functions.ts`, `inngest-client.ts`, `assessments/freeze-repository.ts`; `workers/activities/workbench/to-inngest-error.ts` |
| DB (2) | `src/server/db/schema.ts`, `types.ts` |
| Lib (17) | `constants/inngest-events.ts`, `errors/workbench.ts`, `schemas.ts`, `enums/workbench.ts`, `constants/workbench.ts`, `constants/models.ts`, `enums/ai.ts`, `types/workbench.ts`, `helpers/workbench/build-reasoning-slice.ts`, `helpers/workbench/resolve-workbench-disclosure.ts`, `enums/copilot.ts`, `constants/copilot.ts`, `types/copilot.ts`, `helpers/copilot/build-copilot-messages.ts`, `enums/assessments.ts`, `constants/assessments.ts`, `helpers/assessments/list-assessment-detail-sections.ts` |
| Server (4) | `services/workbench/load-workbench-disclosure.ts`, `services/assessment-evals/load-ai-collaboration-session-windows.ts`, `services/copilot/build-assessment-tools.ts`, `services/copilot/helpers.ts` |
| UI (4) | `assessment-progress.tsx`, `candidate-working-summary.tsx`, `assessment-detail-body.tsx`, `assessment-answer-card.tsx` |

**Edited, R2 decoupling from P1 topic 2 (7).** `workers/workflows/assessment-evals/evaluate-ai-collaboration.ts`, `workers/activities/assessment-evals/read-ai-collaboration-settle-state.ts`, `src/server/services/assessment-evals/read-ai-collaboration-settle-state.ts`, `load-ai-collaboration-inputs.ts`, `src/lib/helpers/assessment-evals/build-ai-collaboration-messages.ts`, `src/lib/types/assessment-evals.ts`, `src/lib/constants/assessment-evals.ts`.

**Tests edited (5).**

- `tests/unit/workbench/build-reasoning-slice.test.ts`: most tests build through `sliceOf` (151–156), which today renders Compact at the default 48k chunk cap.
  - `sliceOf` drops `priorLastNodeEndedAt` and `commits`, and passes an explicit `chunkMaxChars`.
  - Delete "tags an item older than the prior last node as late" (198).
  - The two chunk-cap tests (223, 246) lean on the default cap. Rewrite them against the explicit one.
  - "keeps a compaction summary only in a full slice" (311) compares the two modes. Keep only its Full assertion.
  - The event-only tests pass unchanged: with no transcript rows, Full keeps the tool events and renders them the same way.
- `tests/unit/assessment-evals/group-reasoning-chunks-into-windows.test.ts`: drop `refKeys` / `promptKeys` from the fixture (16–17).
- `tests/unit/workbench/resolve-workbench-disclosure.test.ts:46`: drop `reasoning: null`.
- `tests/unit/copilot/build-assessment-tools.test.ts`: remove `GetReasoningGraph` from `BEHAVIORAL_TOOLS` (55); "registers all ten tools" becomes nine (104–106).
- `tests/unit/assessment-evals/build-ai-collaboration-messages.test.ts`: replace "quotes and clips the narrative…" as P1 specifies.

**Docs (3).** `docs/plans/workbench/09c-reasoning-graph.md`, `docs/plans/workbench/README.md`, `docs/plans/timed-assessments/mvp/r2-ai-collaboration-eval.md`.

**Kept on purpose.** `to-reasoning-evidence-key.ts` and its test, `to-eval-evidence-key.ts`, `group-reasoning-chunks-into-windows.ts`, `build-reasoning-slice.ts`, `ReasoningEvidenceKind`, `reasoningEvidenceRefSchema`, `isCountedCandidateCommit` (4 other callers), `timeline.tsx`, `LlmCallStage.WorkbenchReasoningGraph`, `CopilotToolName.GetReasoningGraph` (retired).

## Verification

1. `bun run check` passes: lint, tests, build and typecheck.
2. Grep for leftovers. Each of these returns nothing outside `src/server/db/migrations/` and `docs/`:
   - `rg -n "reasoning_snapshot|ReasoningSnapshot|reasoningSnapshot|REASONING_SNAPSHOT"`
   - `rg -n "ReasoningGraph|ReasoningNode|ReasoningEdge|ReasoningStep|ReasoningConfidence|ReasoningSliceDetail|NarrativeLead|ReasoningStrip"` — expect only the retired `LlmCallStage.WorkbenchReasoningGraph` and `CopilotToolName.GetReasoningGraph`.
   - `rg -n "WORKBENCH_REASONING_" src workers` — expect only `GAP_MIN_MS` and the four `FULL_*` limits.
   - `rg -n "priorLastNodeEndedAt|promptKeys|refKeys|narrative" src workers`
3. The user runs `bun run db:generate` and reviews the migration: one `DROP TABLE`, two `DROP TYPE`, nothing else. Then `bun run db:migrate`.
4. With the stack running (user starts it):
   - The Inngest dev UI lists neither `workbench-schedule-reasoning-snapshots` nor `workbench-snapshot-reasoning`.
   - Submit an instrumented assessment. `freeze-repository` ends after `final-metrics-rollup`, with no `final-reasoning-snapshot` step.
   - The R2 run goes from `read-settle-state-0` and `await-late-telemetry` straight to the session loop, with no `read-settle-state-1…` or `await-derived-*` steps. Its stored run has `promptVersion` 2.
   - The org assessment page shows Delivered and Working with AI as one row of two. `?section=approach` opens no sheet and doesn't error. The side rail has no Approach link.
   - The candidate dashboard's "How you worked" and the org candidate page's working summary render without the graph.
   - Copilot: `search_activity` works and returns no `reasoning_node` hits. Open an old thread that called `get_reasoning_graph`: its step is still labelled, and sending a new message in that thread still gets a reply.

## Decisions

1. **Delete the Approach card rather than rebuild it.** Recommend delete. It was the graph drawn as a strip. R3 (`engineering_process`) in the eval band already describes how the candidate went about the work, with verified citations. The alternative, a card fed by R3, is a new feature and belongs to the A-track.
2. **The R2 decoupling lands here unless P1 landed first.** Recommend: P1 drops topic 2 and keeps topic 1. This PR can't compile without it, and the change is small and fully specified in P1. If P1 lands first, skip [Change → 2](#2-r2-drop-the-snapshot-wait-and-narrative).
3. **No export of stored graphs.** Recommend drop without export. The graph was advisory, never cited by an eval, and the evals reproduce its purpose from the raw activity, which stays. If the user wants an archive, they run `copy assessment_reasoning_snapshot to …` before `db:migrate`.
4. **Retired copilot tool name.** Recommend keep `CopilotToolName.GetReasoningGraph` as a retired member, following `LlmCallStage.RecruiterAssessmentChat`. Deleting it leaves old threads with a blank step label, since stored payloads are not re-validated. The Records force the three constant entries to stay too; that's acceptable for a retired value.
5. **Trim the slice builder here, but don't rename.** Leaving the Compact arm, `(late)` tagging and the commit input would be dead code. Renaming `Reasoning*` types and moving the builder under `assessment-evals/` is churn with no behaviour change, and it collides with P1 topic 1, so it goes to consolidation.
6. **Keep `refIndex`.** It has no reader after this PR until P1 topic 1 lands, which reads it for window bounds. If topic 1 is dropped, remove it in that decision.
7. **Keep `LlmCallStage.WorkbenchReasoningGraph` and its pgEnum value.** Postgres can't drop an enum value cheaply, and `llm_usage` rows carry it for spend history.
