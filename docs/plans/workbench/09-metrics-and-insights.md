# 09 — Metrics and insights (umbrella)

## Goal

Close the loop. `04` writes an append-only event stream and `06` writes durable transcripts; nothing reads either except verification queries and the temporary events page. This series turns them into the three things the business side actually sees: a **behavioral rollup** — one recomputed row of metrics per assessment; a **per-prompt quality score** from a model that judges how well the candidate drove the agent; and a **reasoning reconstruction** — a step-by-step graph of what the candidate was working out and how they architected the solution, rebuilt incrementally from prompts, transcripts, events and commits, with every step anchored to the evidence it was read from. All three surface on the recruiter's assessment page under disclosure V2, labelled advisory, beside the human review, never as a lead-ranking number.

These are the PRs that answer the series' premise: *GitHub shows what was produced; the workbench shows how.* `11` then puts a tool-using assistant on top of all of it so a recruiter can ask questions of one assessment's record instead of reading it.

## Split into three PRs

`09` is large and mixes three independent pipelines and their UI, so it ships as three vertically sliced PRs — each lands its own data, its own Inngest work, and its own recruiter-visible panel, so every merge is visible on its own. The dependency graph is **09a → 09b** and **09a → 09c**; 09b and 09c meet only at 09a's `WorkbenchDisclosure` shape (each appends one field to its `Available` variant) and 09a's rollup row, so they can be built in parallel.

| PR | Doc | Scope |
|---|---|---|
| **09a** | [`09a-metrics-rollup.md`](./09a-metrics-rollup.md) | The **behavioral rollup + the V2 disclosure branch**: `assessment_workbench_metrics`, the rollup trigger at both ingest edges, the debounced `workbench-rollup-metrics` workflow and the final rollup after freeze's late-grace sleep, the pure `computeWorkbenchMetrics`, `audience` on the dashboard builder, the `WorkbenchDisclosure` union, and the first two recruiter components (metrics panel, coverage note) plus the candidate's after-submission mirror. No LLM call. |
| **09b** | [`09b-prompt-scoring.md`](./09b-prompt-scoring.md) | **Prompt quality**: `assessment_prompt`, prompt-row materialization off the daemon edge, the concurrency-limited `workbench-score-prompt` judge, the Gemini free-tier provider route (a second OpenAI-compatible client and a `provider` param on `createStructuredCompletion`), the business transcript loader and terminal-command lister, and the prompt timeline + read-only transcript viewer. Appends `prompts` and `sessions` to `WorkbenchDisclosure.Available`. |
| **09c** | [`09c-reasoning-graph.md`](./09c-reasoning-graph.md) | The **reasoning graph**: `assessment_reasoning_snapshot` (one append-only row per run carrying the cumulative graph, the narrative so far, three source watermarks and a frozen copy of the metrics), an hourly scheduler cron gated on new counted commits that fans out to a per-assessment worker, the compaction/merge/verification helpers, the evidence-anchored judge, the final run sent from freeze, and the decision-flow view. Appends `reasoning` to `WorkbenchDisclosure.Available`. |
| follow-on | [`11-recruiter-assessment-chat.md`](./11-recruiter-assessment-chat.md) | A recruiter chat with read-only tools over one assessment's record — consumes everything 09a–09c write. Its own PR, after all three. |

Implementation order: **09a first**, then **09b ∥ 09c**. `09c` does not depend on `09b`: the graph cites prompts by their `prompt_submitted` event id, not by an `assessment_prompt` row, and `promptQualityMean` is 09a's nullable column that 09b fills later.

---

## Shape of the flow

```text
                    ┌────────── the rollup loop (09a, behavioral metrics) ─────────────────────┐
 both ingest edges ─┤ after the write commits, acceptedCount > 0                               │
   daemon route     │   inngest.send WORKBENCH_METRICS_ROLLUP { assessmentId }                  │
   browser route    │   (dedup id per assessment + minute bucket)                               │
                    │      └► workbench-rollup-metrics  (debounce 60s / assessmentId)           │
                    │            load events + sessions + prompts + worktrees + counted commits  │
                    │            computeWorkbenchMetrics (pure, full recompute)                 │
                    │            upsert assessment_workbench_metrics                            │
                    └──────────────────────────────────────────────────────────────────────────┘
                    ┌────────── the scoring loop (09b, prompt quality) ───────────────────────┐
 daemon route ──────┤ recordWorkbenchPrompts inside the ingest transaction → new prompt ids    │
                    │   after commit: inngest.send WORKBENCH_PROMPT_SCORE { promptId } each    │
                    │      └► workbench-score-prompt  (concurrency 2, retries 2)               │
                    │            load prompt + brief + bounded transcript window               │
                    │            createStructuredCompletion (judge rubric, Gemini or OpenRouter)│
                    │            update row → scored | failed; send one rollup event           │
                    └──────────────────────────────────────────────────────────────────────────┘
                    ┌────────── the reasoning loop (09c, decision flow) ───────────────────────┐
 cron "0 * * * *" ──┤ workbench-schedule-reasoning-snapshots (singleton: skip)                 │
                    │   in-progress workbench assessments with ≥ 3 new counted commits         │
                    │   since their last completed snapshot → step.sendEvent per assessment    │
                    │      └► workbench-snapshot-reasoning (singleton per assessmentId)        │
                    │            claim row (watermarks + metrics copy) → slice → chunk         │
                    │            judge each chunk against the prior graph → verify refs → merge│
                    │            complete row: graph + narrative "up till now"                 │
                    └──────────────────────────────────────────────────────────────────────────┘

 freeze-repository.ts (submit / cancel) ── terminate-sandbox (02) ── sleep 15 min late grace
     ── final-metrics-rollup (09a) ── send final reasoning snapshot (09c, ignores the commit gate)
 load-assessment-dashboard.ts ── V2 branch, audience-aware ── workbench section
     (business: always; candidate: after submission)
```

The three loops are independent and each is idempotent in its own way. The rollup is a full recompute keyed on `assessmentId`, so a duplicate run writes the same row. The score is one-shot per prompt, dedup'd on `promptId`. The reasoning snapshot is append-only with a unique `(assessmentId, sequence)`, so a raced claim fails loudly and the graph is never written twice. None of them ever blocks ingestion, a turn, or a submission.

---

## Key decisions (series-wide)

- **Full recompute, debounced, idempotent.** The rollup reads the whole event stream and writes one row; a duplicate run is a no-op. Incremental *counters* would drift when a paused daemon flushes days-old events out of order (`04`). The reasoning graph is the one incremental artifact, and it is incremental in a different sense: it never re-counts anything, it appends nodes with explicit watermarks, and a late-arriving event is tagged as such for the judge rather than silently re-summed.
- **Triggers fire after the write commits.** The daemon telemetry route wraps ingest and transcript persistence in one transaction; `inngest.send` sits in the route after the transaction resolves, never inside the service, so a rollup or a score never starts against rows that were rolled back.
- **The prompt is the work product; its text lives once.** `assessment_prompt` never copies the text; the `prompt_submitted` event payload is the single source, and every reader — scorer, slice builder, chat tool — reads it back from the event.
- **Advisory only; nothing here ranks leads.** Metrics are tiles, scores carry their rationale, the graph carries its evidence, and no aggregate ever becomes a lead-list column or a filter (the README's "absence is neutral" constraint applied to presence).
- **Evidence-anchored reasoning is the one judge that can verify its citations.** The prompt scorer judges untrusted text with nothing external to anchor to. The reasoning judge may only cite the event ids, transcript ordinals and commit SHAs it was shown; a pure verifier drops anything else, and a node with no surviving evidence does not exist. That is why the graph can carry more weight than the score, and why its language is still descriptive, never evaluative.
- **Disclosure is the return type; the candidate mirror is after submission.** `AssessmentDashboardV2` grows a `workbench` field; V1 is untouched. The candidate's own copy is a distinct `PendingSubmission` variant until they submit, so a component cannot leak a live peek (dwell timers and prompt padding are gameable mid-assessment).
- **Cheap model where the artifact is small, ZDR route where it echoes the repository.** The prompt score judges a sentence and a bounded window and defaults to the Gemini free tier; the reasoning judge and the recruiter chat see paths, commands, edit shapes and agent text at high density and stay on OpenRouter's `data_collection: deny` + `zdr: true` body. Only the prompt-score stage ever routes to Gemini, and one env var routes it back.
- **Cost is `bigint` nano-dollars** (`reportedCostNanoUsd`, settled in `06`), summed exactly for session summaries.
- **Retention follows the person, not a timer.** Events, prompts, metrics, snapshots and chat threads cascade from `assessment` → `candidate_profile`; only heartbeat compaction is a (deferred) candidate for a cron, modelled on business-platform `09-operations`' delivery purge, never a blanket TTL.

---

## Rejected alternatives

- **One monolithic PR.** Three pipelines, two LLM judges, a provider abstraction, a schema with three tables and a disclosure change is not reviewable in one sitting, and nothing is visible until all of it lands. Vertical slices make every merge demonstrable.
- **Splitting by layer (all schema, then all workers, then all UI).** Nothing recruiter-visible until the last PR, and the UI PR would carry three unrelated panels.
- **Metrics computed on read (the `07` pattern).** `07`'s derive from tens of rows; these derive from tens of thousands of events per assessment. Precomputed rollup, read-path row.
- **Computing the reasoning graph on every rollup.** A model call per debounced batch is an order of magnitude more spend than the commit-gated cron, for a graph that changes meaningfully only when work lands.
- **Storing prompt text on `assessment_prompt`.** Two copies of the same string to keep in sync.
- **Scoring inline in `recordSessionEvents`.** An LLM call on the ingest path blocks a daemon flush behind provider latency.
- **Citations for the prompt score.** There is nothing external to cite — the judged artifact is the untrusted text itself. Hence advisory-only; the reasoning graph is where citations belong.
- **A live candidate mirror.** Invites gaming the dwell timer and padding prompts mid-assessment.
- **A blanket TTL on events.** Could erase an assessment's audit trail before its final rollup or final snapshot.

---

## Open questions

- **Per-assessment spend attribution.** `llm_usage` has no `assessmentId`, so per-assessment scoring, graph and chat spend is an estimate. A correlation column on `llm_usage` is a business-platform ledger change, not this series'.
- **Surfacing integrity mismatches.** `04`'s cross-checks (heartbeats with no connected daemon, `pushedShas` GitHub never saw, `file_saved` lines larger than the diff) are computable in 09a. Showing them to recruiters invites over-reading noise; recommended as a follow-up, admin-only first.
- **Calibration.** The prompt scorer and the reasoning judge should both be calibrated against human-annotated sessions before carrying more than advisory weight. Collecting a golden set is an ops task.
- **Gemini free-tier data retention** (09b). No ZDR on the free tier; acceptable for the low-stakes prompt-score stage as an opt-out default, never for anything else. A deliberate policy call before real candidates.
- **Prompt-count OR-gate for the reasoning cron** (09c). The commit gate misses prompt-heavy, commit-light work until the final run. An `≥ 8 new prompts` OR-gate is cheap to add if it shows up in practice.
- **Model picker** (from `06`). If candidates can choose the agent model, prompt-quality comparability weakens; the graph is less affected (it describes, it does not grade).
- **`reviewAfterTurnRate` threshold and denominator** (09a). Judgement calls worth calibrating against real sessions.
- **Heartbeat compaction.** Deferred with `04`; if added, a daily cron deleting `workbench_heartbeat` events older than N days *whose assessment has a final rollup*.

---

## Verification

Each sub-doc carries its own verification section. End to end, once all three merge: open a workbench, run a few prompts and turns, edit and save a file, review the diff, run a command, push three commits; within a minute the metrics row reflects the events; each prompt scores with four dimensions and a rationale; on the next hour boundary a reasoning snapshot appears whose nodes cite only real event ids, ordinals and SHAs and whose narrative reads as a description, not a grade. Submit; ~15 minutes later the final rollup and the final snapshot (`isFinal`) have both landed against the terminated sandbox. As the candidate, nothing is visible before submit and the same panels are visible after. `rg "recordLlmUsage" workers/activities/workbench` returns nothing.
