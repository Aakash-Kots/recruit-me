# PR 4 — Ranking and Efficiency

Part of [README](README.md). The build plan for the fourth PR of the series, checked against `main` at `448ca0a`. The design is [07](07-ranking.md). The candidate report ([08](08-candidate-report.md)) is the next PR, not this one.

`feat(evals): rank a role assessment's cohort`

After this PR:

- each role assessment's **Candidates** tab ranks its submitted candidates into tier lanes (Top tier, Strong, Mixed, Weak), with tied candidates shown as "joint" and ordered by Efficiency;
- the ranking is a pure function over Code and Steering results and frozen session metrics, computed on read. Nothing about a rank is stored;
- **the calibration state is gone**: Steering's levels show everywhere Code's do, and it counts in the ranking;
- a role assessment has a **weight preset** (Balanced, Shipping-focused, Senior / ownership), picked in the setup wizard or on the Candidates tab;
- a cohort under 5 submitted candidates shows levels, not ranks;
- a candidate graded on an older prompt or profile is marked, with the existing re-run;
- a criterion almost nobody meets, or almost everybody meets, is flagged above the lanes.

Must-have gates, Outcome, Ownership, the agent baseline and the report are not in this PR (see [Out of scope](#out-of-scope)).

## Decisions made for this PR

Taken 2026-10-11, ahead of writing this doc:

1. **Calibration is removed, and Steering ranks untuned.** `ASSESSMENT_EVALS_RELEASED`, `isEvalReleased` and every "In calibration" branch are deleted, not just extended to Steering. Validation is deferred. Steering's prompts and thresholds can be tuned later, and a candidate graded before a tuning change reads as stale through the existing prompt-version check.
2. **The noise band is ±5 composite points**, a placeholder until validation measures run-to-run spread.
3. **The cohort view is Draft B, "tier lanes"** ([Cohort view](#7-the-cohort-view)).
4. **The preset is picked in both places**: the setup wizard and the Candidates tab.

## Corrections to 07

Read these before building.

1. **[09](09-validation.md)'s release gate goes with the calibration state.** 09 now tunes shipped evals; a prompt change re-runs fixtures once they exist ([01](01-foundation.md#no-calibration-state)).
2. **The presets barely differ until Outcome and Ownership land.** Renormalised over Code and Steering only:

   | Preset | Code | Steering |
   |---|---|---|
   | Balanced | .5 | .5 |
   | Shipping-focused | .5 | .5 |
   | Senior / ownership | .6 | .4 |

   So 07's "Changing the preset reorders its cohort" holds only between Senior and the other two for now. The picker shows the effective weights ("Code 50% · Steering 50%") so nobody expects more than it does.
3. **The cohort view is the Candidates tab, not Insights.** PR 2 Correction 5 said 07 would replace `sortCohortRows`. It doesn't. The Insights cohort table (`brief-cohort-table.tsx:98`) is a per-eval browse table, sortable by one eval, and it stays as it is. The ranking goes on the Candidates tab, which is where a recruiter decides who moves on.
4. **Ranking runs on the client, from inputs loaded on the server.** 07 says "computed on read". `rankRoleAssessmentCohort` is a pure `src/lib` helper, so the client component calls it with the optimistic preset. A preset change re-ranks the lanes at once, with no round trip ([components rules](../../../.claude/rules/components.md)). The server loads only the inputs.
5. **AI spend is known only on company-paid keys.**
   - `assessment.ai_spent_nano_usd` is incremented only by the key proxy (`record-candidate-ai-spend.ts:22`). On a candidate's own key it stays 0, which is unknown, not free.
   - 07's fallback, "turn token counts × model price", would be new code: captured turns have token counts (`agent_turn`, `schema.ts:3746`), but nothing prices them today.
   - So spend is an Efficiency figure only when `aiKeyProviders` is non-empty. Otherwise it's left out. The token-pricing fallback is out of scope.
6. **Time used is a timed-assessment figure only.** A take-home's `startedAt` may be null, and a take-home spans days, so "time used vs. the limit" means nothing there. It's left out for take-homes, not zeroed.
7. **Frozen metrics are read from the record Steering graded.** No batch loader exists: `loadRecordMetrics` (`load-record-metrics.ts:22`) takes one record. Each Steering run pins `session_record_id` (`schema.ts:1823`). The cohort loader reads metrics for those records in one query, so Efficiency and Steering always describe the same frozen session.
8. **The severity weights and issue count ship here,** as PR 2 Correction 5 moved them. They're computed on read from the stored `issues`, never stored.
9. **Criterion ids are per attempt, so criteria health groups by text.** Role-assessment criteria have no id. `C1…Cn` are pinned per attempt by index (`to-pinned-success-criteria.ts:14`), and an edit bumps the role assessment's version. Health groups verdicts by the pinned criterion's text, so an edited criterion starts a fresh count.
10. **Criteria health reads the Code reviewer's verdicts until Outcome lands.** Those are read from the code, not run, so the banner says so: "Read from the code, not run".
11. **The preset is not content.** It changes how results are read, not what a candidate was asked. It doesn't bump the role assessment's version, and attempts don't pin it (`update-role-assessment.ts:39-42` pins settings at send; the preset is read live).
12. **The ranked card's sub-components get their own files.** `CandidateIdentity` and `CandidateDecision` are private in `role-candidate-cards.tsx` (`:123`, `:275`). The rules say an imported sub-component moves to its own file, so they become `candidate-identity.tsx` and `candidate-decision.tsx` beside it.
13. **A run has no `result` jsonb.** `assessment_eval_run` stores `level`, `dimensions`, `issues`, `criteria` and `coverage` as separate columns (`schema.ts:1774`). `isEvalUpstreamChanged` also needs the run's `upstream_attempts` and every head run's `{ runId, eval, status, attempt }`.
14. **The gap after submission.** `createEvalRuns` inserts a pending row per pinned eval only when the Inngest job runs. A collected attempt with pinned evals and no run rows at all counts as evals running. When some rows exist, an eval without one is missing.
15. **Simulation role assessments aren't ranked.** They have no Code or Steering runs, so their Candidates tab stays as it is, and the wizard hides the ranking field.
16. **Copilot carries the preset through.** `resolveSettingsEdit` (`build-action-tools.ts:371`) builds settings field by field, so it copies the current preset. A copilot edit confirmed after a preset change on the tab writes back the older preset, the same race `aiKeyProviders` has today.

## Scope

### 1. Remove calibration

Every eval shows its level and counts. Deleted:

- `ASSESSMENT_EVALS_RELEASED` (`assessment-evals.ts:431`) and `is-eval-released.ts`;
- `isInCalibration`: `ReleasedEvalRunView` and `CalibratingEvalRunView` merge into one `CompletedEvalRunView`, and `ReleasedEvalRunState` and `CalibratingEvalRunState` into one `CompletedEvalRunState`;
- `EvalDistributionBucket.InCalibration` and its label;
- `toEvalCalibrationLevels`, `EvalCalibrationLevels` and the `calibrationLevels` props threaded through the report (`load-assessment-evals.ts`, `eval-report-panel.tsx`, `eval-report-scorecard.tsx`, `eval-report-about.tsx`);
- the managers-only `CalibrationOnlyData` disclosure (`eval-report-about.tsx:116-245`). It renders for every Steering run, not just calibrating ones, so it needs an explicit deletion. Managers lose its debug facts (session record id, upstream attempts, raw incidents); prompt versions stay in About;
- the inspector's "Calibration only" label (`eval-inspector.tsx`) and the tour's calibration copy (`onboarding-tour.ts:185,192`).

Kept: the "stored result is incomplete" guard (`to-assessment-eval-run-view.ts:248-257`) and `levelIndex === -1 → Failed`. A completed Steering run always has a level (`steering-scoring.ts:465-482` settles `not_assessable` when no dimension has one), so the guard can't fire for Steering.

The "Partial evidence" pill (`eval-report-verdict.tsx:109`) rendered only in the calibration branch. It moves into the level row.

On screen, Steering tiles (now with the radar), the report verdict and scorecard, cohort cells, earlier attempts, the inspector and Insights distributions all show levels.

### 2. Enums, constants and types

**Enums,** in a new `src/lib/enums/ranking.ts`:

| Enum | Values | Stored? |
|---|---|---|
| `RankingWeightPreset` | `balanced`, `shipping_focused`, `senior_ownership` | Yes: pgEnum `ranking_weight_preset`, same values |
| `RankingTier` | `top`, `strong`, `mixed`, `weak` | No |
| `RankingConfidence` | `high`, `medium`, `low` | No |
| `CohortUnrankedReason` | `evals_running`, `no_eval_result` | No |

**Constants,** in a new `src/lib/constants/ranking.ts`:

- `RANKING_WEIGHT_PRESETS: Record<RankingWeightPreset, Partial<Record<AssessmentEval, number>>>`, with 07's values for all four evals (Balanced `.35 / .25 / .25 / .15`, and so on). Only evals with a result are read, so Outcome and Ownership weights sit unused until they exist.
- `RANKING_WEIGHT_PRESET_LABELS`.
- `RANKING_MIN_COHORT = 5`.
- `RANKING_NOISE_BAND = 5`, in composite points.
- `RANKING_TIER_CUTOFFS`: the share of the cohort ranked above a candidate. Under `0.15` is Top tier, under `0.5` Strong, under `0.8` Mixed, and the rest Weak. That's 07's "top 15%, next 35%, next 30%, rest".
- `RANKING_CONFIDENCE_THRESHOLDS`: an unknown share under `0.15` is high, under `0.4` medium, otherwise low.
- `CODE_EVAL_ISSUE_SEVERITY_WEIGHTS: Record<CodeEvalIssueSeverity, number>`: high `3`, medium `1`, low `0.25`.
- `CRITERIA_HEALTH_MIN_CANDIDATES = 5`, `CRITERIA_HEALTH_MISSED_SHARE = 0.9`, `CRITERIA_HEALTH_MET_SHARE = 0.95`.

**Types,** in a new `src/lib/types/ranking.ts`:

- `CohortCandidateInput`: one collected attempt's ranking inputs. Assessment id, role candidate id, the head's runs with their staleness, the results (`CohortCodeResult`, `CohortSteeringResult`, each `null` when missing), Efficiency inputs, and Code's verdicts with the pinned criterion text. Name and avatar come from the grid row, not here.
- `RankedCohortCandidate`: tier, rank, `isTied`, per-eval percentiles, composite, confidence, `EfficiencyFigures`, and version marks.
- `RankedCohort`: a union on `isRanked`. Ranked carries `{ rankedOn, candidates, unranked, criteriaHealth }`; not ranked carries `{ submittedCount, unranked }`. `rankedOn` is the evals that counted, for the header ("Ranked on Code + Steering").

### 3. Efficiency

`computeEfficiency(input): EfficiencyFigures` in `src/lib/helpers/ranking/compute-efficiency.ts`. Pure, no model. Each figure is `null` when unknown:

| Figure | Rule | Unknown when |
|---|---|---|
| `timeUsedShare` | `min((submittedAt − startedAt) / timeLimit, 1)`; a time-expired attempt is `1` | take-home, or `startedAt` null (Correction 6) |
| `aiSpentUsd` | `ai_spent_nano_usd / 1e9` | no company-paid keys (Correction 5) |
| `failedTurnShare` | `(failed_turn_count + interrupt_count) / prompt_count` | no record, or `prompt_count` is 0 |
| `wastedAgentShare` | `agent_lines_reverted / (kept + rewritten + reverted + unknown)` | no record, or no agent lines |

`timeUsedShare` uses the same rule as `summarizeCohortTime` (`summarize-cohort-time.ts:62`). The minutes calculation inline in its private `summarizeTimedRows` (`:25`) moves into `compute-efficiency.ts` as `toMinutesUsed`, and `summarize-cohort-time.ts` imports it, so there's one definition.

### 4. The ranking function

`rankRoleAssessmentCohort({ candidates, preset }): RankedCohort` in `src/lib/helpers/ranking/rank-role-assessment-cohort.ts`. Pure. Its helpers stay private to the file. Step by step:

1. **Who ranks.** A candidate ranks when they've submitted, none of their evals is `pending` or `running` (or has yet to get a run row, Correction 14), and at least one eval has a usable result. Anyone else goes to `unranked` with a reason. Waiting for running evals stops ranks from shuffling while results land.
2. **Small cohort.** Fewer than `RANKING_MIN_COHORT` ranked candidates sets `isRanked: false`. No percentiles, tiers or ranks are computed, and the view shows levels.
3. **Per-eval scores**, for each candidate with that eval's result:
   - **Code:** order by level (highest first), then by severity-weighted issue count (lowest first), using `CODE_EVAL_ISSUE_SEVERITY_WEIGHTS`. A pre-PR-2 run with `issues: null` takes the median count of its level, so unknown is neither rewarded nor punished.
   - **Steering:** the mean `weightedScore` of the dimensions that have a level, so a dimension with fewer than `STEERING_MIN_COUNTED` incidents is left out, as in the level rule. Equal weights across the three dimensions.
   - An eval with fewer than `RANKING_MIN_COHORT` scored candidates drops out of the composite for everyone.
4. **Percentiles.** Within each eval: `100 × (below + 0.5 × (equal − 1)) / (n − 1)`. The best is 100, the worst 0, and equal scores share the average.
5. **Composite.** The weighted mean of the candidate's available percentiles, the preset's weights renormalised over them (07 → Composite).
6. **Confidence.** The unknown share is the weight-averaged unknown share across the evals that counted for the cohort:
   - a missing eval counts as `1`;
   - Code counts as `0`;
   - Steering counts as unknown incidents ÷ (counted + unknown), summed over its dimensions, and as `1` if its coverage says the cost cap was hit.

   It maps to `RankingConfidence` through `RANKING_CONFIDENCE_THRESHOLDS`.
7. **Ties.** Sort by composite, highest first. The first candidate not yet grouped leads a tie group, which takes everyone within the tie distance of the leader. The tie distance is `RANKING_NOISE_BAND × (1 + the larger unknown share of the pair)`. Groups don't chain, so A ≈ B and B ≈ C doesn't make A ≈ C unless C is within the leader's distance.
8. **Rank and tier.** Each group's members share a rank (the group's starting position: "joint 1st", then "3rd") and the tier computed for the leader's position, so a tie never straddles a tier line.
9. **Efficiency tie-break.** Within a group, order by an efficiency score: the mean of the candidate's cohort percentiles over their known Efficiency figures, where lower is better. Candidates with no known figure come last in their group, then they're ordered by composite. Efficiency never moves anyone across a group.
10. **Version marks.** `isEvalPromptStale` (`is-eval-prompt-stale.ts:16`, which also checks the Code profile version) and `isEvalUpstreamChanged` (`is-eval-upstream-changed.ts:14`) flag each eval on the candidate. The loader computes them. A marked candidate is still ranked. The mark is what keeps the comparison from being silent.

### 5. Criteria health

`findCriteriaHealthFlags(candidates): CriteriaHealthFlag[]` in `src/lib/helpers/ranking/find-criteria-health-flags.ts`. Pure.

- Groups the ranked candidates' Code criterion verdicts by the pinned criterion's text (Correction 9).
- Counts `met`, `partly_met` and `missed`. `not_applicable` and `unverified` drop out of the denominator.
- Flags a criterion with at least `CRITERIA_HEALTH_MIN_CANDIDATES` counted verdicts where `missed` is at least 90% ("Almost no one meets this…") or `met` is at least 95% ("Almost everyone meets this. It may be too easy to tell candidates apart.").
- Most-missed first, at most 3 flags.

### 6. Loading the cohort

`loadRoleAssessmentCohort({ organizationId, roleAssessmentId, actorUserId, database? }): Promise<CohortCandidateInput[]>` in a new `src/server/services/ranking/load-role-assessment-cohort.ts`. Member-level, like `loadRoleGrid`. It takes each candidate's latest attempt on the role assessment (newest `invitedAt`, the same rule as `buildRoleGridRows`, `build-role-grid-rows.ts:13`), keeps the collected ones, and loads:

- **Full Code and Steering runs on the submitted head:** id, attempt, status, level, dimensions with rates, issues, criteria, coverage, versions, upstream attempts and session record. `readLatestEvalRunsByAssessmentId` (`helpers.ts:46`) returns only levels and versions, so a sibling `readHeadEvalRunsForRanking` beside it makes a wider select with the same `submissionHeadSha = headSha` join.
- **The attempts' timing and spend columns:** `format`, `timeLimitMinutes`, `startedAt`, `submittedAt`, `collectionReason`, `aiKeyProviders`, `aiSpentNanoUsd`, `successCriteria`.
- **Frozen metrics** for the Steering runs' pinned session records (Correction 7). A new `loadRecordMetricsByRecordId({ sessionRecordIds, database? }): Promise<Map<string, CaptureMetricValues>>` sits beside `loadRecordMetrics` in `load-record-metrics.ts`, with the same filter (kind Metric, `runId` null) and the same `toCaptureMetricValues`.

### 7. The cohort view

On `.../[roleAssessmentId]/candidates/`. `RoleAssessmentCandidatesPanel` calls `loadRoleAssessmentCohort` beside `loadRoleGrid` and passes the inputs and the preset down.

**Draft B, tier lanes:**

```text
Candidates                                        Weights: Balanced ▾
Ranked on Code + Steering · 8 submitted           Code 50% · Steering 50%

⚠ Almost no one meets "Retries failed jobs" (7 of 8 missed).
  Read from the code, not run.                                       Dismiss

TOP TIER · 2 ──────────────────────────────────────────────────────────
 ┌──────────────────────────────────┐ ┌──────────────────────────────────┐
 │ Priya Raman          joint 1st ≈ │ │ Marco Liu            joint 1st ≈ │
 │ Code     ████████▉   91          │ │ Code     ████████▊   88          │
 │ Steering ████████▍   84          │ │ Steering ████████▉   89          │
 │ 52 min of 90 · $1.80 · ●●●       │ │ 71 min of 90 · $3.10 · ●●○       │
 └──────────────────────────────────┘ └──────────────────────────────────┘
STRONG · 2 ────────────────────────────────────────────────────────────
 (cards, as above)
MIXED · 3 ─────────────────────────────────────────────────────────────
 Leo Brandt 5th  ·  Ines Duarte 6th  ·  Tom Becker 7th    (collapsed)
WEAK · 1 ──────────────────────────────────────────────────────────────
 Ada Mensah 8th                                           (collapsed)

In progress (2)  ·  Not sent (4)
```

- **Header:** "Ranked on {evals} · {n} submitted", the preset picker and the effective weights (Correction 2). Members see the preset as text; only managers get the picker.
- **Criteria-health banner:** the flags from §5. Dismissing hides it for the visit only, in client state.
- **Lanes:** Top tier and Strong are open as cards. Mixed and Weak are collapsed to one line of names and ranks, and open on click. An empty lane isn't drawn.
- **Ranked card:**
  - name and link, using the existing card's `CandidateIdentity`;
  - rank, with `≈` and "joint" when tied;
  - one percentile bar per eval that counted;
  - an Efficiency line: time used ("52 min of 90", timed only), AI spend (company-paid keys only) and the confidence dots;
  - the `↻` version mark with a tooltip naming the eval;
  - the accept/reject control, using the existing `CandidateDecision`.

  `CandidateIdentity` and `CandidateDecision` move to their own files (Correction 12) rather than being copied.
- **The card links to the person page,** where the existing Re-run sits. The ranked card adds no re-run button of its own.
- **In progress:** sent but not submitted, or submitted with evals running ("Evals running"). These use the existing cards.
- **Not ranked:** submitted with no usable result ("No eval result"). Existing cards, below the lanes.
- **Not sent:** unchanged.
- **Small cohort:** "Not ranked yet: ranking starts at 5 submitted candidates (3 so far)." The submitted candidates show in the existing cards, with their level cells.
- **The filter bar** filters what's shown, never what's ranked. Ranks are computed over the whole cohort first, so filtering to `lang=go` doesn't renumber anyone.
- **`loading.tsx`** gains a lane-shaped skeleton: a header row, one open lane of two cards, and one collapsed lane.

Files, under `candidates/components/`:

- `ranked-cohort.tsx`: the header, banner and lanes, as named sub-components;
- `ranked-candidate-card.tsx`: one ranked card;
- `ranking-preset-picker.tsx`: the picker, controlled.

`RoleAssessmentCandidateList` holds `useOptimisticAction` over the preset, so the picker and the lanes share the optimistic value, and renders `RankedCohort` in place of the "Sent" group. A simulation role assessment keeps today's Sent and Not sent groups.

### 8. The preset

**Schema:** a `ranking_weight_preset` pgEnum and a `ranking_weight_preset` column on `role_assessment`, not null, default `balanced`. `RankingWeightPreset` mirrors it with a "Mirrors the pgEnum" comment, like `AssessmentKind` (`enums/assessments.ts:110`).

**In the wizard:** a "Ranking weights" radio group at the bottom of the Evals step, in a new `src/app/org/[orgSlug]/components/assessment-ranking-fields.tsx`, matching `assessment-follow-up-fields.tsx`. Each option shows its weights over the evals that exist today. The setting is threaded through the usual places:

- `roleAssessmentSettingsSchema` (`schemas.ts:1725`), `RoleAssessmentSettingsDraft` (`types/assessments.ts:1189`) and `toRoleAssessmentSettings[Draft]`;
- `ROLE_ASSESSMENT_DEFAULT_SETTINGS` (`constants/assessments.ts:204`) and `ROLE_ASSESSMENT_SETTING_SETUP_STEPS` (`:175`), mapped to the Evals step;
- `toRoleAssessmentColumns` and `toRoleAssessmentSummary` (`services/roles/helpers.ts:226`, `:254`), so `RoleAssessmentSummary` carries it;
- `describeAssessmentSetupStep` (`describe-assessment-setup-step.ts:77`): the folded Evals summary names the preset.

**On the tab:** a new action `setWorkspaceRoleAssessmentRankingPreset` in `src/app/org/[orgSlug]/actions.ts`, beside `setWorkspaceRoleAssessmentStatus` (`:545`), with `refreshRouter: true`.

- Schema: `setRoleAssessmentRankingPresetSchema` in `schemas.ts`.
- Service: `setRoleAssessmentRankingPreset` in `src/server/services/roles/set-role-assessment-ranking-preset.ts`. It asserts `ORGANIZATION_MANAGER_ROLES` and writes the one column, with no version bump (Correction 11). An archived role assessment can't be changed, the same as other settings.
- The picker commits optimistically, and the lanes re-rank from the optimistic value (Correction 4).

## Out of scope

- **Validation and fixtures** for Steering or Code (Decision 1). Still [09](09-validation.md), whenever it's picked up. It also replaces the ±5 placeholder with a measured band.
- **The merged PR docs** (`pr1`–`pr3`, `eval-chain/`) still describe calibration. They're historical records and stay as they are.
- **Must-have gates.** They arrive with Outcome ([07 → Gates](07-ranking.md#gates)).
- **Outcome, Ownership and the agent baseline.** Their weights are in the presets and unused until they exist.
- **The candidate report** ([08](08-candidate-report.md)). It's the next PR, and it reads `rankRoleAssessmentCohort` for its header.
- **The Insights cohort table** (Correction 3).
- **Pricing captured turns** for spend on candidates' own keys (Correction 5).
- **Rank outside the Candidates tab:** the role page grid, the person page, copilot and MCP. Across assessments, 07 says percentiles show side by side, never merged; that's for the report PR or later.
- **Tier blending** with absolute levels or the baseline ([README → Open questions](README.md#open-questions)).
- **Caching the ranking.** Cohorts are capped by what one role assessment collects, and `BRIEF_COHORT_TABLE_ROW_LIMIT` (200) is the existing ceiling elsewhere.
- **Remembering a dismissed criteria-health flag.**
- **`scripts/dev/seed-test-data.ts`.** Seeded role assessments take the column default.

## Migration

The agent edits `schema.ts` only: the `ranking_weight_preset` pgEnum and one not-null column with a default on `role_assessment`.

The agent runs `db:generate`, then `db:migrate` (allowed for this branch, 2026-10-11). **No hand fix:** the generated SQL is a `CREATE TYPE` and an `ALTER TABLE … ADD COLUMN … DEFAULT 'balanced' NOT NULL`. Existing rows take `balanced`.

No template rebuild and no deploy ordering: nothing runs in the reviewer VM or a worker.

## Tests

- **`tests/unit/ranking/rank-role-assessment-cohort.test.ts`** (new):
  - percentiles: best 100, worst 0, equal scores share the average;
  - Code orders by level, then the weighted issue count, and a null-issues run takes its level's median;
  - Steering averages only dimensions with a level;
  - a missing eval is dropped and the rest renormalised; a candidate with Steering `not_assessable` ranks on Code alone;
  - an eval with under 5 scored candidates drops out for everyone;
  - fewer than 5 ranked candidates gives `isRanked: false`;
  - candidates with running evals, or with no usable result, go to `unranked` with the right reason;
  - ties: within 5 points tie, 6 apart don't, a high unknown share widens the distance, and groups don't chain;
  - a tie group shares the leader's rank and tier, and the next group's rank skips;
  - tier cut-offs at 8 and 20 candidates;
  - Efficiency orders within a group and never across groups; no known figures sorts last;
  - each preset's weights, including Senior ordering differently from Balanced on a crafted cohort;
  - stale and upstream-changed runs are marked and still ranked.
- **`tests/unit/ranking/compute-efficiency.test.ts`** (new): each figure's rule and each unknown case, including a take-home, own keys, zero prompts and a time-expired attempt.
- **`tests/unit/ranking/find-criteria-health-flags.test.ts`** (new): the missed and met thresholds, the minimum count, `not_applicable`/`unverified` excluded, grouping by text across versions, at most 3.
- **`tests/unit/assessments/summarize-cohort-time.test.ts`:** unchanged results after the minutes rule moves.
- **Calibration removal.** These tests assume calibration and are rewritten or deleted:
  - `to-assessment-eval-run-view.test.ts:458-536`: Steering levels show, and a completed Steering run with no level is Failed;
  - `to-eval-distribution-bucket.test.ts:43-63`;
  - `bucket-eval-distributions.test.ts:81-111`: Steering lands in Level4;
  - `to-eval-cell-summaries.test.ts:133-155`;
  - `sort-cohort-rows.test.ts` (`calibratingCell` and its case);
  - `steering-report.test.ts` (its fixture).

  Fixture-only updates drop `isInCalibration` and `calibrationLevels` in `describe-outcomes`, `eval-report`, `eval-rerun-helpers`, `eval-display-helpers` and `find-tour-eval`.
- **Settings:** `tests/unit/assessments/to-role-assessment-settings.test.ts` and `normalize-role-assessment-settings.test.ts` gain the preset, with `balanced` as the default.
- **`tests/unit/roles/set-role-assessment-ranking-preset.test.ts`** (new): a manager can set it, a member can't, an archived role assessment is refused, and the version doesn't change.

## Done when

- `bun run check` passes.
- The migration applies with no hand fix, and existing role assessments read `balanced`.
- **On a dev role assessment with 5 or more submitted candidates:**
  - the Candidates tab shows tier lanes with ranks, ties marked "joint", and percentile bars for Code and Steering;
  - switching Balanced to Senior on the tab re-ranks at once, and survives a refresh;
  - the same preset is shown and editable in the wizard's Evals step;
  - a candidate re-run on an older prompt shows the `↻` mark;
  - filtering the list hides cards without renumbering ranks.
- With fewer than 5 submitted, the tab says "Not ranked yet" and shows levels.
- Steering tiles and reports show levels, and "In calibration" appears nowhere.
