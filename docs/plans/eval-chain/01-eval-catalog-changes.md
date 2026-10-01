# 01 — Eval catalog changes

Part of [README](README.md). Independent of the chain; can land first.

Three changes to the `assessment_eval` enum, done together because they share one migration:

1. **Rename** `code_quality` → `code` (label "Code").
2. **Remove** `runnability`. It was listed but never built.
3. **Retire** `observed_workflow` as a score. Its recording pipeline moves inside AI collaboration ([06](06-targeted-recording-check.md)).

## 1. Rename `code_quality` → `code`

### What gets renamed

The **eval's identity** gets renamed. The **code review mechanism** that produces it does not:

- **Renamed:** the enum value, the TS member, the eval's constants and dimension enum, the label, and the one batch function and its file.
- **Kept:** "code review" names the agentic reviewer (VM, slots, capacity lock, `CODE_REVIEW_*`, ~70 `code-review*` files). Renaming those adds churn with no change in meaning, so they stay.

| Area | Today | After |
|---|---|---|
| pgEnum value | `assessment_eval` `'code_quality'` (`schema.ts:333`) | `'code'` |
| TS enum | `AssessmentEval.CodeQuality` (`src/lib/enums/assessment-evals.ts:8`) | `AssessmentEval.Code` |
| Dimension enum | `CodeQualityDimension` (`:29`) | `CodeDimension` (same values) |
| Constants | `CODE_QUALITY_PROMPT_VERSION`, `CODE_QUALITY_FIRST_AGENT_PROMPT_VERSION`, `CODE_QUALITY_DIMENSIONS` (`src/lib/constants/assessment-evals.ts:187-248`) | `CODE_EVAL_PROMPT_VERSION`, `CODE_EVAL_FIRST_AGENT_PROMPT_VERSION`, `CODE_EVAL_DIMENSIONS` |
| Schema | `codeQualityAgentOutputSchema`, `CodeQualityAgentOutput` (`src/lib/schemas.ts:153, 2531-2537`) | `codeEvalAgentOutputSchema`, `CodeEvalAgentOutput` |
| Types | `src/lib/types/assessment-evals.ts:21, 35, 272-300` | follow the schema names |
| Catalog | label "Code quality", question "Is the code they wrote well made?" | label **"Code"**; question and description reworded as an overall code judgement |
| Inngest function | id `assessment-evals-code-quality-batch`, file `workers/workflows/assessment-evals/review-code-quality-batch.ts` | id `assessment-evals-code-batch`, file `review-code-batch.ts` |
| Trigger filter | `` event.data.eval == '${AssessmentEval.CodeQuality}' `` (`review-code-quality-batch.ts:51`) | follows the enum |
| Landing copy | `evaluation-section.tsx:82,243,247`, `hero-session-frame.tsx:111`, `how-it-works-section.tsx:50` | "Code" |
| Env comments | `.env.example:115-117`, `src/env.ts:45` | reworded |
| Other references | `src/lib/constants/code-review.ts:19`, `assessment-kinds.ts:31`, `resolve-eval-eligibility.ts:30`, `to-assessment-eval.ts:16`, `describe-eval-scope.ts:41`, `code-review/dedupe-eval-run-requests.ts`, `list-cited-code-paths.ts`, `to-code-review-verdict.ts`, `services/code-review/{reconcile-stuck-code-reviews,reserve-code-review-capacity}.ts`, `workers/workflows/functions.ts:6,40`, `reviewer-runner/opencode/run-review-session.ts:25,311`, `scripts/dev/{seed-test-data,smoke-code-review}.ts` | follow the rename |
| Tests | ~31 files under `tests/unit` | follow the rename |

**Size:** about 34 code files and 31 test files. Old plan docs are history and are **not** rewritten. Only `docs/plans/timed-assessments/mvp/r1-eval-pipeline-code-quality.md` gets a one-line pointer to this doc.

`reviewer-runner` only imports the schema identifier and holds no `code_quality` string, so the E2B reviewer template needs no rebuild.

### Deploy notes

- **Inngest function id.** Renaming the id registers a new function and drops the old one. A batch waiting in the old function's batch window is lost; the stuck-run sweep (`reconcile-stuck-code-reviews`) fails those runs, and they can be re-run. Deploy when no code runs are in flight.
- **Queued events.** Events already queued with `eval: "code_quality"` match no trigger after deploy. Same remedy.
- **Bookmarked URLs.** `?eval=code_quality` falls through `toAssessmentEval`'s default, which is now `code`, so old links still land on the Code tab. Nothing to do.
- **Copilot history.** `copilot_action.input` and `preview` jsonb hold `enabledEvals` and are parsed with `z.enum(AssessmentEval)` (`schemas.ts:1614, 6033`). Old rows would stop parsing. Wrap those two fields in a preprocess that maps `code_quality` → `code` and drops `runnability` and `observed_workflow`, and name it for what it does (`normalizeLegacyEvalList`). It is the one place legacy values are read.

## 2. Remove `runnability`

**No runnability code was ever built.** R4a's proxy and token pieces shipped as the generic eval model proxy (`server/middleware/eval-run-auth.ts`, `EVAL_MODEL_PROXY_EVALS`), which the code eval uses. **Keep those.**

Remove:

- the pgEnum value (`schema.ts:336`) and the TS member (`src/lib/enums/assessment-evals.ts:11`);
- the catalog entry (`src/lib/constants/assessment-evals.ts:47-52`), the "R4b appends runnability" comment (`:61-62`) and the prompt-versions comment (`:490-491`). `ASSESSMENT_EVAL_PROMPT_VERSIONS` and `ASSESSMENT_EVAL_DIMENSIONS` can become full `Record`s instead of `Partial`;
- `src/lib/constants/assessment-kinds.ts:34`;
- the switch case in `describe-eval-scope.ts:110`;
- `list-visible-assessment-evals.ts`. It exists mostly to hide unshipped evals, so delete it if nothing else needs it;
- test references: `eval-display-helpers.test.ts:60,106`, `resolve-eval-eligibility.test.ts:67`, `issue-simulation-assessment.test.ts:232`, `list-assessment-setting-rows.test.ts:18,38`;
- the plan docs `docs/plans/timed-assessments/mvp/r4a-runnability-sandbox-and-proxy.md` and `r4b-runnability-eval.md`. Replace them with nothing; the timed-assessments README gets a one-line "removed 2026-10-01, see eval-chain/01".

## 3. Retire `observed_workflow` as a score

The recording is still watched, but only around incidents and inside the AI-collaboration run. Here we remove the eval's identity:

- the pgEnum value and the TS member;
- its catalog entry, dimensions (`OBSERVED_WORKFLOW_DIMENSIONS`, `ObservedWorkflowDimension`), prompt version, and provider note (`OBSERVED_WORKFLOW_PROVIDER_NOTE` moves to AI collaboration's setup copy);
- `workers/workflows/assessment-evals/evaluate-observed-workflow.ts`, `judge-observed-workflow*.ts` (service, inputs and activity), and `build-observed-workflow-messages.ts`;
- its config gate in `list-configurable-assessment-evals.ts:25` and its tile, sheet and report section. [08](08-incident-report-ui.md) covers what replaces them in the UI.

What moves rather than goes (owned by [06](06-targeted-recording-check.md)):

- the Gemini video client;
- window and clip building;
- per-window observation and `O:` keys;
- the finalize handshake;
- recording eligibility (`LowRecordingCoverage`, `FootageDeleted`, `NoObservableFootage`, `RecordingConsentPredatesAnalysis`).

The settle reasons stay in `AssessmentEvalSettleReason`. They now settle **parts** of an AI-collaboration run instead of a whole eval (see [03](03-chain-orchestration.md)).

## The migration

`schema.ts` changes: the `assessment_eval` pgEnum becomes `['code', 'ai_collaboration', 'engineering_process']`.

**drizzle-kit will generate SQL that fails.** It doesn't detect value renames, so it emits drop and recreate with a `USING col::assessment_eval` cast. That fails because:

- rows still hold `'code_quality'`;
- nearly every `role_assessment.enabled_evals` and `assessment.evals` array holds `'runnability'` and `'observed_workflow'`, because the defaults pin every value (`enum_range(null::assessment_eval)`, migrations 0052, 0060, 0082);
- the `enum_range` defaults depend on the type, which blocks `DROP TYPE`.

The generated SQL needs a hand fix, the same exception as migration 0067 (see the `migrate-syncs-from-main` lesson). The fix must be pushed to main, or `db:migrate` overwrites it. Order:

1. `ALTER TYPE assessment_eval RENAME VALUE 'code_quality' TO 'code';` This keeps every code run row and every array entry.
2. Clean the arrays: `UPDATE role_assessment SET enabled_evals = array_remove(array_remove(enabled_evals, 'runnability'), 'observed_workflow')`, and the same for `assessment.evals`.
3. Delete the `observed_workflow` run rows. Their `assessment_recording_observation` rows go with them (check the FK's `ON DELETE`; delete explicitly if it isn't cascade). This is dev data plus a handful of demo runs. Say so in the PR.
4. `ALTER COLUMN … DROP DEFAULT` on both array columns.
5. Drizzle's recreate: to text, drop type, create type, cast back.
6. Restore the defaults as `enum_range(null::assessment_eval)`, as schema.ts declares them.

Drizzle runs every pending migration in one transaction, so a failure leaves the DB untouched.

**The user runs** `db:generate`, approves the hand fix, then runs `db:migrate`. Per CLAUDE.md, no agent runs these.

## Done when

- No `code_quality`, `CodeQuality`, `runnability` or `observed_workflow` identifier remains in `src/`, `workers/`, `server/`, `scripts/` or `reviewer-runner/`. Legacy-value mapping lives only in `normalizeLegacyEvalList`, and recording settle reasons are kept.
- `bun run check` passes.
- On the dev DB after migrate:
  - existing code runs show under **Code**;
  - no array contains a removed value;
  - a new brief defaults to all three evals.
