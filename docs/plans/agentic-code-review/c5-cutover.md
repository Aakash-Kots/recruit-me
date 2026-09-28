# C5: Cut code quality over to the agent reviewer

**PR:** `refactor(evals): cut code quality over to the agent reviewer`. Series: [README](README.md).

## Context

After C4 both engines exist and the env var picks one. This PR ends the rollout: the agent reviewer becomes the only code-quality engine.
- The structured path, its helpers and the env switch are deleted.
- The agent prompt version becomes *the* code-quality version, so v1 runs read as stale and offer a re-run.

**Stored v1 rows stay readable.** Hunk citations keep their schema, type, view kind and UI branch. Only the machinery that *produces* them goes.

## Depends on

- C4, which ships in the same PR.

## 1. Parity run: skipped

This was planned as a side-by-side comparison of both engines on 10–15 real submissions before any code was deleted. The user decided to skip it and delete the structured path outright. So no compare script was added, and the PR records no parity numbers.

## 2. Delete the structured path

Every consumer was re-checked on the branch before deleting. The table also missed `FetchedReviewDiff`, which was orphaned too.

| Delete | Why it is safe |
|---|---|
| `workers/workflows/assessment-evals/evaluate-code-quality.ts` and its `functions.ts` entry | The batch function is the only code-quality consumer. |
| `workers/activities/assessment-evals/judge-code-quality.ts`, `measure-review-diff.ts` | They're only used by the deleted workflow. |
| `src/server/services/assessment-evals/judge-code-quality.ts`, `measure-review-diff.ts`, `fetch-review-diff.ts` | Same. |
| `src/lib/helpers/assessment-evals/build-code-quality-messages.ts`, `prepare-review-diff.ts`, `verify-code-citations.ts`, `parse-diff-hunks.ts`, `to-review-diff-file-status.ts` | Their only consumers are the files above. |
| `codeQualityJudgeOutputSchema` + `CodeQualityJudgeOutput` (`schemas.ts`) | These are the judge's output. **Keep `codeCitationSchema` / `CodeCitation`**: stored v1 rows and `CodeEvalCitationView` use them. |
| `CodeCitationRejection`, `ReviewDiffFileStatus` (enums) | They're only used by the deleted verifier and diff prep. |
| Types: `PreparedReviewDiff`, `ReviewDiffFile`, `DiffHunk`, `VerifyCodeCitationsInput`, `CodeCitationVerification`, `RejectedCodeCitation`, `CodeQualityRetryFeedback`, `BuildCodeQualityMessagesInput`, `MeasuredReviewDiff`, and any other type only these files use | They are orphaned by the deletions. |
| Constants: `ASSESSMENT_EVAL_MAX_DIFF_CHARS`, `ASSESSMENT_EVAL_COMPARE_FILE_CAP` | Diff budgeting is gone. **Keep** `ASSESSMENT_EVAL_REASONING_EFFORT`, `ASSESSMENT_EVAL_TIMEOUT_MS` and both concurrency constants, because the other evals use them. |
| Tests: `parse-diff-hunks`, `prepare-review-diff`, `build-code-quality-messages`, `verify-code-citations` tests; the `codeQualityJudgeOutputSchema` cases in `eval-judge-output-schema.test.ts` | Their subjects are deleted. Keep the file's other cases. |
| `CodeQualityReviewEngine` enum, the `CODE_QUALITY_REVIEW_ENGINE` env var (`src/env.ts`, `.env.example`), the conditional in `functions.ts` | The switch is over. Register `reviewCodeQualityBatchFunction` and `reconcileStuckCodeReviewsFunction` plainly. |

Also:
- **Version:** `CODE_QUALITY_AGENT_PROMPT_VERSION` folds into `CODE_QUALITY_PROMPT_VERSION = 2`. Delete the agent-named constant and update its users:
  - the prompt builder;
  - `toCodeReviewVerdict`;
  - `listEvalScopeLines`' branch. Compare against a new `CODE_QUALITY_FIRST_AGENT_PROMPT_VERSION = 2`, because "is this an agent run" must stay true for v3+.

  `ASSESSMENT_EVAL_PROMPT_VERSIONS` already points at `CODE_QUALITY_PROMPT_VERSION`. Every v1 run now shows `isPromptStale` and offers a re-run, which the A1 UI already handles.
- **Catalog copy:** `ASSESSMENT_EVAL_CATALOG[CodeQuality].description` becomes: "Structure and design, readability, error handling and testing, reviewed by an agent that reads the submitted repository, with every claim cited to the lines it rests on."
- **`is-ignored-diff-path.ts`** stays; the runner uses it.
- **`EvalCitationKind.Code` + its UI branch + `CodeEvalCitationView`** stay. JSDoc on `codeCitationSchema`: "A hunk citation from v1 code-quality runs; kept to display stored rows."

## 3. Docs

- `docs/plans/timed-assessments/mvp/r1-eval-pipeline-code-quality.md`: add a banner at the top, "Superseded for code quality by [agentic-code-review](../../agentic-code-review/README.md) (C5). The run lifecycle, storage and dimensions described here still hold."
- `docs/plans/timed-assessments/mvp/r4a-runnability-sandbox-and-proxy.md`: add a note that the proxy, run tokens and `cost_nano_usd` / `provider_sandbox_id` / `token_hash` shipped in C1 (OpenAI-compatible). R4a adds the Anthropic passthrough and reuses the reviewer template and runner, with one VM per candidate.
- `docs/plans/timed-assessments/analytics/a1-answer-board-evals.md`: in its citation section, note that code citations are now line ranges (`EvalCitationKind.CodeLines`).
- `docs/plans/metrics-cleanup/b1-structured-completion-model-routing.md`: note that code quality no longer goes through `createStructuredCompletion`, and the proxy forces ZDR. B1 still applies to the other evals.

## What the user runs

- After merge: remove `CODE_QUALITY_REVIEW_ENGINE` from `.env` (it's ignored now) and restart the stack so Inngest drops `assessment-evals-code-quality`.
- `E2B_REVIEWER_TEMPLATE_ID` must be set, with the template built, wherever code quality runs. Without it every code-quality run fails.
- No migration.

## Verification

- `bun run check`. Unused-export and type errors will surface anything the table missed.
- `rg -n "judgeCodeQuality|prepareReviewDiff|verifyCodeCitations|parseDiffHunks|CODE_QUALITY_REVIEW_ENGINE" src server workers scripts tests reviewer-runner sandbox-daemon` returns nothing.
- **On the answer board:**
  - a v1 run still renders its hunk citations, shows a stale-prompt marker and offers a re-run;
  - re-running it produces a v2 agent run with line citations.
- The Inngest dev server lists only the batch function and the stuck sweep for code quality.
