# C5: Cut code quality over to the agent reviewer

**PR:** `refactor(evals): cut code quality over to the agent reviewer`. Series: [README](README.md).

## Context

After C4 both engines exist and the env var picks one. This PR ends the rollout:

1. **Parity.** Judge the same submissions on both engines and compare them by hand. This happens before any code is deleted, and this PR's description records the result.
2. **Cutover.** The agent reviewer becomes the only code-quality engine:
   - the structured path, its helpers and the env switch are deleted;
   - the agent prompt version becomes *the* code-quality version, so v1 runs read as stale and offer a re-run.

**Stored v1 rows stay readable.** Hunk citations keep their schema, type, view kind and UI branch. Only the machinery that *produces* them goes.

## Depends on

- C4 merged, and `CODE_QUALITY_REVIEW_ENGINE=agent` running cleanly in dev on real submissions.
- The parity run below, signed off by the user.

## 1. Parity run (before writing code)

Pick 10–15 submitted assessments that cover:
- a small diff;
- a large diff, over the old 120k-char budget;
- a repo with tests;
- a repo with no baseline;
- a candidate who committed an `AGENTS.md` or `.opencode/`;
- an obviously weak submission and an obviously strong one.

1. Engine `structured`: `bun run ops:run-evals --assessment <id> --eval code_quality --json > parity/structured/<id>.json`, for each assessment.
2. Engine `agent` (restart the stack): the same command, into `parity/agent/<id>.json`.
3. `bun scripts/eval/compare-code-quality-engines.ts --before parity/structured --after parity/agent`. The script is added in this PR. It only reads JSON, so it survives the deletions. It prints one row per assessment:
   - overall level: before → after;
   - per-dimension deltas;
   - verified citation counts;
   - status (completed, citation_failed, failed or settled);
   - for agent runs, `cost_nano_usd` and duration (`completedAt − startedAt`).
4. **Read the citations by hand** for at least five of them: do they point at the code the claim is about? Record in the PR description:
   - level agreement;
   - where the agent disagreed and who was right;
   - mean and max cost;
   - mean duration;
   - any `citation_failed`.

**Gate.** Don't proceed if any of these hold:
- the agent's `citation_failed` rate is above the structured one;
- any run hits the $1 cap;
- a reviewer reads a quarantined config file as instructions (check the one planted `AGENTS.md` case).

Fix it in the prompt or the runner, bump `CODE_QUALITY_AGENT_PROMPT_VERSION`, and re-run.

`parity/` is scratch output. Add it to `.gitignore`, or keep it outside the repo.

## 2. Delete the structured path

Every consumer was checked at main `88583a1`. Re-grep before deleting in case anything new landed.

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

- The parity run in §1, with both engines, before this PR is reviewed.
- After merge: remove `CODE_QUALITY_REVIEW_ENGINE` from `.env` (it's ignored now) and restart the stack so Inngest drops `assessment-evals-code-quality`.
- No migration.

## Verification

- `bun run check`. Unused-export and type errors will surface anything the table missed.
- `rg -n "judgeCodeQuality|prepareReviewDiff|verifyCodeCitations|parseDiffHunks|CODE_QUALITY_REVIEW_ENGINE" src server workers scripts tests` returns nothing.
- **On the answer board:**
  - a v1 run still renders its hunk citations, shows a stale-prompt marker and offers a re-run;
  - re-running it produces a v2 agent run with line citations.
- The Inngest dev server lists only the batch function and the stuck sweep for code quality.
