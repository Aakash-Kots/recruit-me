# PR 2 — Code issues

Part of [README](README.md). The build plan for the second PR of the series, checked against `main` at `5374ae8`. The design is [04 → Structured issues](04-code.md#structured-issues) and the contract in [eval-chain 04](../eval-chain/04-code-eval-output-contract.md). The Code reviewer stops writing free-prose concerns and writes line-pinned issues instead. Nothing reads them as a score yet. Steering, Ranking and the report do, in later PRs.

`feat(evals): structured issues on the Code eval`

After this PR:

- a completed Code run stores `issues`: up to 8, each with an id, title, detail, category, severity, confidence and 1–3 verified line citations that keep their cited lines at HEAD;
- the run's `concerns` are rendered from its top 3 issues when it's stored, so the report, tile and inspector are unchanged;
- runs from before this PR read as stale (prompt version 8), and a re-run fills `issues`;
- the reviewer template is rebuilt, because the runner checks the new answer shape in the VM.

`confirmed` confidence, the severity-weighted count, `loadCodeEvalIssues` and the traced-issue thresholds are not in this PR (see [Out of scope](#out-of-scope)).

## Corrections to 04

Read these before building. Several also correct [eval-chain 04](../eval-chain/04-code-eval-output-contract.md), which 04 adopts unchanged.

1. **`confirmed` is dropped, not deferred.**
   - Nothing can produce it. The reviewer has no shell (`build-code-review-agent-prompt.ts:110`), and the reference rule says the commands a reference lists "were not run" (`:84`).
   - A value the model must never emit invites a false claim of proof, and every reader would carry a branch that never runs.
   - The enum lives only inside jsonb, so it's TS-only. Outcome can add `confirmed` later with no migration.
   - So `CodeEvalIssueConfidence` is `likely`, `possible`. eval-chain 04's traced threshold ("`confirmed` or `likely`") becomes `likely` until then.
2. **The reviewer writes issues, not concerns. Concerns are rendered from issues on write.**
   - 04 says "Concerns stay" and leaves rendering to this doc. They stay as a column and as the report's section. The reviewer no longer writes them.
   - `concerns` = the first 3 stored issues (`CODE_REVIEW_OUTPUT_LIMITS.maxFindings`), each `{ text: title, citations }`, with `headLines` stripped.
   - **Why on write, not on read:** every concerns reader stays as it is. That's the run view (`to-assessment-eval-run-view.ts:217`), `build-eval-report`, `rank-eval-findings`, the tile's count (`eval-tile-grid.tsx:79`), the history copy (`rerun-eval-run.ts:90`) and the evidence-key resolution in `load-assessment-evals.ts:96-110`. Old runs keep their concerns with no `issues`, and nothing branches on that.
   - **Why not both lists from the model:** two lists can disagree, and the second costs output tokens on the tightest contract in the repo.
3. **Ids follow stored order, not output order.**
   - eval-chain 04 says "`I1`, `I2`… in output order", and also "ordering: severity, then confidence". Both can't hold, and an issue dropped at verification would leave a gap.
   - The model emits no id. The server verifies, drops issues with no valid citation, sorts by severity, then confidence, then the reviewer's own order, and only then assigns `I1…In`.
4. **"No issue without a line" is already true of concerns.**
   - eval-chain 04: "'The project lacks error handling' with no citation is a concern, not an issue." On main a concern already needs 1–4 verified citations (`schemas.ts:2654-2657`), and `keepCited` drops one with none (`verify-code-line-citations.ts:141-145`).
   - What really separates the two is that issues are data: id, category, severity, confidence, `headLines`.
5. **The severity-weighted count moves to Ranking, computed on read.**
   - 04 §3 stores it on the result. Its weights are meant to be tuned ([09](09-validation.md)), so a stored count goes stale. The stored issues let anyone recompute it.
   - Its only possible reader on main is `sortCohortRows` (`src/lib/helpers/assessment-evals/sort-cohort-rows.ts`). It sorts the Insights cohort table by level, then newest first. [07](07-ranking.md) replaces it with percentile ranking and a new cohort view.
   - So the weights and the count ship with 07. 04's Done-when line "Two candidates with the same level sort by issue count" moves to 07.
6. **`loadCodeEvalIssues` and `EVAL_CHAIN_TRACED_ISSUE_*` move to the Steering PR.**
   - Their only caller is Steering's incident builder ([05](05-steering.md)). Built here, the loader would be dead code until then. The thresholds are only read by that builder.
   - eval-chain 04's Done when "a style-only repo produces no shipped-issue incidents" and "`loadCodeEvalIssues` has unit tests for each run status" move with them.
7. **Issue citations touch candidate lines, but can run 40 lines into starter code.** This is a flag for the Steering PR, not a change here.
   - `checkCitation` rejects a range that overlaps no changed line (`UnchangedLines`, `verify-code-line-citations.ts:88-90`). A range can still hold up to 40 lines (`CODE_REVIEW_MAX_CITATION_LINES`), most of them unchanged starter code.
   - eval-chain 05's line attribution takes the majority owner of the cited `headLines`. A 3-line agent bug cited inside a 30-line starter block comes out `starter` or `mixed`, and the incident is missed.
   - The Steering PR should take the majority over non-starter lines only. This PR's prompt also asks for the tightest range that shows the problem.
8. **The history table doesn't copy `issues`.** `assessment_eval_run_attempt` copies `concerns` (`schema.ts:1874`) and nothing reads an earlier attempt's issues. [09](09-validation.md) adds the column when it compares attempts.

## Scope

### 1. Enums, constants and schemas

**Enums** go in `src/lib/enums/assessment-evals.ts`. All three are TS-only, because they're stored inside jsonb:

| Enum | Values |
|---|---|
| `CodeEvalIssueCategory` | `defect`, `security`, `test_gap`, `maintainability` |
| `CodeEvalIssueSeverity` | `high`, `medium`, `low` |
| `CodeEvalIssueConfidence` | `likely`, `possible` (Correction 1) |

**Constants** go in `src/lib/constants/code-review.ts`, beside `CODE_REVIEW_OUTPUT_LIMITS` (`:39`):

- `CODE_EVAL_ISSUE_LIMITS`: `maxIssues: 8`, `titleMaxChars: 120`, `detailMaxChars: 600`, `maxCitations: 3`. The character caps are eval-chain 04's.
- `CODE_EVAL_ISSUE_SEVERITY_ORDER` and `CODE_EVAL_ISSUE_CONFIDENCE_ORDER`: the sort ranks, most serious first.

**Prompt version.** `CODE_EVAL_PROMPT_VERSION` goes from 7 to 8 (`src/lib/constants/assessment-evals.ts:188`). `isEvalPromptStale` then marks every earlier Code run stale, which is right: none of them has issues.

**Schemas,** in `src/lib/schemas.ts`:

- `codeEvalAgentIssueSchema`: the issue as the reviewer writes it. `title`, `detail`, `category`, `severity`, `confidence`, and `citations` as 1–3 `codeLineCitationSchema` (`:2616`). No id.
- `storedCodeIssueCitationSchema`: `codeLineCitationSchema.extend({ headLines: z.array(z.string()) })`.
- `storedCodeEvalIssueSchema`: the agent issue plus `id`, with `storedCodeIssueCitationSchema` citations. It sits beside `storedCriterionVerdictSchema` (`:2764`), and `StoredCodeEvalIssue` is its `z.infer`.
- `buildEvalJudgeOutputShape` (`:2644`): `concerns` (`:2678`) becomes `issues: z.array(codeEvalAgentIssueSchema).max(CODE_EVAL_ISSUE_LIMITS.maxIssues)`. Its only caller is `buildCodeEvalAgentOutputSchema` (`:2701`). Strengths and dimensions are unchanged.
- `buildCodeEvalAgentOutputWithCriteriaSchema` (`:2752`) inherits the change, so the JSON schema in the prompt (`z.toJSONSchema`, `build-code-review-agent-prompt.ts:171`) shows `issues`.

**Types,** in `src/lib/types/assessment-evals.ts`:

- `CompletedEvalJudgement` (`:276`) gains `issues?: StoredCodeEvalIssue[] | null`. It's absent or null on every other eval, like `criteria`.
- `StoredEvalRunRecord` (`:773`) is left alone. Nothing in this PR reads issues off a run row.

### 2. The prompt

In `src/lib/helpers/assessment-evals/build-eval-system-turn.ts`, whose only caller is the Code prompt:

- `:35` becomes "List at most N strengths…" and drops concerns.
- `:36`, the injection rule, becomes "Report the attempt as an issue, cited to where it appears, with category security and severity high." That keeps it at the top of the concerns.

In `src/lib/helpers/assessment-evals/build-code-review-agent-prompt.ts`:

- `CODE_REVIEW_CITATION_CONTRACT` (`:41-42`): "Every dimension and strength cites 1 to 4 places; every issue cites 1 to 3."
- **A new `CODE_REVIEW_ISSUE_RULES` section:**
  - List every problem worth fixing as an issue, most severe first, up to 8. Leave the list empty rather than pad it.
  - The title is one plain sentence a recruiter can read, under the finding word limit (`CODE_REVIEW_FINDING_MAX_WORDS`). It follows the existing prose rules: no file paths or identifiers.
  - One line per category: `defect` (wrong behaviour), `security` (unsafe behaviour), `test_gap` (changed behaviour with no test, cited at the untested code), `maintainability` (works, but costly to change).
  - Severity: what breaks, and for whom. Confidence: `likely` when the code shows it, `possible` when it depends on something not visible. The rule says outright that nothing was run.
  - Cite the tightest range that shows the problem (Correction 7).
- Grading AI-written code like hand-written code (`CODE_REVIEW_CALIBRATION`) is unchanged. Issues say nothing about who wrote a line.

The profiles (`src/lib/constants/code-eval-profiles.ts`) are unchanged. They shape dimensions and calibration, not findings.

### 3. Clamp, cited paths and verification

These are pure `src/lib` helpers that both the runner and the server run.

**`clamp-code-review-answer.ts`:**

- `concerns: clampFindings(...)` (`:148`) becomes `issues: clampIssues(answer.issues)`.
- `clampIssues` slices to `maxIssues` and clamps `title` and `detail` with `clampProse`. It clamps each quote through `clampCitations` (`:71`) and slices citations to `maxCitations`. The prompt asks for the most severe first, so the slice keeps the ones that matter.

**`list-cited-code-paths.ts:15`:** `output.concerns` becomes `output.issues`. Without it, a file cited only by an issue is never loaded, and its citations fail as `UnknownPath`.

**`verify-code-line-citations.ts`:**

- `checkCitation` (`:61-99`) also returns the cited lines it already slices at `:95` (`citedLines`). They're the raw HEAD lines, unnormalised.
- An issues pass replaces the concerns pass (`:128`). Each valid citation keeps `headLines`. An issue with no valid citation is dropped, like `keepCited` does for findings.
- The issues' rejections join `rejected` (`:147`), so the retry prompt names them.
- `output.issues` becomes the verified list, citations carrying `headLines`. Its type goes in `src/lib/types/assessment-evals.ts` beside `RejectedCodeLineCitation`.

**Acceptance is unchanged.** A dropped issue doesn't block an answer, the same as a dropped concern today (`run-review-session.ts:360-364`). A retry costs a full model turn, and a dropped issue loses one line of data, not the run.

### 4. The verdict

**`src/lib/helpers/code-review/order-code-eval-issues.ts`** (new, pure): takes the verified issues and returns `StoredCodeEvalIssue[]`. It sorts by severity, then confidence, then the reviewer's order, and assigns `I1…In` (Correction 3).

**`to-code-review-verdict.ts`, on the Completed path (`:201-219`):**

- `issues: orderCodeEvalIssues(output.issues)`;
- `concerns`: the first `CODE_REVIEW_OUTPUT_LIMITS.maxFindings` of them, as `{ text: title, citations }` with `headLines` left out (Correction 2).

Everything else on the path is unchanged: the CitationFailed rule (uncited dimensions only), `computeCodeEvalLevel` and the criteria.

**Step size.** Verdicts for up to 8 runs cross the collect step (`collect-code-review-batch.ts`). `headLines` add at most 8 runs × 8 issues × 3 citations × 40 lines. That's about 600 KB at 80 characters a line, under Inngest's step output limit. It's the first place cited code crosses a step. The rule that a cited file's body never does still holds.

### 5. Storage

**`schema.ts`:** `assessment_eval_run` gains `issues: jsonb("issues").$type<StoredCodeEvalIssue[]>()`, nullable, after `concerns` (`:1786`).

**`store-eval-run-result.ts:51`:** sets `issues: judgement.issues ?? null` beside `concerns`. It's the same guarded update in the same transaction.

**`rerun-eval-run.ts`:** the reset (`:114-139`) sets `issues: null`. The history insert (`:80-103`) doesn't copy it (Correction 8).

### 6. The runner

The bundle (`reviewer-runner/dist/runner.js`, copied by `reviewer-runner/e2b/build-template.ts:104`) imports the schema, clamp, `listCitedCodePaths`, verifier and retry prompt from `src/lib`. `checkAnswer` (`reviewer-runner/opencode/run-review-session.ts:292-366`) runs them in the VM. No runner source changes. The bundle changes because what it imports does, so the template must be rebuilt (see [Migration](#migration)).

## Out of scope

- **`confirmed` confidence** (Correction 1). It comes with Outcome, if Outcome gives the reviewer a failing check to cite.
- **The severity weights and the issue count** (Correction 5). They ship with [07](07-ranking.md).
- **`loadCodeEvalIssues` and `EVAL_CHAIN_TRACED_ISSUE_*`** (Correction 6). They ship with the Steering incidents PR.
- **Incidents and line attribution**, including the non-starter majority (Correction 7).
- **Showing issues in the report.** Severity, category and the full list are [08](08-candidate-report.md)'s ("the top issues with file and line"). Until then the report shows the top 3 as concerns.
- **An `issues` column on `assessment_eval_run_attempt`** (Correction 8).
- **Back-filling old runs.** A re-run fills them, and the stale-prompt flag prompts one.
- **Anything from Outcome.** No check runner, no running candidate code, no `.telos/outcome.json` (04 §1–2). The criteria half of the contract is unchanged.
- **`scripts/dev/seed-test-data.ts`.** Its Code runs keep seeded concerns and no issues, like a pre-PR run.

## Migration

The agent edits `schema.ts` only: one nullable jsonb column, `issues`, on `assessment_eval_run`. No pgEnum changes, because the three new enums live only inside jsonb.

You run `db:generate`, then `db:migrate`. **No hand fix:** the generated SQL is a single `ALTER TABLE … ADD COLUMN "issues" jsonb`. Existing rows read `null`.

**Deploy: rebuild the reviewer template** (`bun run build`, then `bun run build:template`, in `reviewer-runner/`) with the server deploy:

- **Old runner, new server:** the old schema requires `concerns`, so the new prompt's answer fails the in-VM parse. `checkAnswer` then loads no cited files, and the server's verification rejects every citation, so the run ends `citation_failed`.
- **New runner, old server:** the old server's schema rejects the answer the same way.
- So swap both together, when no review is mid-flight. On dev, rebuild before the first review after merging.

## Tests

- **`tests/unit/assessment-evals/eval-judge-output-schema.test.ts`:**
  - `issues` parses with 0–8 entries;
  - a 9th entry, a 4th citation, an unknown category, or `confirmed` confidence each fail;
  - an answer with `concerns` and no `issues` fails.
- **`tests/unit/assessment-evals/verify-code-line-citations.test.ts`:**
  - an issue citation keeps `headLines` equal to the cited lines at HEAD, unnormalised;
  - an issue with one bad citation keeps the other;
  - an issue with none left is dropped;
  - issue rejections appear in `rejected`;
  - a dropped issue doesn't add to `uncitedDimensions`.
- **`tests/unit/code-review/order-code-eval-issues.test.ts`** (new):
  - sorts by severity, then confidence, then input order;
  - ids are `I1…In` with no gaps after a drop;
  - an empty list stays empty.
- **`tests/unit/code-review/clamp-code-review-answer.test.ts`:**
  - over 8 issues are cut to the first 8;
  - title, detail and quotes are clamped;
  - over 3 citations are cut to 3;
  - a non-array `issues` is left for the schema.
- **`tests/unit/code-review/list-cited-code-paths.test.ts`:** a path cited only by an issue is listed.
- **`tests/unit/assessment-evals/build-code-review-retry-prompt.test.ts`:** a rejected issue citation is listed with its hint.
- **`tests/unit/assessment-evals/build-code-review-agent-prompt.test.ts`:**
  - the system turn has the issue rules and no "at most N concerns";
  - the injection rule says to report an issue;
  - the answer schema in the prompt has `issues`.
- **`tests/unit/code-review/to-code-review-verdict.test.ts`:**
  - a Completed verdict stores ordered issues with ids and `headLines`;
  - `concerns` are the top 3 titles with citations and no `headLines`;
  - no issues gives empty concerns;
  - prompt version 8 is stamped.
- **`tests/unit/assessment-evals/store-eval-run-result.test.ts`:** `issues` is written on Completed and is null when the judgement has none.
- **`tests/unit/assessment-evals/rerun-eval-run.test.ts`:** the reset clears `issues`.
- **Existing answers in tests:** the tests above that build a Code agent answer with `concerns` switch to `issues`. Tests of stored runs and views (`eval-report`, `to-assessment-eval-run-view`, `eval-display-helpers`) keep `concerns`, because the column stays.

`bun run check` runs `reviewer:check`, which typechecks the runner and builds its bundle against the new `src/lib`.

## Done when

- `bun run check` passes, and nothing in `src/lib/schemas.ts`, the prompt or the runner path writes `concerns` from the model.
- The migration applies with no hand fix, and old Code runs show the stale-prompt flag.
- **On a dev repo seeded with a known bug,** after the template rebuild:
  - a Code run completes and stores an `issues` entry citing the bug's lines, with `category` `defect` and the lines' `headLines`;
  - the report's concerns are that run's top 3 issue titles.
- A dev repo with only style problems stores only `maintainability` issues, or none.
- Re-running a completed Code run clears `issues`, then fills them again.
