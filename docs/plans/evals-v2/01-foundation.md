# 01 — Foundation

Part of [README](README.md). Depends on nothing. Every other doc in this series builds on it.

The eval plumbing the new set needs: the catalog, the order evals run in, run history, version stamps, cost caps and the "In calibration" state. None of it grades anyone.

## Catalog migration

`AssessmentEval` ends as `outcome`, `code`, `steering`, `ownership`. One hand-fixed migration, the pattern of eval-chain PR 1 (`RENAME VALUE`, clean arrays, delete runs, drop defaults, recreate the type, restore defaults):

- rename `ai_collaboration` → `steering`;
- drop `engineering_process` and delete its runs;
- add `outcome` and `ownership`.

The pgEnum in `schema.ts` and the TS enum in `src/lib/enums/assessment-evals.ts` change in the same PR, with identical values. Dev data isn't preserved. Push the fixed migration to main before `db:migrate`.

### What goes with Engineering process

Its judge, inputs, `EngineeringProcessDimension`, catalog entry, `evaluate-engineering-process.ts` workflow and answer-board tile are deleted. `enabled_evals` arrays drop the value in the migration.

### Steering until it's rebuilt

The rename changes nothing about behaviour. `evaluate-ai-collaboration.ts` still settles `not_assessable` with `BeingRebuilt` until [05](05-steering.md) lands. The catalog entry gets Steering's label and question now, so the tile reads right from day one.

### Outcome and Ownership before they're built

Both enum values exist from this PR, but neither is in a role assessment's default `enabled_evals` until its own doc lands. Nothing requests a run for an eval with no workflow.

## Chain order

Three evals now read each other's results:

```text
submit ──► Outcome ──► Code ──► Steering
follow-up closes ──► Ownership
```

- **Code waits for Outcome.** It reads Outcome's results as evidence ([04](04-code.md)).
- **Steering waits for Outcome and Code.** Code issues and Outcome's missed criteria both become incidents ([05](05-steering.md)).
- **Ownership** runs when the follow-up closes, not at submit ([06](06-ownership.md)).

This generalises eval-chain [03](../eval-chain/03-chain-orchestration.md)'s single Code → AI-collaboration hand-off, and replaces it. The mechanism is the same: no coordinator, just run rows plus `assessment/eval-run.finished`.

- **Upstreams are a constant:** `ASSESSMENT_EVAL_UPSTREAMS: Record<AssessmentEval, readonly AssessmentEval[]>` in `src/lib/constants/assessment-evals.ts` (`code: [outcome]`, `steering: [outcome, code]`, the rest `[]`).
- **An upstream that isn't enabled doesn't exist** for that assessment. Code on an assessment without Outcome has no upstreams and runs at submit.
- **`run-evals` at submit** requests each enabled eval with no enabled upstream. Ownership is excluded because its trigger is the follow-up closing.
- **`assessment-evals-after-run`**, on every `eval-run.finished`, requests each downstream eval whose enabled upstreams are all terminal for that head.
- **The event** is the one eval-chain 03 specifies (name, data, idempotent event id, sent only by the services that actually made a run terminal). It isn't on main yet; this PR adds it.
- **Re-runs cascade only on request.** Re-running Outcome doesn't silently re-run Code. The eval band offers "Re-run downstream" when an upstream's result changed under a settled downstream.

Code stays batched: its `eval-run.requested` events now arrive from the after-run function instead of from `run-evals`, and `batchEvents` groups them the same way.

**Until Outcome lands** (deferred, [README](README.md#build-order)), the map is `{ code: [], steering: [code] }`, as PR 1 shipped it. Outcome adds itself to both entries.

## Run history

Ranking measures noise and validation measures repeatability, so a re-run must stop overwriting the result it replaces.

- A re-run writes its result as a new attempt and keeps the earlier attempts' results.
- The latest terminal attempt is the run's **current** result. Everything that reads results today reads only the current one.
- Earlier attempts are read only by validation tooling and an "Earlier runs" list in the eval inspector.

Whether that's attempt rows or a history table is settled in the PR doc, after reading how `attempt` and `rerunEvalRun` work today.

## Version stamps

Every result records what produced it: the eval version, the profile and profile version (Code), and the prompt version. Where a run row doesn't store these yet, it gains them. Ranking ([07](07-ranking.md)) marks a candidate graded under an older version instead of silently comparing them, and the report footer ([08](08-candidate-report.md)) prints them.

## Cost caps

**Every eval run is capped at $2 of model spend, across all its passes and attempts within one run.**

- `ASSESSMENT_EVAL_MAX_COST_NANO_USD: Record<AssessmentEval, number>` in `src/lib/constants/assessment-evals.ts`, $2 (`2_000_000_000`) for each eval to start. It replaces `CODE_REVIEW_MAX_COST_NANO_USD`, so Code's cap rises from $1 to $2.
- **Proxy-routed calls** (Code, Outcome's QA agent) are capped by the eval model proxy, as Code is today. The proxy reads the cap for the run's eval instead of one constant.
- **Direct calls** (Gemini for Steering's recording check and Ownership's transcription) check the run's `cost_nano_usd` before each call. Same overshoot tolerance as the proxy: concurrent calls can go over by one completion.
- **Hitting the cap never fails a candidate.** The run stops calling the model. Items it hadn't judged yet are unknown, the result notes the cap, and the confidence band widens ([principle](README.md#principle-the-model-judges-narrowly-code-scores)).
- **Publish-time jobs** have their own $2 caps: setup detection ([02](02-check-runner.md)) and the untouched-template criteria check ([03](03-outcome.md)), per run. The agent baseline is costed separately ([10](10-agent-baseline.md)).

Validation's cost target ([09](09-validation.md)) checks mean cost against these caps, so a cap that's routinely hit shows up there.

## "In calibration"

Every new or rebuilt eval ships hidden from scoring until [09](09-validation.md) passes.

- `ASSESSMENT_EVALS_RELEASED: readonly AssessmentEval[]` in `src/lib/constants/assessment-evals.ts`. It starts as `[code]`.
- **An unreleased eval still runs and stores results.** Its tile reads "In calibration" and shows the evidence (verdicts, incidents, answers) but no level.
- **Ranking and the report summary skip it** ([07](07-ranking.md), [08](08-candidate-report.md)).
- An eval joins the list in the PR that checks in its passing fixture report.
- **Steering is the first eval to ship unreleased**, now that Outcome is deferred. The constant and the tile's calibration state land with Steering's judge ([05](05-steering.md#release)), not with Outcome as [PR 1](pr1-foundation.md) assumed.

This replaces eval-chain 09's single `AI_COLLABORATION_LEVEL_RELEASED` flag with one mechanism for every eval.

## Done when

- The migration applies cleanly on a dev DB holding runs of every old eval; `engineering_process` runs are gone and `ai_collaboration` rows read `steering`.
- No code path references `EngineeringProcess` or `AiCollaboration`.
- On a dev submission with Code enabled and Outcome not, Code runs at submit exactly as before.
- Re-running a completed Code run keeps the previous result visible under "Earlier runs".
- A run that hits its cap settles with the cap noted, not `failed`.
