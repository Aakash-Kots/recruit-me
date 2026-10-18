# Evals v2 — what we judge, how candidates rank, and the report

Plan series for the whole eval set. It settles **what** each eval measures, which parts are model judgment and which are deterministic, how candidates are ranked against each other, and the report a recruiter can export. Where it changes another series, [Effects on other plan series](#effects-on-other-plan-series) says how.

Docs are organised by moving piece, not by PR. The PR split comes later. Written 2026-10-06; split into area docs the same day. Status per item is in [Decisions](#decisions).

**Outcome is deferred to near the end** (decided 2026-10-06). The check runner ([02](02-check-runner.md)) and Outcome ([03](03-outcome.md)) are built after Code, Steering, Ranking and the report. See [Build order](#build-order).

## Why

The agentic data layer is in (L0–L4, session record, `prompt_intent`, recording observations), so we finally have annotated data to grade from. The evals on top of it don't yet answer what a hiring founder asks:

- **Correctness is measured nowhere.** The Code reviewer runs read-only, with no shell. It can say code looks right, not that it works.
- **Engineering process grades commit history.** In a 90-minute agent session most commits are the agent's. It's noise.
- **AI collaboration is paused** (`AssessmentEvalSettleReason.BeingRebuilt`) until the incident chain ([eval-chain](../eval-chain/README.md)) replaces the digest judge.
- **Nothing ranks.** Every eval is a 1–5 level per candidate. Levels tie constantly, and nothing compares a candidate with their cohort.
- **Whether the candidate understands what they shipped is never scored.** The recorded follow-up exists, but only as something to watch.

## The four questions

A recruiter looking at someone who was allowed to use AI wants to know:

1. **Did they get it working?** → **Outcome**
2. **Is what they shipped good?** → **Code**
3. **Were they in control of the agent, or a passenger?** → **Steering**
4. **Do they understand what they shipped?** → **Ownership**

And, only as a tie-break once 1 is known: **at what cost?** → **Efficiency**.

Each question gets its own eval, read from its own evidence, so no signal is counted twice. The one deliberate overlap: a bug the **agent** wrote costs the candidate in Code (the artefact is worse) and in Steering (they let it through). A bug the **candidate** wrote costs them in Code only.

## The shape

Four evals, three deterministic layers, one descriptive card, one report.

| Piece | What it is | Runs | Model involved? |
|---|---|---|---|
| **Outcome** | Eval | Per candidate | Yes: a shell agent exercises the criteria |
| **Code** | Eval | Per candidate | Yes: the reviewer grades the profile's dimensions |
| **Steering** | Eval | Per candidate | Yes: narrow yes/no answers per incident |
| **Ownership** | Eval (optional) | Per candidate with a follow-up | Yes: an OpenCode agent grades transcribed answers against the code and the session record |
| **Efficiency** | Metrics | Per candidate | No |
| **Agent baseline** | Reference run | Per role assessment | Only by reusing Outcome and Code |
| **Ranking** | Computation | Per role assessment | No |
| **Approach** | Descriptive card, never scored | Per candidate | Yes: writes cited words over a computed skeleton |
| **Candidate report** | Web view + PDF export | Per candidate | One cited summary paragraph, nothing else |

**Code profiles are not an eval.** A profile is the Code eval's configuration for one task type: which four dimensions, their weights, the procedure and calibration ([code-assessment-types 02](../code-assessment-types/02-eval-profiles.md)). A bug fix and a refactor both get one Code eval, graded with different profiles.

```text
per candidate                              per role assessment
─────────────                              ───────────────────
Outcome ───┐                               Agent baseline
Code ──────┤  evals: the model judges        (Outcome + Code on an
Steering ──┤  narrowly, code scores           agent-only submission)
Ownership ─┘                                        │
     │                                              │
Efficiency ── metrics from L3, no model             │
     │                                              │
     └──────────────────► Ranking ◄─────────────────┘
                    deterministic: percentiles, weights,
                    gates, tie-break, confidence
                              │
Approach ── descriptive ──►  Candidate report (web + PDF)
Process metrics ─────────►
```

`AssessmentEval` ends as `outcome`, `code`, `steering`, `ownership`. Nothing else is an eval value.

## Principle: the model judges narrowly, code scores

Every eval follows the same split, which is what makes scores comparable across a cohort:

- **The model** makes narrow, evidence-cited judgments: "criterion 3 is met, here's the command and output", "this incident: yes, they named the fault", "this explanation is partly right".
- **Code** turns those judgments into numbers with a fixed rule anyone can recompute. No model ever picks a final level or score.
- **Unknown is never low.** A missing input (no recording, an unclear answer, no follow-up) leaves an item out of the rate and widens the candidate's confidence band. It never counts as a miss.

- **Every eval run is capped at $2** of model spend. Hitting the cap makes the remaining items unknown, never misses ([01](01-foundation.md#cost-caps)).

---

## Docs

| # | Doc | What it covers |
|---|---|---|
| 01 | [Foundation](01-foundation.md) | Catalog migration, chain order (Outcome → Code → Steering), run history, version stamps, $2 cost caps (calibration state removed in PR 4) |
| 02 | [Check runner](02-check-runner.md) | The sandbox that runs submissions, baseline checks, setup detection at publish (debounced). **Deferred, built near the end** |
| 03 | [Outcome](03-outcome.md) | QA pass over the success criteria, two passes plus a tie-break pass, the score, criterion verdicts moved off the reviewer. **Deferred, built near the end** |
| 04 | [Code](04-code.md) | What changes on top of code-assessment-types: structured issues, issue count for ranking; once Outcome lands, reads Outcome and writes no verdicts |
| 05 | [Steering](05-steering.md) | What changes on top of eval-chain 05–08: rename, Outcome-fed incidents, attribution from L1, rates |
| 06 | [Ownership](06-ownership.md) | Scribe transcript per answer → OpenCode grader in Code's reviewer runner (question, transcript, repo, session digest) → scoring, disclosure V2 |
| 07 | [Ranking and Efficiency](07-ranking.md) | Cohort percentiles, presets, tiers, gates, tie-break, confidence, criteria health. Cohort UI designed later |
| 08 | [Candidate report](08-candidate-report.md) | One view model, web and PDF, structured summary, process visuals, export log |
| 09 | [Validation](09-validation.md) | Fixtures, labels, targets, the task-type and eval release gates, tooling |
| 10 | [Agent baseline](10-agent-baseline.md) | Unsteered agent run per role assessment on company-paid keys. **Built last; scaling still open** |

**PR docs:** [PR 1 — Foundation](pr1-foundation.md) (merged via #203), [PR 2 — Code issues](pr2-code-issues.md) (merged via #204), [PR 3 — Steering](pr3-steering/README.md) (four part docs, merged via #206/#208/#211/#212), [PR 4 — Ranking and Efficiency](pr4-ranking.md) (removes the calibration state; Steering ranks untuned).

Not scored and not in this series: **Approach**, the descriptive card from [eval-chain 11](../eval-chain/11-approach.md), unchanged. It explains **why** the scores came out as they did and feeds the report's process section.

## How the pieces depend on each other

```text
01 Foundation ─┬─► 04 Code issues ─► 05 Steering ─┬─► 07 Ranking ─► 08 Report
               └─► 06 Ownership ──────────────────┘

02 Check runner ─► 03 Outcome     near the end; plugs into 04, 05, 06, 07 and 08
09 Validation: throughout; tunes each shipped eval (no release gate)
10 Agent baseline: last, after 03 and 04; ranking and the report gain its comparison when it lands
```

- **Outcome is deferred.** Running candidate code needs its own sandbox, setup detection, and decisions on toolchains, databases and cost ([02 → To revisit](02-check-runner.md#to-revisit), [03 → To revisit](03-outcome.md#to-revisit)). Those are worth taking once the rest of the set works.
- **Until Outcome lands:**
  - the chain is Code → Steering, as PR 1 shipped it;
  - the Code reviewer keeps writing criterion verdicts, and the Outcomes card stays as it is;
  - the composite renormalises over the evals that exist ([07](07-ranking.md#composite)).
  - Each of 04–08 has a "When Outcome lands" part saying what it gains then.
- **04 Code's structured issues** come first: Steering's `shipped_issue` incidents and Ranking's within-level order both read them.
- **05 Steering** is eval-chain [pr-plan](../eval-chain/pr-plan.md) PRs 3–6 under the new name.
- **08 Report** can start once Code, Steering and the process metrics exist, and gains sections as the rest land.

## Build order

Rough order, not PR docs:

1. **Foundation** ([01](01-foundation.md)). Merged via #203.
2. **Code issues** ([04 → Structured issues](04-code.md#structured-issues)). The reviewer stores line-pinned issues with severity, category and confidence.
3. **Steering** ([05](05-steering.md)): one build PR ([PR 3](pr3-steering/README.md)) ships incidents, the recording check, the judge and the report UI "In calibration"; PR 4 then removes the calibration state, and fixtures ([09](09-validation.md)) tune it later.
4. **Ranking and Efficiency** ([07](07-ranking.md), [PR 4](pr4-ranking.md)), then the **candidate report** ([08](08-candidate-report.md)). PR 4 removes the calibration state, so Steering ranks before its fixtures; validation ([09](09-validation.md)) is deferred (decided 2026-10-11).
5. **Ownership** ([06](06-ownership.md)). Grading settled 2026-10-18; it reuses Code's reviewer runner and doesn't wait on Outcome.
6. **Check runner and Outcome** ([02](02-check-runner.md), [03](03-outcome.md)), then the "When Outcome lands" parts of 04–08.
7. **Agent baseline** ([10](10-agent-baseline.md)).

## What happens to today's evals

| Today | Fate |
|---|---|
| Eval-run plumbing: `assessment_eval_run`, statuses and settle, re-run, evidence keys and citation checks, cost tracking, the eval band shell | **Kept.** Every new eval plugs in. Gains run history, version stamps and per-eval caps ([01](01-foundation.md)) |
| `code` (OpenCode reviewer in E2B) | **Evolves:** stores structured issues; once Outcome lands, reads it and drops criterion verdicts ([04](04-code.md)) |
| `ai_collaboration` (paused digest judge) | **Replaced** by `steering` ([05](05-steering.md)). The digest tables, services and `evaluate-ai-collaboration.ts` go when Steering lands |
| `engineering_process` | **Retired.** Its judge, inputs, dimensions, workflow and tile are deleted ([01](01-foundation.md#what-goes-with-engineering-process)) |
| — | **New:** `outcome` ([03](03-outcome.md)), `ownership` ([06](06-ownership.md)) |
| Outcomes card (code-assessment-types PR 1) | Becomes the Outcome eval's report when Outcome lands; until then the Code reviewer keeps filling it ([03](03-outcome.md#criterion-verdicts-move-here)) |

## Effects on other plan series

- **[code-assessment-types](../code-assessment-types/README.md):** ends at PR 4. Its check runner (old doc 06) is replaced by [02](02-check-runner.md) and [03](03-outcome.md); hidden tests, grader-only criteria and the grader repo are dropped, and criteria stay text-only. Its fixture plan (old doc 07) is now [09](09-validation.md). Its role-level outcomes (old PR 6) become [07](07-ranking.md) and [08](08-candidate-report.md).
- **[code-assessment-types 03/04](../code-assessment-types/03-success-criteria.md):** criterion verdicts move from the reviewer to Outcome.
- **[eval-chain](../eval-chain/README.md):** the AI-collaboration eval is `steering`; its 07 dimensions and level rule are unchanged. 03's hand-off is generalised by [01's chain order](01-foundation.md#chain-order). 05 gains Outcome-fed incidents and reads L1 attribution. 09 grows into [09](09-validation.md), and its release flag is gone: PR 4 removed the calibration state.
- **Engineering process (R3):** deleted.

## Decisions

| Decision | Status |
|---|---|
| Four evals: Outcome, Code, Steering, Ownership | Decided 2026-10-05 |
| Outcome v1 is a shell agent exercising the criteria; no grader repo or company-written hidden tests | Decided 2026-10-05 |
| Engineering process retired as a score | Decided 2026-10-05 |
| Ownership is scored, the follow-up stays optional, and a missing follow-up drops Ownership from the composite | Decided 2026-10-05 |
| Efficiency is a tie-break only | Decided 2026-10-05 |
| A candidate report, viewable on the web and exportable as a PDF, with process metrics as visuals | Decided 2026-10-06 |
| One composite rank as the default sort, shown as tiers, with weight presets instead of sliders | Decided 2026-10-06 |
| A missed must-have is a flag plus a filter, not a demotion, until Outcome is validated | Decided 2026-10-06 |
| The agent baseline's work is stored as a git bundle in Supabase Storage | Decided 2026-10-06 |
| Outcome QA runs two passes, plus a third only where they disagree | Decided 2026-10-06 |
| The report summary is structured: headline, strengths, concerns, questions to ask in interview, all cited | Decided 2026-10-06 |
| Sharing is the PDF only in v1, with a confidentiality footer and an export log | Decided 2026-10-06 |
| The export log is a new `candidate_report_export` table | Decided 2026-10-06 |
| The agent baseline runs on the company's own Anthropic key, and is built last | Decided 2026-10-06 |
| Every eval run is capped at $2 of model spend; Code's cap rises from $1 | Decided 2026-10-06 |
| Ownership's disclosure version is bumped when answers are graded | Decided 2026-10-06 |
| Brief, criteria, reference and template changes re-run the publish-time checks, debounced per role assessment | Decided 2026-10-06 |
| The cohort view's UI is designed when Ranking is built | Decided 2026-10-06 |
| Outcome (check runner and QA pass) is deferred to near the end; until then the chain is Code → Steering and the Code reviewer keeps writing criterion verdicts | Decided 2026-10-06 |
| The model judges narrowly; code computes every score and level | Proposed |
| Rename `ai_collaboration` → `steering` in the catalog migration | Proposed |
| Criterion verdicts move from the Code reviewer to Outcome, when Outcome lands | Proposed |
| Code's structured issues are built in this series, both sides of eval-chain 04's contract | Proposed |
| Ownership grades company-written questions; generated questions are deferred | Decided 2026-10-12 |
| Ownership transcribes each answer with Scribe v2 via OpenRouter, then an OpenCode agent in Code's reviewer runner grades every answer against the submitted repo and a session-record digest; no code is run | Decided 2026-10-18 |
| Every answered question is graded, one verdict each with partial credit; a question the code can't answer is `not_applicable` and left out. Agent authorship never lowers a grade | Decided 2026-10-18 |
| Ranking within one role assessment only, computed on read, with confidence bands | Proposed |
| The process section of the report is descriptive and never scored | Proposed |

## Open questions

1. **Tier cut-offs.** Fixed percentile cut-offs mean a strong cohort still has a `Weak` tier. Should tiers blend in absolute levels, or the agent baseline (nobody below the baseline is `Top tier`)? **Deferred until real cohorts exist**; the starting cut-offs ship until then.
2. ~~**How Ownership grades answers.**~~ Settled 2026-10-18: per-answer transcripts graded by an OpenCode agent ([06](06-ownership.md#the-pipeline)).
3. **How the agent baseline scales.** Cost on the company's key, sandbox time, one run or several, which agent ([10](10-agent-baseline.md#scaling-open)). To be settled before the baseline is built.
4. **How Outcome stays cheap and repeatable.** Pre-installed dependencies, probes written once at publish, toolchains, apps that need a database ([02](02-check-runner.md#to-revisit), [03](03-outcome.md#to-revisit)). To be settled when Outcome is picked up.
