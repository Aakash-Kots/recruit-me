# 07 — Ranking and Efficiency

Part of [README](README.md). Depends on [01](01-foundation.md) (run history, versions, "In calibration") and the evals' results ([03](03-outcome.md)–[06](06-ownership.md)). Uses the [agent baseline](10-agent-baseline.md) once it exists.

**Built before Outcome**, which is deferred ([README](README.md#build-order)). Until it lands, Outcome is missing for every candidate. The composite renormalises over the evals that exist, and there are no must-have flags.

**Pure computation over settled eval results, Efficiency and, when there is one, the agent baseline.** No model.

## Efficiency

**Measures:** what it cost to get the Outcome. **A tie-break only, never a weighted axis**: faster isn't better when the result is worse, and a careful planner looks slow.

All inputs exist, and there's no model call:

| Metric | Source |
|---|---|
| Time used vs. the limit | the attempt's start and submit times, `time_limit_minutes` |
| AI spend | `assessment.ai_spent_nano_usd` (company-paid keys); otherwise turn token counts × model price |
| Failed or interrupted turns share | frozen `failed_turn_count`, `interrupt_count` over `prompt_count` |
| Wasted agent output | frozen `agent_lines_reverted` over all agent lines |

Read from the session record's frozen metrics, never live rows. `computeEfficiency` is a pure helper beside the ranking function. Efficiency isn't an eval and has no run row.

## Cohort

**Cohort = one role assessment.** Never rank across assessments: a 4 on Bug fix and a 4 on Greenfield answer different questions. Across assessments (person page, copilot), show per-assessment percentiles side by side and never merge them.

Only **released** evals count ([01](01-foundation.md#in-calibration)). An eval in calibration is shown but never ranked.

## Per-eval score

Each eval's 0–1 score, as a percentile within the cohort:

- **Outcome, Ownership:** their 0–1 scores.
- **Code:** level, then the severity-weighted issue count as the within-level order ([04](04-code.md#3-a-finer-ranking-signal)).
- **Steering:** the dimension rates ([05](05-steering.md#ranking-signal)), combined by a fixed rule.

## Composite

A weighted mean of the available evals' percentiles. **A missing eval is dropped and the rest renormalised**, never zeroed: a skipped Ownership or an unreleased Steering doesn't cost anyone. It's the cohort's default sort.

### Weight presets

Presets, not sliders. The company picks one per role assessment. Free sliders invite tuning until a favourite candidate comes out on top.

| Preset | Outcome | Code | Steering | Ownership |
|---|---|---|---|---|
| Balanced (default) | .35 | .25 | .25 | .15 |
| Shipping-focused | .5 | .2 | .2 | .1 |
| Senior / ownership | .25 | .3 | .2 | .25 |

Starting values; validation tunes them. `RankingWeightPreset` is a TS enum in `src/lib/enums/`, stored on `role_assessment` as a matching pgEnum column defaulting to `balanced`. Weights live in `src/lib/constants/ranking.ts`.

## Tiers

The composite maps to `Top tier`, `Strong`, `Mixed` or `Weak` by fixed percentile cut-offs (start: top 15%, next 35%, next 30%, rest). A 0.71 against a 0.69 claims a precision we don't have. Per-eval percentiles are one click away.

Open: whether tiers should blend in absolute levels or the agent baseline ([README](README.md#open-questions)). Deferred until real cohorts exist.

## Gates

Gates arrive with Outcome.

**A missed must-have is a flag, not a demotion.** It shows as a red flag on the row, with a "Hide candidates missing a must-have" filter on the cohort view. The v1 must-have verdict comes from an unvalidated QA agent, and an automatic demotion would bury a good candidate on one false negative. Once validation shows Outcome's must-have verdicts are reliable, gates switch to sorting below.

## Tie-break

Efficiency, only between candidates whose composites are within the noise band.

## Confidence

Each candidate carries a band from their unknown share (`not_assessable`, `unsure`, unclear answers, cap-truncated items) and the measured run-to-run noise ([09](09-validation.md)). Candidates whose bands overlap show as tied ("joint 3rd"), not falsely ordered.

## Small cohorts

Below `RANKING_MIN_COHORT` (start: 5) there are no percentiles. Show levels, and the comparison with the agent baseline when one exists. Until [10](10-agent-baseline.md) lands, a small cohort shows levels only.

## Versions

Each result carries its eval, profile and prompt versions ([01](01-foundation.md#version-stamps)). A candidate graded under an older version is marked, with a re-run offered, rather than silently compared.

## Criteria health

The cohort view flags a criterion missed by ≥ 90% or met by ≥ 95% of at least 5 candidates: "Almost no one meets this. It may be unclear in the brief, or too large for the time limit." This is how companies learn to write better criteria.

## Storage

None to start. `rankRoleAssessmentCohort` is a pure function in `src/lib/helpers/` over loaded results, computed on read. If cohorts grow large enough for that to be slow, cache it; don't store it as truth.

## Cohort view

Where ranking is shown: on the role assessment (it replaces the Outcomes column code-assessment-types 05 moved here). **Its UI is designed when we get to this step.** It needs at least the tier and rank, tied ranks, must-have flags and filter, per-eval percentiles, version marks and criteria health.

## Done when

- `rankRoleAssessmentCohort` has unit tests for renormalisation, ties within the noise band, the must-have flag, small cohorts and an unreleased eval.
- Changing the preset on a role assessment reorders its cohort.
- A candidate graded under an older profile version is marked.
