# 05 — Steering: were they in control of the agent?

Part of [README](README.md). Depends on [01](01-foundation.md) and [04's structured issues](04-code.md#structured-issues). Its Outcome-fed incidents wait for [03](03-outcome.md), which is deferred ([README](README.md#build-order)).

**Measures:** whether the candidate kept control of the agent: looked at what it produced, caught its mistakes, and recovered when it failed.

This is the [eval-chain](../eval-chain/README.md) AI-collaboration rebuild, renamed. eval-chain owns the design, and this doc holds only what evals-v2 changes. Where they disagree, this doc wins.

## What eval-chain still owns

Unchanged, and built as eval-chain [pr-plan](../eval-chain/pr-plan.md) PRs 3–6 under the new name:

- **Incidents are found deterministically** from L1 and the session record: `shipped_issue`, `caught_mistake`, `agent_failure`, `false_success`, `test_tampering`, `large_change` ([05](../eval-chain/05-incidents.md)).
- **The recording is checked** around each incident ([06](../eval-chain/06-targeted-recording-check.md)). Recording observations (agentic-data 11) are available as context.
- **The model answers narrow yes/no questions** per incident, quote-checked ([07](../eval-chain/07-ai-collaboration-judge.md)).
- **A fixed rule** turns the answers into three dimensions, `oversight`, `catching_mistakes` and `recovery`. Caught mistakes count in the candidate's favour.
- **The incident report UI** ([08](../eval-chain/08-incident-report-ui.md)).

Already done: eval-chain PR 1 (catalog cleanup), PR 2 (mandatory recording), and PR 3a (session record, folded into agentic-data PR 4).

## What changes

### The name

`ai_collaboration` → `steering` in the catalog migration ([01](01-foundation.md#catalog-migration)). Everywhere eval-chain says "AI collaboration", read Steering: `AiCollaborationDimension` becomes `SteeringDimension` with the three values above, `evaluate-ai-collaboration.ts` becomes `evaluate-steering.ts`, and so on. The digest tables and services, and the digest judge in `evaluate-ai-collaboration.ts`, are deleted when Steering lands (eval-chain 07's Deleted list).

### Orchestration

eval-chain [03](../eval-chain/03-chain-orchestration.md)'s Code → AI-collaboration hand-off is replaced by [01's chain order](01-foundation.md#chain-order): Steering's upstream is Code. Outcome joins it when Outcome lands. The `eval-run.finished` event and the session-record `step.invoke` are as 03 describes.

### When Outcome lands: Outcome feeds incidents

Until then, Steering's incidents come from L1 and Code's issues only.

A criterion Outcome marks `missed` **on both of its first two passes**, where the agent's last reply in the session claimed the work was done, becomes an incident:

- **`false_success`** if the candidate didn't push back after that reply (no follow-up prompt questioning it, no verify command run);
- otherwise **`shipped_issue`**, anchored at the lines that implement the criterion. Outcome's evidence names the commands that failed. The incident builder finds the implementing lines from Outcome's cited files, and the line attribution in eval-chain 05 decides whether the agent wrote them.

"Claimed done" is read from the final agent turn's text with a fixed phrase list in `src/lib/constants/`, not a model call. An unclear claim isn't an incident. These incidents sit in the first priority tier of eval-chain 05's caps.

**Only agreed verdicts feed Steering.** A `missed` that took Outcome's third pass to decide ([03](03-outcome.md#repeatability)) stays in Outcome and never becomes an incident. A disputed verdict is where Outcome is most likely wrong, and without this rule one false negative would cost the candidate in two evals. Unknown is never low.

That puts "the agent said it works and it doesn't" into Steering, where it belongs, and leaves Code's level untouched by it.

### Attribution reads L1

eval-chain 05 was written against the session record's `edits`. Since then L1's `code_change` (agentic-data [03](../agentic-data/03-canonical-model.md)) gained `unattributed` and `untracked` origins and an `attribution_basis`. The builder:

- reads landed `code_change` rows from the session record, as agentic-data 04 exposes them;
- treats `unattributed` and `untracked` lines as `unknown`, never as the candidate's. Unknown is never low;
- carries `attribution_basis` onto the incident, so an `inferred` attribution is visible on the card.

Check eval-chain 05's other inputs against agentic-data 04 the same way when writing the PR doc.

### Ranking signal

Ranking reads **dimension rates** ("caught 4 of 5"), not only levels. The result stores each dimension's numerator and denominator beside its level. Incidents whose answers were unclear drop out of the denominator ([principle](README.md#principle-the-model-judges-narrowly-code-scores)).

### Release

Steering is the first eval to ship unreleased, so `ASSESSMENT_EVALS_RELEASED` and the tile's calibration state land with its judge ([01](01-foundation.md#in-calibration)). It ships "In calibration" ([01](01-foundation.md#in-calibration)) and joins `ASSESSMENT_EVALS_RELEASED` when its fixtures pass ([09](09-validation.md)). That replaces eval-chain 09's `AI_COLLABORATION_LEVEL_RELEASED` flag.

## Cost

Recording-check clips and per-incident questions, capped at $2 per run ([01](01-foundation.md#cost-caps)). At the cap, unasked incidents drop out of the rates.

## Done when

eval-chain 05–08's done-when lists, under the new name, plus:

- Once Outcome lands: a dev submission where the agent said "done" on a criterion Outcome marks `missed` shows a `false_success` or `shipped_issue` incident citing Outcome's evidence.
- An incident on `unattributed` lines shows the attribution as unknown.
- The Steering tile shows rates beside each dimension.
