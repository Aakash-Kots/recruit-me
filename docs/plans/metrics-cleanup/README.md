# Metrics and evals cleanup: plan series

This series fixes the performance problems and bugs found by a read-only audit of the metrics, telemetry, capture and eval code on 2026-09-26 (main `5163e4e`; the docs are checked against `8d1c931`, and P4 against `60b8edf` after A1 moved the copilot helpers). The audit covered:
- the assessment evals R1–R3 (`src/server/services/assessment-evals/`);
- 09a metrics rollup and 09b prompt scoring;
- the 09c reasoning graph;
- telemetry and session events;
- own-harness capture (hooks, CLI, editor extension);
- the Inngest and LLM plumbing they share.

The first priority is **performance, with bugs fixed in parallel**. Cleanup that is only about structure (deduplication, dead code, deletions that need a product decision) is listed under [Later](#later-not-planned-yet) so the audit isn't lost. It has no plan docs yet.

Each PR has its own doc. Where a PR doc and this README disagree, the PR doc wins.

## PRs

### Performance

| Doc | PR | What it fixes |
|---|---|---|
| [P1](p1-ai-collaboration-eval-latency.md) | `perf(evals): load one window per digest step and drop the snapshot wait` | R2 reloads and re-renders the whole agent session for every window (O(windows²)). R2 also waits up to about 10 minutes for the final reasoning snapshot, which it uses only as context it can't cite. |
| [P2](p2-reasoning-graph-removal.md) | `refactor(workbench): remove the 09c reasoning graph` | Deletes the reasoning graph now that the platform evals cover it. It removes:<br>• the hourly cron that scans every instrumented assessment forever;<br>• up to 8 full-history reads and 6 LLM calls per run;<br>• R2's wait of up to 10 minutes;<br>• 2 queries per dashboard load and per copilot search.<br>The org board's Approach card goes with it. Drops `assessment_reasoning_snapshot`, which needs a migration. |
| [P3](p3-ingest-hot-path.md) | `perf(harness): trim the Claude hook ingest and rollup source queries` | The Claude hook ingest makes about 12 DB calls per hook, including a 09b prompt scan on every hook. The metrics rollup makes two queries it doesn't need. |
| [P4](p4-copilot-prompt-reads.md) | `perf(copilot): read prompts from events instead of the full disclosure` | Copilot `list_prompts` and `search` run the full 9-query workbench disclosure load just to get prompts. |

### Bugs

| Doc | PR | What it fixes |
|---|---|---|
| [B1](b1-structured-completion-model-routing.md) | `fix(ai): let structured-completion callers choose model routing` | `createStructuredCompletion` always tries union-alpha first, and no caller can opt out. This causes four problems:<br>• Every model bakeoff arm was really union-alpha.<br>• Adjudication escalation does nothing.<br>• Every judge's model, reasoning effort and strict schema apply only on fallback.<br>• Candidate resumes, diffs and transcripts go out without the ZDR and no-data-collection settings. |
| [B2](b2-harness-hook-idempotency.md) | `fix(harness): stable client event ids for unkeyed claude hooks` | Nine hooks with no discriminator get a random client event id, so a redelivered hook inserts a second row. `SessionEnd` and `SubagentStop` also reopen a closed session. |
| [B3](b3-extension-first-save-diff.md) | `fix(extension): diff each save against the file on disk` | The VS Code extension counts the first save of any file as the whole file added, and counts Claude's on-disk edits as manual on the next save. This inflates `manualLinesChanged` and the `(+a/−r)` save lines that the R2 judge reads. |
| [B4](b4-eval-and-workbench-small-fixes.md) | `fix(evals): rerun reset, workbench error codes and eval doc drift` | A small bundle: a re-run keeps a stale `promptVersion`, workbench errors use string literals instead of their enum, and some docs have drifted. |
| [B5](b5-harness-cli-capture.md) | `fix(harness): keep committed-capture agent data off /telemetry` (Part 1), then retire or fix `harness-cli` capture (Part 2, D5) | `harness-cli` capture has several problems:<br>• It is stale: V3 hooks only, no sub-agents, a drifted hook table.<br>• It can double-capture on committed repos.<br>• `status` wipes the last push result.<br>• It crashes in git worktrees.<br>`@recruit-me/cli` has never been published, so no candidate has CLI data. |

## Order and parallelism

- **Start together.** P1, P4, B1, B3 and B4 can go in any order. Their only overlaps are the one-line conflicts noted below.
- **P2** carries P1's topic 2 (dropping R2's snapshot wait and narrative), because it can't compile without it. If P2 lands first, P1 ships topic 1 only. Both edit `build-reasoning-slice.ts`, so whichever lands second rebases. P2 also shifts P4's query counts and removes one B1 call site.
- **P3 and B2** both edit the Claude hook ingest (`ingest-claude-hook-event.ts`, `map-claude-hook-event.ts`). Land one, then rebase the other.
- **B5 Part 1** also touches `server/routes/harness.ts`. On committed-capture assessments it strips agent sessions and transcript rows from `/telemetry` batches rather than dropping them, because the editor extension posts to the same route with the same token. Land it after or with P3.
- **B1** adds one `routing:` line to the R2 digest and rollup, which P1 also edits. Whichever lands second resolves a one-line conflict.
- **B5 Part 2 (Option A)** lands with candidate-cli 03, so the helpers it keeps still have callers.
- **09b removal** (not planned yet) will reuse P4's event-based prompt loader and remove what's left of P3's interim prompt gate. Land P3 and P4 first.

## Decisions that affect these docs

| Decision | Affects | Status |
|---|---|---|
| **D2: the 09c reasoning graph** | P2, P1 topic 2, B4 (b) dropped | **Decided: delete it entirely** (2026-09-26). The platform evals replace it |
| **D5:** retire `harness-cli` capture, or fix it | B5 Part 2 | Open. B5 recommends retiring it (Option A) |
| **Union-alpha routing per product caller** | B1 Decision 2 | Open. B1 ships today's behaviour except for the bakeoff and escalation. It recommends `ModelOnly` for the evals, adjudication and the resume and claim stages |
| **Pre-09a prompts in the timeline** | P4 | Open. A LEFT JOIN shows them as "Not yet scored"; an INNER JOIN hides them as today. P4 recommends LEFT |
| **Timed `time_management`: build it or drop it** | B4 (e) | Open. B4 recommends building it in its own PR |
| **09b prompt scoring is removed** | P3, P4 | Decided. Removal is a separate PR |
| **The Approach card on the org assessment board** | P2 | Open. It is built entirely on the graph. P2 recommends deleting it, which leaves Delivered and Working with AI; R3 covers the same ground |

## Later (not planned yet)

The rest of the audit, kept here so it isn't lost. Each item needs its own plan doc before work starts.

### Product decisions that gate deletions
- **D1, the 09b rip-out.** Delete:
  - 5 services, 3 activities, the `score-prompts` workflow, 9 helpers, `prompt-dimension-bars` and 9 test files;
  - `assessment_prompt`, `prompt_score_status` and `assessment_workbench_metrics.prompt_quality_mean`.

  Keep the `llm_call_stage` value `workbench_prompt_score` for historical rows. A1 replaces the prompt-score displays.
- **D3, telemetry kinds.** 29 of the 45 session-event kinds are read only by the temporary org events page (`src/app/org/[orgSlug]/assessments/[assessmentId]/events/`, about 1k lines). Decide whether to stop capturing them and whether to keep that page.
- **D4, legacy setup code.** The one-liner/setup-token path from before 08a and the Copilot provenance scaffolding can go once no pre-08a own-harness assessments are live.
- **D6, write-only columns.** Several `assessment_code_edit` columns (the hashes, `proposedPatch`, `toolUseId`, `promptId`, `toolName`, `provider`) and the code that fills them; the settings and cache-token columns on `assessment_agent_session`.
- **D7, activity pass-throughs.** 43 of the 81 activity files are pure pass-throughs. Replace them with one `withInngestErrors(fn)`, which needs a change to `.claude/rules/inngest.md`.
- **D8, offline-eval naming.** Rename the offline search and claims "eval" tooling (`scripts/eval`, `src/server/services/eval`, `helpers/eval`, `helpers/bakeoff`) so it stops colliding with assessment evals, and delete `scripts/eval/probe-prompt-cache.ts`.
- **D9, disclosure branches.** Collapse the V3/V5/V6/V7 own-harness branches if no older assessments are live.

### Consolidation
- **One cited-completion loop.** Four copies remain after P2: `run-evidence-key-judge`, `judge-code-quality`, `digest-ai-collaboration-window` and `roll-up-ai-collaboration-session`. Along with it:
  - one `EVAL_COMPLETION_DEFAULTS`;
  - one retry-feedback type and one retry renderer.
- **One evidence-key module and verifier core.**
  - `to-eval-evidence-key` wraps `to-reasoning-evidence-key`.
  - There are four citation verifiers.
  - Merge `resolve-eval-evidence-keys` with `resolveAssessmentEvidence`, which A1 moved to `assessment-activity/resolve-assessment-evidence.ts`.
- **One `loadAssessmentActivity`** for the session-event select and its unsafe cast. Split what's left of `build-reasoning-slice.ts` after P2 (R2 is its only caller).
- **Inngest boilerplate:**
  - 10 copies of `to-inngest-error`;
  - the eval workflow options block (3 copies);
  - the run-requested event (3 copies);
  - the running-attempt guard (4 copies);
  - settle/fail/store → one transition;
  - the unused query in `claim-eval-run`.
- **Smaller duplicates:**
  - the GitHub compare setup (`fetch-review-diff`, `list-submission-commits`);
  - `WorkbenchMetrics` copied field by field in 3 places;
  - `toMedian`/`toMean` (3 copies) and `clipText` (5 copies);
  - about 40 one-line `to-<enum>.ts` files;
  - bare V5/V6 disclosure literals and 8 inline `=== V1` checks.
- **Harness code:**
  - `map-claude-hook-event.ts` could go from 853 to about 550 lines;
  - the telemetry POST client is written 3 times (`harness-cli`, the sandbox daemon, the extension);
  - the hook table in `constants/harness.ts` would shrink with defaults.
- **Judge inputs.** The R2 judge receives the same counts in both `<metrics>` and `<turn_features>`.

### Dead code
- `WORKBENCH_UNCOMMITTED_WARN_MS`, and `ASSESSMENT_EVAL_CATALOG[*].question`.
- The unread heartbeat fields `visible` and `activeSurface`, plus `TelemetrySurface` and `to-telemetry-surface`.
- `describePreferredHarness`, which only tests use.
- About 20 types that are exported but used only in their own file (`types/assessment-evals.ts`, `types/workbench.ts`, `types/eval.ts`).
- Mutation in `summarize-agent-edit-retention.ts`.
