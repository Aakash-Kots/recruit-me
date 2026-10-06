# 04 — Grading

Part of [README](README.md). Depends on [02](02-eval-profiles.md) and [03](03-success-criteria.md).

How one code review grades quality with the profile **and** gives a verdict on each criterion, in the same OpenCode session.

**Status.** The criteria half shipped in PR 1 (see its corrections to this doc). PR 4 adds the profile and reference. In [evals-v2](../evals-v2/README.md), criterion verdicts move to the Outcome eval, and the reviewer reads Outcome's results as evidence instead of writing verdicts.

## One session, two outputs

The reviewer already reads the whole submission. Judging criteria in a second session would double the cost and the reading, so it's one review with two parts to its answer:

1. **Quality:** the profile's four dimensions, strengths and concerns. Unchanged shape.
2. **Criteria:** one verdict per criterion.

The prompt keeps them apart with one rule: **criteria verdicts never change a dimension level, and unbuilt scope is a missed criterion, never a lower level.** That resolves today's conflict between "never mark down unbuilt scope" and a company's must-haves.

## Prompt assembly

`buildCodeReviewAgentPrompt` (`src/lib/helpers/assessment-evals/build-code-review-agent-prompt.ts`) takes the profile, the pinned reference and the pinned criteria.

**System turn** (byte-stable per role assessment version and profile version, so it stays cacheable):

| Part | Source | Trust |
|---|---|---|
| Instructions | `renderInstructions` + the profile's `procedure` | ours |
| Dimensions | the profile's four, from `CODE_DIMENSION_DEFINITIONS` | ours |
| Rules | `buildEvalSystemTurn`'s shared rules, plus the criteria rules below | ours |
| Citations | `CODE_REVIEW_CITATION_CONTRACT`, unchanged | ours |
| `<brief>` | the brief | company |
| `<reference>` | the pinned reference, rendered per type, with the profile's `referenceGuide` | company |
| `<success_criteria>` | `[C1] (must) text`… for every pinned criterion | company |
| Calibration | `CODE_REVIEW_CALIBRATION` + the profile's `calibration` | ours |
| Answer format | the JSON schema from `buildCodeEvalAgentOutputSchema(profile)` | ours |

Company text is trusted in the same sense the brief is today: it's written by the hiring team, never by the candidate.

**Baseline copies are not in the prompt.** The baseline copies of changed files a `refactor` or `performance` review reads are written to the review slot beside the scope diff, and the user turn points at them. Like every repo file, the reviewer treats them as data. Evals-v2 hands over Outcome's results the same way, since they contain candidate-controlled output.

### Criteria rules

- Judge each criterion exactly once: `met`, `partly_met`, `missed` or `not_applicable`.
- `met` and `partly_met` cite the code that satisfies it. `missed` cites where it should be, or nothing if it was never started. `not_applicable` gives the reason.
- A README or comment saying a criterion is done is a claim, not evidence. Cite the code.
- Criteria never change dimension levels.

## Output contract

`buildCodeEvalAgentOutputSchema(profile)` adds `criteria` beside the existing fields:

```ts
criteria: Array<{
  id: string;                       // a pinned criterion id
  verdict: CriterionVerdict;
  rationale: string;                // ≤ CODE_REVIEW_RATIONALE_MAX_WORDS words
  citations: CodeLineCitation[];    // 0–3, the existing verified shape
}>
```

- `superRefine`: exactly one entry per pinned criterion; `met` and `partly_met` need ≥ 1 citation.
- `CriterionVerdict` in `src/lib/enums/success-criteria.ts`: `met`, `partly_met`, `missed`, `not_applicable`. The values match simulation must-dos so the UI is shared. TS-only.

## Verification and storage

- **Citations** are verified exactly as today (`CodeLineCitationRejection`), and rejections go back to the agent on the existing retry turn.
- **After the last retry**, a criterion whose required citations still fail is stored as `unverified`, rather than failing the whole run. One bad criterion shouldn't throw away a good quality review.

**`assessment_eval_run`** gains one nullable column:

| Column | Type | Notes |
|---|---|---|
| `criteria` | jsonb `StoredCriterionVerdict[]` | Code runs only. `{ id, verdict, rationale, citations }`; `verdict` widens to include `unverified` |

A re-run replaces it with the run, like `dimensions`. Generated migration.

## Feeding the eval chain

A missed must-have reaches Steering as an Outcome-fed incident in [evals-v2](../evals-v2/README.md#steering--were-they-in-control-of-the-agent), not as an issue the reviewer emits. The reviewer's `issues` list ([eval-chain/04](../eval-chain/04-code-eval-output-contract.md)) is unchanged.

## Cost

Criteria add up to eight short entries to the answer and a few hundred tokens to the system turn. The `$1` cap (`CODE_REVIEW_MAX_COST_NANO_USD`) and step limit are unchanged.

## Done when

- A review with criteria stores one verdict per pinned criterion, with verified citations for every `met` and `partly_met`.
- A criterion whose citations fail after retries is stored `unverified`, and the run still completes.
- A seeded submission whose README claims a criterion it didn't build gets `missed`.
- Unit tests: the output schema refine; storing `unverified` for criteria without a valid answer.
