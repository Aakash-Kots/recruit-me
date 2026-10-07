# 03 — Outcome: did they get it working?

Part of [README](README.md). Depends on [01](01-foundation.md) and [02](02-check-runner.md). Read by [04 Code](04-code.md), [05 Steering](05-steering.md), [06 Ownership](06-ownership.md) and [10 Agent baseline](10-agent-baseline.md).

**Measures:** whether the submission does what the brief and the success criteria ask, by running it.

**Deferred, built near the end** (decided 2026-10-06; [README](README.md#build-order)). Until it lands, the Code reviewer keeps writing criterion verdicts and the Outcomes card reads them, as today. Settle [To revisit](#to-revisit) when it's picked up.

**Zero company configuration.** Companies won't write hidden tests or maintain a grader repo, so v1 has neither. Outcome reads only what a company already writes: the brief and its success criteria (code-assessment-types PR 1, with suggestions from PR 2).

## At publish

The check runner's setup detection ([02](02-check-runner.md#setup-detection)) works out the commands. Outcome adds one check on top:

- **Untouched-template criteria check.** The QA pass (below) runs against the **untouched template**. A must-have that already passes is flagged in the wizard: it can't tell a solution from no work. Nothing for the company to run by hand.
- **Triggers:** a change to the brief, the success criteria, the task reference or the template. Same debounced `role-assessment.checks-stale` event as setup detection, with these inputs in its hash, so editing the brief in the wizard re-runs it once the edits settle.
- **One pass, not two.** It's a warning, not a grade, so the repeatability rule below doesn't apply. Capped at $2.

## At grading

One Outcome run per submission head, in a check-runner sandbox:

1. **Baseline checks** (deterministic, [02](02-check-runner.md#baseline-checks)): install, build, the existing suite at baseline and head, the candidate's own tests.
2. **QA pass** (the model): a shell agent reads each success criterion and exercises it. It starts the app, calls the endpoint, runs the script, and reads code where a criterion is structural ("uses the existing ORM"). Per criterion it returns `met`, `partly_met`, `missed` or `not_assessable`, with the commands it ran and their output as evidence. **A verdict without command evidence becomes `not_assessable`**, except for a structural criterion, whose evidence is a file and line citation checked like Code's.
3. **Task-type checks:** the reference's commands where they exist (a bug's repro must fail at baseline and pass at head; the refactor suite must stay green; the benchmark runs at both). If the reference has none, the agent drafts a repro or benchmark from the reference text and the result is marked as agent-drafted.

### What the agent reads

- **Ours:** the instructions, the verdict contract, the evidence rules.
- **Company:** the brief, the criteria, and the grader-only task reference.
- **Candidate-controlled, treated as data:** the repository, the `CheckRunReport`, and everything the agent's own commands print. A README or comment claiming a criterion is done is not evidence. Validation's gaming probes ([09](09-validation.md)) test exactly this.

### Model and proxy

The QA agent's calls go through the eval model proxy: `outcome` joins `EVAL_MODEL_PROXY_EVALS`, and its model joins `EVAL_MODEL_PROXY_MODELS`. The model is picked in the PR doc. The run's $2 cap ([01](01-foundation.md#cost-caps)) covers all passes, and criteria still unjudged when it's hit are `not_assessable`.

## Repeatability

The QA pass isn't deterministic, so it's adaptive:

- **Two passes** per run. Where they agree, the verdict stands.
- **A third pass** runs only for the criteria where the first two disagree, and decides them.
- If the third still doesn't settle it, the criterion is `unsure` and counts as unknown.

Validation tracks how often the third pass is needed. That rate is the QA agent's noise, and it feeds the confidence band in [ranking](07-ranking.md#confidence).

## Score

A fixed rule in `score-outcome.ts`, no model:

- Each criterion contributes by priority (must 3, should 2, nice 1), with `met` = 1, `partly_met` = 0.5, `missed` = 0. `not_assessable` and `unsure` drop out of numerator and denominator.
- A failed build, or a regression in the existing suite, caps the score.
- **A missed must-have is a gate**, recorded on the result and shown as a flag. It isn't folded into a number. Ranking treats it as a flag plus a filter ([07](07-ranking.md#gates)).
- The result is a 0–1 score for ranking and a 1–5 level for display, from fixed bands in `src/lib/constants/`.

## Criterion verdicts move here

Today the Code reviewer writes criterion verdicts into `assessment_eval_run.criteria` (code-assessment-types PR 1's Outcomes card). From this doc on:

- **Outcome owns them**, because it can run things. They're stored on the Outcome run with their evidence.
- **The Outcomes card becomes the Outcome eval's report:** the card, the `?section=outcomes` sheet and its citation chips read Outcome's results. Commands and output replace the reviewer's line citations as evidence, and structural criteria keep line citations.
- **The Code reviewer stops writing verdicts** ([04](04-code.md)).

## Feeds

| Reader | What it takes |
|---|---|
| [Code](04-code.md) | the verdicts and `CheckRunReport`, as a file in the review slot |
| [Steering](05-steering.md) | a criterion `missed` after the agent said "done" becomes an incident |
| [Ownership](06-ownership.md) | the QA pass, reused to grade the follow-up change |
| [Agent baseline](10-agent-baseline.md) | an Outcome run on the agent's work |
| [Ranking](07-ranking.md) | the score, and the must-have flag |

## To revisit

Raised 2026-10-06, to settle before this gets a PR doc:

- **Write probes once, at publish, then rerun them.** As planned, the QA agent explores every submission from scratch, twice. Instead, the publish-time job could also write a probe script for each runnable criterion: for example, criterion 2 becomes `curl -d '{}' … → expect 400`. Companies see the probes in the wizard and can edit them, but never have to write them.
  - Each submission runs the probes with no model call, so every candidate is tested identically.
  - The QA agent then handles only structural criteria and the probes that couldn't run, such as a candidate who chose a different route name.
  - That cuts per-submission model spend, and how often a second or third pass is needed.
  - It works best when the brief pins down the interface: routes, CLI, function names. With vague criteria, the agent still does most of the work.
- **The runner's open items** ([02 → To revisit](02-check-runner.md#to-revisit)).

## Done when

- On a dev submission with five criteria, the Outcome card shows a verdict per criterion, each with the commands and output it rests on.
- A criterion the submission plainly doesn't meet is `missed` on both passes, with no third pass.
- A submission whose README claims every criterion is done, with none implemented, gets no `met`.
- The Code reviewer's output has no criteria section.
- A must-have that passes on the untouched template is flagged in the wizard, and editing the brief re-runs the check once.
