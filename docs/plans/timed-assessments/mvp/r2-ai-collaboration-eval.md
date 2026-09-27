# R2 — AI-collaboration eval

PR title: `feat(evals): AI-collaboration eval`

Part of [07 — MVP PR split](../07-mvp-pr-split.md). Implements [06 — Evals](../06-evals.md) §4 (`ai_collaboration`) and rule 3 of §2. Built on [R1](r1-eval-pipeline-code-quality.md) and on [R3](r3-engineering-process-eval.md)'s evidence-key citations.

## Context

This PR adds the `ai_collaboration` eval, which answers "how intelligently did they work with AI?". It rates four dimensions from 1 to 5:
- prompt clarity and context;
- task decomposition;
- verification of AI output;
- steering and recovery.

It judges data we already hold (the capture tables plus the 09b and 09c outputs), so it needs no sandbox. It is also the largest of the three server-side pipelines. Candidates can run many agent sessions, and a whole transcript never goes to one model call. Each session is condensed into a small, cited **digest** in its own map step, and the judge reads only the digests.

What it does **not** ship:
- the run table, the lifecycle services, the judge contract, the orchestrator or the ops script (all from R1);
- the evidence-key citation schema, its shown-set check or the DB key resolver (from R3; this PR widens them);
- any UI (A1);
- re-scoring prompts or rebuilding the reasoning graph. 09b and 09c outputs are read, never recomputed.

## Depends on

- **From R1:**
  - `INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED` `{ runId, eval, organizationId, attempt }`, and the per-eval skeleton:
    - `retries: ASSESSMENT_EVAL_RETRIES`;
    - org and global concurrency;
    - `singleton` on `runId`;
    - `onFailure` → `executeFailEvalRunActivity`;
    - trigger `if: "event.data.eval == 'ai_collaboration'"`;
    - `claim` first (exit on null), `store` last;
  - the services `claimEvalRun`, `settleEvalRun`, `storeEvalRunResult` and `EvalJudgement`;
  - `buildEvalJudgeOutputSchema`, `buildEvalSystemTurn`;
  - `resolveEvalEligibility` and `AssessmentEvalSettleReason` / `ASSESSMENT_EVAL_SETTLE_SUMMARIES`;
  - `ASSESSMENT_EVAL_CATALOG`, `ASSESSMENT_EVALS_AVAILABLE`, `EvalDimensionDefinition<TKey>`;
  - `ASSESSMENT_EVAL_CITATION_ATTEMPTS`, `ASSESSMENT_EVAL_MAX_CITATIONS_PER_ITEM`, `ASSESSMENT_EVAL_TIMEOUT_MS`, `ASSESSMENT_EVAL_REASONING_EFFORT`;
  - `MODEL_ASSESSMENT_EVAL`, `LlmCallStage.AssessmentEval`;
  - `workers/activities/assessment-evals/to-inngest-error.ts`;
  - `ops:run-evals`.
- **From R3** (earlier in 07's order):
  - `evidenceKeyCitationSchema` and the `EvalCitation` union widened with it;
  - `verify-evidence-key-citations.ts` (the shown-set check);
  - `resolve-eval-evidence-keys.ts` (the DB check), to which this PR adds the `E:` and `M:` kinds.
- **T3** (before R2 in 07's order): R2 reads no T-track field. It only needs the collect path to keep sending prompt scoring and the freeze for instrumented environments, and T3 keeps both.
- **Shipped capture:**
  - own-harness: 01, 02, 08a–08d;
  - 09a (the metrics rollup);
  - 09b (`workers/workflows/workbench/score-prompts.ts`);
  - 09c (`judge-reasoning-chunk.ts`, `load-latest-reasoning-snapshot.ts`).

### Needs from R1

Nothing outstanding. R1's `settleEvalRun` (`running` → `not_assessable`), its schema factory and its system-turn builder cover every need this doc started with. R2 edits three R1 files, each by one line or entry:
- `create-eval-runs.ts` passes `promptCount: null` to the eligibility helper;
- `ASSESSMENT_EVALS_AVAILABLE` gains `AiCollaboration`;
- `ASSESSMENT_EVAL_SETTLE_SUMMARIES` gains two sentences.

## Reconciliation with what shipped (read before coding)

- **`renderSessionTranscriptWithinBudget` can't be the digest input.** 06 and 07 say to reuse it, but:
  - it renders `<prompt number=…>` blocks and `role: text` lines with **no evidence keys and no session events**;
  - it is tied to the `WORKBENCH_PROMPT_SCORE_*` budgets.

  A digest has to cite, so R2 renders each session with **`buildReasoningSlice`**. It already emits `[E:…]` / `[M:…#…]` keyed lines, `refKeys` and `promptKeys`, and flattens whitespace, so no text can start a forged line.
- **`verifyReasoningEvidence` checks a graph delta, not a judge result.** Its input is `{ delta, refKeys, promptKeys }`. R2 uses R3's `verifyEvidenceKeyCitations` instead, which applies the same rule (a key must be in the shown set) to R1's judge output shape.
- **Evidence keys:** `to-reasoning-evidence-key.ts` has `E:<eventId>`, `M:<agentSessionId>#<ordinal>` and `C:<sha>`. There is no code-edit key (see Open questions).
- **The 15-minute grace races the 09b and 09c outputs.** Both of these wait `WORKBENCH_TELEMETRY_LATE_GRACE_MS` before doing their work:
  - `score-prompts.ts` sleeps it, then scores;
  - `freeze-repository.ts` sleeps it, rolls up metrics, then sends the final 09c snapshot.

  06's plain `step.sleep` of the same length would wake R2 **at the moment those jobs start**, and it would read pending prompts and a non-final snapshot. See Pipeline.
- **`assessment_workbench_metrics.promptQualityMean` can be stale.** It is written by the rollup, which can run before 09b finishes. R2 computes the means from `assessment_prompt` with `computePromptDimensionMeans`.
- **The 08c ledger is own-harness only.** `assessment_code_edit` is written by harness services alone: `agent_tool` rows from V6, and `human` / `agent_shell` rows from V7 (08d).
- **Capture can't be decided at `create-runs`.** Late hook events and transcript uploads land during the grace, so only the `local` rule is decisive when R1 creates runs.
- **`assessment_prompt.agentSessionId` is `NOT NULL`,** so "has prompts" implies at least one session to digest. 06's "no sessions, prompts or hook events" narrows to "no prompts".
- **The judge's model may differ from the digests' model.** `createStructuredCompletion` tries `MODEL_UNION_ALPHA` first. `EvalJudgement.modelId` / `providerSlug` record the judge's serving model; digest calls are visible only in `llm_usage`.
- **Disclosure copy doesn't mention automated evaluation.** V1–V7 disclose capture, and 09b already scores prompts under the same copy. This is an open question, not changed here.

## As built (where the code departs from this doc)

The sections below are the original plan. Where they disagree with this list, the code and this list win.

- **No 09b prompt scoring anywhere.** Prompt scoring is being removed, so R2 reads none of it:
  - no `<prompt_scores>` block;
  - no `computePromptDimensionMeans`;
  - no wait on pending scores.

  The dimension descriptors drop their "informed by 09b" notes. Prompt clarity is judged from the prompts themselves, through the digests.
- **Prompts are counted from `prompt_submitted` session events**, grouped by `agentSessionId`, not from `assessment_prompt` rows.
- **Workbench is judged too.** Both instrumented environments capture sessions, so only `local` is `not_assessable`. The judge's system turn carries a capture note that depends on the environment. Workbench has no edit ledger.
- **The local rule lives in `resolveEvalEligibility`**, which already receives `environment`, and `create-eval-runs.ts` is unchanged. "No prompts" settles in the workflow through R3's `settle-eval-run` activity (`not_assessable` / `no_captured_prompts`).
- **The settle wait is `sleepUntil(submittedAt + grace)`**, then bounded polling for a final 09c snapshot that is `completed` or `failed`. `snapshot-reasoning` is a singleton that skips, so a final run can be dropped behind a scheduled one. When the rounds run out, the judge reads the latest completed narrative and `<coverage>` says it is not final.
- **`buildReasoningSlice` takes an optional `chunkMaxChars` and `detail`.** Both default to 09c's values, so 09c's output doesn't change.
  - R2 passes `ASSESSMENT_EVAL_AI_SESSION_CHUNK_CHARS` (4k), so each chunk is about one turn.
  - R2 also passes `ReasoningSliceDetail.Full`. The slice then renders every agent tool call from the transcript with what it acted on:
    - an edited file with its −/+ line counts;
    - a written file with its line count;
    - a read file's path;
    - a shell command;
    - a search pattern.
  - A failed call gets a head-and-tail clip of its output, as does every shell run. The name-only `agent_tool_used` lines are dropped where the transcript has the calls. Compaction summaries are kept, and prompts and replies are clipped at 8k and 4k instead of 2k and 600.
- **Session slices include worktree events with no `agentSessionId`** (diff views, saves, terminal commands) that fall within the session's span. Those events are how the candidate checks the agent's work.
- **One shared judge loop.** R3's complete → resolve → verify → retry loop moved to `run-evidence-key-judge.ts`, and both R2 and R3 call it. `EngineeringProcessMessages` became the shared `EvidenceKeyJudgeMessages`. The retry block moved to `render-evidence-key-retry.ts`, and key classification to `classify-evidence-key.ts`.
- **Digest verification is against the session's own shown set only**, with no database lookup. The judge's shared loop resolves every surviving key before a claim stands.
- **Nothing is cut from the middle of a session: windows, then a rollup.** There is no 60k head-and-tail fit.
  - **Windows.** `group-reasoning-chunks-into-windows.ts` packs a session's chunks into windows of up to `ASSESSMENT_EVAL_AI_WINDOW_MAX_CHARS` (60k). A turn too long for one window is split at line breaks, and the windows after the first are marked as continuing it. Only a session with more than `ASSESSMENT_EVAL_AI_MAX_WINDOWS_PER_SESSION` (40) windows loses middle windows, and those are counted.
  - **Window digests.** Each window gets its own digest call, verified against that window's shown keys only.
  - **Session rollup.** A rollup call then merges a session's window digests into one session digest (8 items per list) and may cite only keys that the window digests cite. A session with one window copies its window digest without a model call.
  - **Steps.** Per session, in turn:
    1. `list-windows-<session>` returns the window keys;
    2. `digest-window-<session>-<windowKey>`;
    3. `roll-up-session-<session>`.

    Each step re-renders the session, so only keys and counts cross a step. A step that exhausts its retries is caught and counted: undigested windows reach the rollup prompt and `<coverage>`, and undigested sessions reach `<coverage>`. If no session digest was stored, `EvalNoSessionDigestsError` is thrown, which is non-retriable.
  - **Tagging.** Each `<session>` in the judge prompt is tagged `parts=<digested>/<total>`.
- **Digests are persisted** in `assessment_ai_collaboration_digest`, with one row per (run, attempt, session, window) plus one session-scope row. Each row has the prompt version, the serving model and the source size. A new attempt clears the rows of older attempts. The judge reads the session rows for its own run attempt.
- **`<turn_features>`** is computed deterministically by `summarize-ai-collaboration-turns.ts` over every prompted session, including those past the 12-session cap, with no model call. The judge sees it as context that can't be cited. It counts:
  - prompt shape: median length, short, pasted or code-block, naming a file, planning;
  - edit turns, and how many were checked (a diff view, save or terminal command in the worktree before the next prompt);
  - interrupted and failed turns;
  - agent tool calls and errors;
  - the candidate's own commands and their test, build, lint and typecheck subset.

  In own-harness, candidate commands and diffs aren't captured, so the checked and command counts undercount, and the capture note says so.
- **Edit retention reads `patch`** (what landed) from `applied` / `modified` rows, in `resolvedAt ?? proposedAt ?? createdAt` order. Paths match through `isSameEditPath`, now shared with snapshot subtraction.

## Pipeline

`workers/workflows/assessment-evals/evaluate-ai-collaboration.ts` exports `evaluateAiCollaborationFunction`, id `"assessment-evals-ai-collaboration"`, on R1's skeleton:

```text
step "claim"                          claimEvalRun → null exits
step "read-settle-state-0"            → { settleAt, pendingPromptCount, finalSnapshotSettled }
step.sleepUntil("await-late-telemetry", settleAt)      settleAt = submittedAt + WORKBENCH_TELEMETRY_LATE_GRACE_MS
step "read-settle-state-<round>"      (round ≥ 1) re-read after each poll sleep
  step.sleep("await-derived-<round>", ASSESSMENT_EVAL_AI_SETTLE_POLL_MS)   while not settled
step "list-sessions"                  → { sessions: [{ agentSessionId, promptCount }], omittedCount, promptCount }
                                      promptCount = 0 → step "settle" (settleEvalRun, NoCapturedPrompts) and return
step "read-session-<agentSessionId>"  (map) → { agentSessionId, digest | null }
step "judge"                          context + digests → completion → shown-set check → DB check → ≤1 retry → EvalJudgement
step "store"                          storeEvalRunResult
```

- **Claim first, as R1's skeleton does,** so a stale attempt exits at once instead of sleeping. The row reads `running` through the settle, and A1 should word a `running` `ai_collaboration` row as "waiting for late activity".
- **`sleepUntil`, not `sleep`.** On an ops re-run `settleAt` is in the past and the step resumes at once, so no Needs-from-R1 flag is required.
- **Settled** means both of these hold:
  - no `assessment_prompt` row for the assessment is `pending` (scored and failed both count);
  - a `final` 09c snapshot row has reached `completed` or `failed`.

  Poll rounds are keyed by round number, which is their identity, so replay memoisation stays aligned. After `ASSESSMENT_EVAL_AI_SETTLE_POLL_ROUNDS` the run proceeds with what exists. The shortfall (for example "09b scores missing for 4 prompts", "reasoning narrative not final") goes to the judge as a coverage line.
- **Steps stay small.** Transcripts, slices and prompt text never leave a step. A digest is bounded by its schema caps (below), so twelve digests are tens of KiB against Inngest's 4 MiB run cap. `judge` returns the bounded `EvalJudgement`, as R1's does.
- **Session cap.** `list-sessions` selects the sessions with at least one prompt, then keeps the top `ASSESSMENT_EVAL_AI_MAX_SESSIONS` by prompt count, ties to the earliest.
  - Sub-agent and Copilot sessions normally have no prompts, so they appear only as counts.
  - The rest go into `omittedCount`, and the judge is told how many.
  - `EvalJudgement` has no truncation field, so `wasTruncated` stays false. The omission is stated in the judge's coverage block and so in its summary.
- **A digest that fails** (a model error, or both citation attempts empty) returns `digest: null` instead of throwing, and the judge sees that session listed as "not digested". If every digest is null, `judge` throws a `NonRetriableError` through `to-inngest-error.ts`, and `onFailure` marks the run `failed`.

## Eligibility

`resolveEvalEligibility`'s input gains `promptCount: number | null`. Rule 3 becomes:

| Condition | Result | Where |
|---|---|---|
| `ai_collaboration` and `environment = local` | `not_assessable` / `LocalEnvironment` | `create-runs` |
| `ai_collaboration`, instrumented, `promptCount === 0` | `not_assessable` / `NoCapturedPrompts` | `list-sessions`, via `settleEvalRun` |
| `promptCount === null` | no decision (undecided until the pipeline counts) | `create-runs` passes null |

- `AssessmentEvalSettleReason` gains `LocalEnvironment = "local_environment"` and `NoCapturedPrompts = "no_captured_prompts"`. Their `ASSESSMENT_EVAL_SETTLE_SUMMARIES` sentences are:
  - "AI collaboration isn't captured when candidates work locally."
  - "No prompts to an AI agent were captured for this assessment."
- Rule 1 (empty submission) still wins, because it comes first.
- The same helper decides at both call sites, so the two can never disagree.

## Inputs by environment

`local` is `not_assessable`, so own-harness is the only captured environment. Workbench-environment assessments are out of the timed MVP.

| Source | Own-harness |
|---|---|
| `assessment_agent_session` | hooks; sub-agents via `parentAgentSessionId` (V5+); Copilot rows (05a), without prompts |
| `assessment_agent_message` | hook transcript enrichment |
| `assessment_prompt` and 09b scores | `recordWorkbenchPrompts`, from hooks |
| `assessment_session_event` | `source = harness` hook events; no browser or human-terminal signals |
| `assessment_code_edit` (08c) | `agent_tool` V6+; `human` / `agent_shell` V7+ |
| `assessment_workbench_metrics` (09a) | yes (hook-derived) |
| `assessment_reasoning_snapshot` (09c) | yes |

**Per session** (`load-ai-collaboration-session-slice.ts`, called in `read-session-<id>`), the loader collects:
- the session's transcript rows;
- the events carrying its `agentSessionId`;
- the events carrying no `agentSessionId` that are in the session's worktree and fall between its first and last message. These are the saves, terminal commands and diff views around the agent's turns.

These go to `buildReasoningSlice({ events, messages, commits: [], priorLastNodeEndedAt: null })`, with the selects copied from `derive-reasoning-slice.ts` and narrowed to one session. When the slice is over budget, `fit-reasoning-chunks-to-budget.ts` keeps chunks from the head and the tail up to `ASSESSMENT_EVAL_AI_SESSION_MAX_CHARS`, and adds a line saying how many were omitted. The **shown set** is the union of the kept chunks' `refKeys`.

**Per assessment** (`load-ai-collaboration-inputs.ts`, called in `judge`), the loader reads:
- the brief;
- `environment` and `disclosureVersion`;
- the 09b means, computed with `computePromptDimensionMeans` over `assessment_prompt` rows mapped to `WorkbenchPromptView`. The rows are joined to their `prompt_submitted` event directly, not through `loadWorkbenchDisclosure`, whose gating is a viewing concern;
- the latest 09c narrative and open threads (`loadLatestReasoningSnapshot`), and whether they are final;
- the metrics row's `interruptCount`, `failedTurnCount`, `diffReviewMs`, `reviewAfterTurnRate`, `subagentCount`, `permissionPromptCount`, `compactionCount`, `planModePromptCount`, `rejectedEditCount` and `modifiedEditCount`;
- the ledger summary (own-harness V6+).

### Edit-ledger summary

`summarize-agent-edit-retention.ts` (pure) reads `assessment_code_edit` rows in time order:

| Bucket | Rule |
|---|---|
| status counts | `agent_tool` rows by status: `applied`, `modified` (changed before acceptance), `rejected`, `failed` |
| kept | agent-added lines (from `applied` / `modified` rows) that no later row on the same path removes |
| rewritten | removed by a later hunk that also adds lines |
| reverted | removed by a later hunk that adds nothing |
| unknown | lines from a `patchTruncated` row or an `isSensitiveFilePath` path |

- Matching uses a multiset of changed lines per path, as `subtract-explained-hunks.ts` does (`toChangedLines`, `isSamePath`). Hunks are parsed with the `diff` package's `parsePatch`, as `split-snapshot-patch.ts` does.
- Later rows of any origin count, so an agent rewriting its own output is still a rewrite.
- Below V7 there are no `human` rows. `humanRowsCaptured: false` tells the judge that the kept count may be overstated.
- It returns `AgentEditRetentionSummary` `{ statusCounts, keptLines, rewrittenLines, revertedLines, unknownLines, humanRowsCaptured }`. This is context only, never cited.

## Session digest

`build-session-digest-messages.ts`:
- **System turn:**
  - `AI_COLLABORATION_PROMPT_VERSION`;
  - the four dimensions, one line each;
  - the digest contract: cite only keys that appear in `<session>` or `<prompt_scores>`;
  - the untrusted-data line.
- **User turn:**
  - `<prompt_scores>`: one line per scored prompt in the session, e.g. `[E:<promptEventId>] score 3 · specificity 2 · context 4 · decomposition 3 · verification 1 · "<rationale, clipped>"`. It uses the prompt's own `E:` key, so a digest cites a prompt and its score together;
  - `<session>` holding the kept chunks.

`aiCollaborationSessionDigestSchema` lives in `src/lib/schemas.ts`. Its caps are in the schema, following R1's bounding approach:

```ts
{
  goal: string (≤ 200),
  asks:           digestItem[] (≤ ASSESSMENT_EVAL_AI_DIGEST_MAX_ITEMS),   // what they asked for, the context given
  checks:         digestItem[] (≤ …),                                     // diffs read, tests or commands run, questions
  overrides:      digestItem[] (≤ …),                                     // interrupts, rejections, corrections
  failures:       digestItem[] (≤ …),                                     // agent failures and what they did next
  injectionNotes: digestItem[] (≤ …),                                     // embedded instructions noticed
}
digestItem = { text: string (≤ ASSESSMENT_EVAL_AI_DIGEST_ITEM_MAX_CHARS), citations: evidenceKeyCitation[1..ASSESSMENT_EVAL_MAX_CITATIONS_PER_ITEM] }
```

- `digest-ai-collaboration-session.ts` calls `createStructuredCompletion` with:
  - `MODEL_ASSESSMENT_EVAL`;
  - `schemaName: "ai_collaboration_session_digest"`;
  - `LlmCallStage.AssessmentEval`;
  - `ASSESSMENT_EVAL_REASONING_EFFORT` and `ASSESSMENT_EVAL_TIMEOUT_MS`.
- It checks the result with `verifyEvidenceKeyCitations` against the session's shown set. Unshown keys are dropped, and so are items left with no citation.
- If every item is dropped, it retries once (`ASSESSMENT_EVAL_CITATION_ATTEMPTS`), naming the unresolved keys.

## Judge

`build-ai-collaboration-messages.ts`:
- **System turn:** `buildEvalSystemTurn` with:
  - the instructions, which carry the capture note: "no diff-panel or terminal signals; edit retention from the ledger";
  - `AI_COLLABORATION_PROMPT_VERSION`;
  - `AI_COLLABORATION_DIMENSIONS`;
  - the brief;
  - the citation contract: cite evidence keys exactly as written in `<digests>`; nothing else is citable;
  - `untrustedDataLine: ASSESSMENT_EVAL_UNTRUSTED_MESSAGE_LINE`.
- **User turn,** in tags:
  - `<digests>`: one `<session id=… prompts=N>` per digest, which is the only citable block;
  - `<prompt_score_means>`;
  - `<metrics>`;
  - `<edit_retention>`, V6+ only;
  - `<reasoning_narrative final=…>`, clipped to `ASSESSMENT_EVAL_AI_NARRATIVE_MAX_CHARS`;
  - `<coverage>`: omitted sessions, undigested sessions, missing 09b scores;
  - on a retry, the rejected keys and the uncited items, as R1's retry lines do.

`aiCollaborationJudgeOutputSchema = buildEvalJudgeOutputSchema({ dimensionKey: z.enum(AiCollaborationDimension), citation: evidenceKeyCitationSchema })`, name `"ai_collaboration_eval"`.

**Verification** happens inside `judge`, because R1 folds 06's separate `verify` step into `judge`. The retry needs both the model and the loaded context in hand.
1. **Shown set:** the union of the verified digest citations. `verifyEvidenceKeyCitations` drops every other key. The narrative, metrics, means and retention can't be cited by design. The narrative is another model's summary, so a claim must rest on candidate activity instead.
2. **DB:** `resolveEvalEvidenceKeys({ assessmentId, keys })` resolves each surviving key, scoped to this assessment:
   - `E:<id>` is an `assessment_session_event` row with this `assessmentId`;
   - `M:<sid>#<ord>` is an `assessment_agent_message` row whose session has this `assessmentId`;
   - `C:<sha>` is an `assessment_commit` in this assessment's repository (from R3).

   An unresolved key is treated like an unshown one. This check doesn't trust the in-memory shown set.
3. **Outcome:**
   - a dimension left uncited → one retry naming the bad keys and the uncited dimensions;
   - after `ASSESSMENT_EVAL_CITATION_ATTEMPTS`, the `EvalJudgement` is `CitationFailed` with the uncited dimensions in `error`;
   - otherwise it is `Completed`, with `promptVersion` and the serving `modelId` / `providerSlug`.

### Dimension descriptors

`AI_COLLABORATION_DIMENSIONS: readonly EvalDimensionDefinition<AiCollaborationDimension>[]`, with five descriptors each.

**Prompt clarity and context** (`prompt_clarity_and_context`), informed by 09b `specificity` and `context`:
1. Vague one-liners ("fix it", "make it work"). No files, errors or constraints are given, and the agent has to guess.
2. The goal is usually stated, but the needed context (failing output, file, acceptance criterion) is often missing, so turns are spent rediscovering it.
3. Most prompts state the goal and point at the right area. Constraints and "done" are implicit, and gaps are filled after the agent asks.
4. Prompts name the goal, the relevant files or errors, and the constraints. Missing context is supplied as soon as the agent shows it needs it.
5. Prompts consistently carry the goal, the constraints, pasted evidence and what "done" means. They read as a brief a colleague could act on without questions.

**Task decomposition** (`task_decomposition`), informed by 09b `decomposition` and plan-mode use:
1. The whole brief is handed over in one prompt, or asks jump between unrelated pieces with no sequence.
2. Some splitting, but the steps are too big to check, or out of order (building on work that doesn't exist yet).
3. The work is split into reasonable steps for the main path. Large changes sometimes go out in a single ask.
4. The steps are checkable and sensibly ordered. A plan is asked for or written before large changes.
5. Decomposition follows risk: the uncertain part first, each step ending at something verifiable, and sub-agents or parallel sessions for genuinely separable work.

**Verification of AI output** (`verification_of_ai_output`), informed by 09b `verification`, diff views, tests and commands run, and edit retention:
1. Output is accepted with no visible check: no diff read, nothing run, no follow-up question.
2. Checks happen occasionally, or only after something visibly breaks.
3. The main changes are checked, usually by running something. Smaller changes pass unread.
4. Changes are usually checked before moving on. Diffs are read, tests or the app are run, and surprising claims are questioned.
5. Checking is routine and proportionate to the risk. Wrong output is caught and rejected or corrected, and the agent is asked to prove a claim rather than assert it.

**Steering and recovery** (`steering_and_recovery`), informed by interrupts, failed turns, rejected and modified edits, and permission decisions:
1. When the agent goes wrong, the candidate repeats the prompt, abandons the session, or lets it loop.
2. Problems are noticed late. Corrections are vague ("no, try again"), and the agent doesn't converge.
3. Wrong directions are corrected, but after some wasted turns. Corrections name the problem more often than the fix.
4. Wrong directions are interrupted early with a specific correction, and a failed turn is followed by a changed approach.
5. Steering is precise and recovery quick. The candidate interrupts before waste, rejects or edits bad changes, redirects with the missing fact, and knows when to take over by hand.

A dimension with thin evidence is rated on what exists, and its rationale says so. `not_assessable` is only for "no prompts at all".

## Reuse, not recompute

| Output | Reused as | Not done |
|---|---|---|
| 09b per-prompt score, dimensions, rationale | `<prompt_scores>` in each digest call | no re-scoring; prompts still pending after the poll are reported as missing |
| 09b means | `computePromptDimensionMeans` over fresh rows | the metrics row's `promptQualityMean` isn't read |
| 09c narrative and open threads | uncitable judge context, tagged as untrusted, model-written text | no graph rebuild and no node re-verification |
| 09a metrics | uncitable counts | no recomputation from events |
| 08c ledger | `summarizeAgentEditRetention` | no re-derivation from snapshots |

## Untrusted data

A transcript holds text the candidate wrote. It also holds text the agent produced after reading a repository the candidate controls.
- **No forged lines.** `buildReasoningSlice` flattens whitespace and clips each item, so no text can start a new keyed line.
- **No escaped tags.** Every tag name the builders use (`</session`, `</digests`, `</prompt_scores>`, …) is escaped to `<\/` in candidate-derived text. One helper applies this in both builders.
- **No live keys in text.** A key written inside text (`… [E:abc] …`) is inert. Shown sets are built from rows, never parsed from text, and keys are resolved against the DB.
- **Digests are data too.** They are model output derived from untrusted text. R1's untrusted-data line covers them, and each digest's `injectionNotes` reach the judge, which reports them as concerns under R1's rule.

## Budgets

These constants live in `src/lib/constants/assessment-evals.ts`. Timeouts, citation attempts, findings and citations per item use R1's shared constants.

| Constant | Value | Purpose |
|---|---|---|
| `AI_COLLABORATION_PROMPT_VERSION` | `1` | embedded in both prompts and stored as `promptVersion` |
| `ASSESSMENT_EVAL_AI_SETTLE_POLL_MS` | `60_000` | the sleep between settle polls |
| `ASSESSMENT_EVAL_AI_SETTLE_POLL_ROUNDS` | `10` | at most ten minutes past the grace |
| `ASSESSMENT_EVAL_AI_MAX_SESSIONS` | `12` | the digest fan-out cap |
| `ASSESSMENT_EVAL_AI_WINDOW_MAX_CHARS` | `60_000` | one window of a session, digested in one call |
| `ASSESSMENT_EVAL_AI_MAX_WINDOWS_PER_SESSION` | `40` | windows digested per session; the middle past it is counted |
| `ASSESSMENT_EVAL_AI_PROMPT_SCORES_MAX` | `40` | `<prompt_scores>` lines per session (most recent kept) |
| `ASSESSMENT_EVAL_AI_DIGEST_MAX_ITEMS` | `6` | per digest list |
| `ASSESSMENT_EVAL_AI_DIGEST_ITEM_MAX_CHARS` | `300` | per digest `text` |
| `ASSESSMENT_EVAL_AI_NARRATIVE_MAX_CHARS` | `4_000` | the 09c narrative in the judge turn |

## Schema changes

None, confirmed. R2 writes only through R1's run services and reads the capture, 09a, 09b and 09c tables. The new `AssessmentEvalSettleReason` members are TS-only (R1 stores the settle sentence in `summary`).

New non-DB names:
- **Enums:** `AiCollaborationDimension` (`prompt_clarity_and_context`, `task_decomposition`, `verification_of_ai_output`, `steering_and_recovery`), TS-only because it is stored in jsonb as `CodeQualityDimension` is. `AssessmentEvalSettleReason.LocalEnvironment` / `.NoCapturedPrompts`.
- **Schemas:** `aiCollaborationSessionDigestSchema` and `aiCollaborationJudgeOutputSchema`.
- **Types:** `AiCollaborationSessionDigest`, from `z.infer`. `AiCollaborationInputs`, `AiCollaborationSessionSlice`, `AiCollaborationSettleState` and `AgentEditRetentionSummary` in `src/lib/types/assessment-evals.ts`.

## Files added / changed

| File | Change |
|---|---|
| `workers/workflows/assessment-evals/evaluate-ai-collaboration.ts` | **new** |
| `workers/workflows/functions.ts` | register it |
| `workers/activities/assessment-evals/read-ai-collaboration-settle-state.ts` | **new** |
| `workers/activities/assessment-evals/list-ai-collaboration-sessions.ts` | **new** |
| `workers/activities/assessment-evals/digest-ai-collaboration-session.ts` | **new** |
| `workers/activities/assessment-evals/judge-ai-collaboration.ts` | **new** |
| `src/server/services/assessment-evals/read-ai-collaboration-settle-state.ts` | **new**: `settleAt`, pending count, final-snapshot state |
| `src/server/services/assessment-evals/list-ai-collaboration-sessions.ts` | **new**: selection and `promptCount` |
| `src/server/services/assessment-evals/load-ai-collaboration-session-slice.ts` | **new** |
| `src/server/services/assessment-evals/load-ai-collaboration-inputs.ts` | **new** |
| `src/server/services/assessment-evals/digest-ai-collaboration-session.ts` | **new**: call, check, retry |
| `src/server/services/assessment-evals/judge-ai-collaboration.ts` | **new**: call, shown-set and DB checks, retry → `EvalJudgement` |
| `src/server/services/assessment-evals/resolve-eval-evidence-keys.ts` | `E:` and `M:` (from R3) |
| `src/server/services/assessment-evals/create-eval-runs.ts` | pass `promptCount: null` |
| `src/lib/helpers/assessment-evals/resolve-eval-eligibility.ts` | rule 3 |
| `src/lib/helpers/assessment-evals/select-ai-collaboration-sessions.ts` | **new**, pure |
| `src/lib/helpers/assessment-evals/fit-reasoning-chunks-to-budget.ts` | **new**, pure |
| `src/lib/helpers/assessment-evals/summarize-agent-edit-retention.ts` | **new**, pure |
| `src/lib/helpers/assessment-evals/build-session-digest-messages.ts` | **new**, pure |
| `src/lib/helpers/assessment-evals/build-ai-collaboration-messages.ts` | **new**, pure |
| `src/lib/constants/assessment-evals.ts` | `AI_COLLABORATION_DIMENSIONS`, the budgets above, `ASSESSMENT_EVALS_AVAILABLE`, two settle summaries |
| `src/lib/enums/assessment-evals.ts`, `src/lib/types/assessment-evals.ts`, `src/lib/schemas.ts` | the names above |
| `tests/unit/assessment-evals/*` | see Verification |

## Verification

1. **`bun run check`** passes.
2. **Vitest** (`tests/unit/assessment-evals/`):
   - `resolve-eval-eligibility.test.ts`:
     - local → `LocalEnvironment` with `promptCount: null`;
     - instrumented with null → `pending`;
     - `0` → `NoCapturedPrompts`;
     - an empty submission still wins.
   - `select-ai-collaboration-sessions.test.ts`: ranking by prompt count; ties to the earliest; prompt-less sessions excluded; the cap fills `omittedCount`.
   - `fit-reasoning-chunks-to-budget.test.ts`: unchanged under budget; head and tail kept with an omission line when over; the shown set excludes the dropped chunks' keys.
   - `summarize-agent-edit-retention.test.ts`:
     - kept;
     - rewritten (a removal in a hunk that adds);
     - reverted (a pure removal);
     - the agent rewriting itself;
     - truncated or sensitive → unknown;
     - `humanRowsCaptured` false below V7.
   - `build-session-digest-messages.test.ts`: `<prompt_scores>` keyed by the prompt's `E:` key; the version string present; `</session` in candidate text escaped; nothing from other sessions.
   - `build-ai-collaboration-messages.test.ts`:
     - only digest citations sit in the citable block;
     - the narrative is tagged untrusted and clipped;
     - no `<edit_retention>` below V6;
     - retry lines only on a retry.
   - `judge-ai-collaboration.test.ts` and `digest-ai-collaboration-session.test.ts` (model and DB mocked):
     - an invented key is dropped;
     - a key shown in another session's digest but not this one is dropped;
     - one retry names the bad keys;
     - a dimension still uncited after the retry → `CitationFailed`;
     - `modelId` comes from `servingModel`.
   - `resolve-eval-evidence-keys.test.ts`: an `E:` from another assessment, an `M:` with a missing ordinal, and an `M:` from another assessment's session are all unresolved.
3. **Manual, with the user's running stack** (agents don't start servers):
   - **Own-harness.** Submit an own-harness V7 assessment with at least two agent sessions, then run `bun run ops:run-evals --assessment <id> --eval ai_collaboration`. Check that:
     - the row is `running` until `submittedAt + 15 min` (plus any poll rounds);
     - there is one `read-session-<id>` step per prompted session;
     - the row ends `completed`, and every citation opens to a real event or message;
     - `llm_usage` rows are at `assessment_eval`;
     - `<edit_retention>` is in the judge request (via `llm_usage`, or a local log that isn't committed).
   - **Re-run.** Run the command again. The settle resumes at once, and `attempt` is 2.
   - **Local.** On a local assessment there is no model call, and the row is `not_assessable`, carrying the local sentence in `summary`.

## Open questions

- **A code-edit evidence key.** The ledger summary can't be cited, so "rejected three agent edits" has to cite the matching tool and permission events instead. An `X:<codeEditId>` key would go through R3's eval-scoped key helper, not `ReasoningEvidenceKind`. It is deferred until a real output shows the gap.
- **Disclosure.** No disclosure version says captured activity is evaluated by a model, though 09b already does this under the same copy. Should V8 say so?
- **Sub-agents** are counted, not digested. Heavy delegation may need each sub-agent's first prompt folded into its parent's digest.
- **The session cap** of twelve is a guess. R1's run table has no truncation flag this eval can set honestly (`wasTruncated` is diff-scoped), so omission lives only in the summary. Is a separate column wanted?
