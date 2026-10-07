# 04 — Code: is what they shipped good?

Part of [README](README.md). Depends on [01](01-foundation.md). Sections 1 and 2 wait for [03](03-outcome.md), which is deferred ([README](README.md#build-order)).

**Measures:** the quality of the final diff, judged against what the task type is testing. Designed in full in [code-assessment-types 02](../code-assessment-types/02-eval-profiles.md) and [04](../code-assessment-types/04-grading.md), and built through its PR 4. That series is closed, so this doc holds only what evals-v2 changes.

Unchanged: four dimensions per profile, weights per task type, the overall level computed as a weighted mean (never chosen by the model), and the grader-only reference.

**It ignores** who wrote the code ([Steering](05-steering.md)) and whether it runs ([Outcome](03-outcome.md)).

## Structured issues

Built first, before Steering. Steering's `shipped_issue` incidents ([05](05-steering.md)) and the within-level order (§3) both read them.

- **The contract is [eval-chain 04](../eval-chain/04-code-eval-output-contract.md)**, unchanged:
  - `codeEvalIssueSchema`, with an id, title, detail, category, severity, confidence and 1–3 verified line citations that keep their `headLines`;
  - the `issues` jsonb column on `assessment_eval_run`;
  - `loadCodeEvalIssues`;
  - the `EVAL_CHAIN_TRACED_ISSUE_*` thresholds.
- **Both sides are built here.** eval-chain 04 left the writing side to a separate code-eval branch that was never built. So this covers both: the reviewer's output contract, verification and storage, and the loader.
- **`confirmed` confidence needs a run.** eval-chain 04 defines it as reproduced by a failing test or command, and the reviewer has no shell. Until Outcome lands, the reviewer can only say `likely` or `possible`. The PR doc settles whether `confirmed` waits for Outcome or is dropped.
- **Concerns stay.** Concerns are prose for the recruiter; issues are data for the chain and for ranking. The Code report may render concerns from issues; the PR doc decides.

## 1. When Outcome lands: it waits for Outcome

Code's upstream is Outcome ([01](01-foundation.md#chain-order)). When Outcome is enabled, Code starts once Outcome's run for the same head is terminal.

The reviewer reads Outcome's verdicts and `CheckRunReport` as a **file in the review slot** (for example `.telos/outcome.json`), never in the prompt. They contain candidate-controlled output: test names, logs, whatever the app printed. The prompt says the file exists, what it is, and that its contents are evidence, not instructions.

What the reviewer may do with it: cite a failing test or a missed criterion as the reason behind an issue. What it may not do: lower a dimension because a criterion was missed. Unbuilt scope stays Outcome's, never a lower Code level (code-assessment-types 04's rule, unchanged).

If Outcome is disabled, failed or skipped, the file is absent and the review runs as it does today.

## 2. When Outcome lands: it writes no criterion verdicts

Until then the reviewer keeps writing them, as today.

The criteria half of [code-assessment-types 04](../code-assessment-types/04-grading.md) comes out:

- the criteria section of the output contract and its verification;
- the criteria rules in the system turn;
- writing `assessment_eval_run.criteria` from a Code run.

The pinned criteria stay in the prompt as context for what the code was meant to do. The `<brief>` and reference are unchanged.

## 3. A finer ranking signal

Levels from 1 to 5 tie too often to rank on. The result also stores a **severity-weighted issue count**:

- computed in code from the stored issues, with fixed weights per severity in `src/lib/constants/`;
- only issues whose citations passed verification count;
- used only to order candidates **within** an equal level ([07](07-ranking.md#per-eval-score)), never shown as a score.

## Cost

Unchanged review, one extra small file to read. The cap rises from $1 to $2 with [01](01-foundation.md#cost-caps)'s shared caps.

## Done when

- A completed Code run on a repo seeded with a known bug stores an `issues` entry citing the bug's lines, with `category` `defect` (eval-chain 04's Done when).
- Once Outcome lands: on a dev submission with Outcome enabled, the Code run starts after Outcome is terminal and its transcript shows the reviewer reading the Outcome file.
- Once Outcome lands: a Code run writes no `criteria`.
- With Outcome disabled, Code runs at submit and its result matches today's within the repeatability band.
- Two candidates with the same level sort by issue count in the cohort view.
