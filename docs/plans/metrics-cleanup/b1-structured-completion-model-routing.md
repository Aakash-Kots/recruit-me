# B1 — Structured-completion model routing

**PR title:** `fix(ai): let structured-completion callers choose model routing`

Part of [README](README.md) · Track: Bugs · Parallel-safe with: P1, P2, P3, P4, B2, B3, B4, B5. P2 deletes the 09c reasoning graph, including `judge-reasoning-chunk.ts`. If P2 lands first, drop that call site from every table below (14 call sites become 13). B1 also adds one `routing:` line to the R2 digest and rollup, which P1 edits, so whichever lands second resolves a one-line conflict.

## Context

> Since the [agentic-code-review](../agentic-code-review/README.md) cutover (C5), code quality no longer goes through `createStructuredCompletion`: `judge-code-quality.ts` is deleted, and the agent reviewer calls the model through the eval model proxy, which forces the model and ZDR. Drop that call site from the tables below. B1 still applies to the other evals.

`createStructuredCompletion` always tries `stealth/union-alpha` first. It uses the caller's `model` only if union-alpha throws. No caller can opt out. That has five consequences:

- **The model bakeoff is invalid.** `scripts/eval/run-model-bakeoff.ts` passes each arm as `model`. Every fixture therefore goes to union-alpha first. An arm's numbers describe union-alpha, plus whichever fixtures fell back.
- **Claim-adjudication escalation does nothing.** A `contradicted` verdict is re-judged with `MODEL_CLAIM_ADJUDICATION_ESCALATION` (kimi-k3), but that call also goes to union-alpha first. So the model that just said `contradicted` is asked again.
- **The configured model, reasoning effort and provider block apply only on fallback.** The union-alpha request:
  - sends no `reasoning`, so `ReasoningEffort.High` on adjudication and `ASSESSMENT_EVAL_REASONING_EFFORT` on every eval judge are ignored;
  - asks for `json_object` with the schema pasted into the prompt, not strict `json_schema`;
  - sends no `provider` block.
- **Candidate data leaves without the privacy guarantees.** `OPENROUTER_PROVIDER_PREFERENCES` (`src/lib/constants/openrouter.ts:9–20`) sets `data_collection: "deny"` and `zdr: true`. Its own comment says "This pipeline transmits resumes … Neither of these is optional hygiene." The union-alpha path sends neither. That path carries:
  - resumes, including PDFs through `plugins`;
  - candidate diffs and agent transcripts;
  - claim evidence.
- **Worst-case latency doubles.** Each model gets `STRUCTURED_COMPLETION_MAX_ATTEMPTS = 3` attempts, and `timeoutMs` applies per attempt. A union-alpha timeout is caught and the fallback starts from scratch. So `understandQuery`, which a recruiter waits on, can take two full timeouts before it fails.

**Why union-alpha was added.** Commit `568d53e`, "feat(ai): route primary LLM calls to union-alpha (#80)", 2026-09-16 16:41 -0700:
- It trialled the stealth model "as the primary for every production structured LLM stage, keeping each stage's current model as its fallback so behaviour never degrades".
- It knowingly accepted that union-alpha "offers no json_schema, no reasoning, and no ZDR/quantization guarantees". Live probing had shown strict `json_schema` returns a 400.
- It rerouted the prompt-score judge and changed the search-intent cache key to name union-alpha.
- It was framed as an evaluation, not a cost change.

Nobody switched the bakeoff or the escalation tier off when the trial started.

This PR adds a routing choice to the input. The bakeoff and the escalation tier opt out. Every product caller states its routing explicitly.

What it does **not** ship:
- **Routing for the product callers.** They keep today's behaviour unless the user approves the recommendations in [Decisions](#decisions).
- **A new bakeoff run.** The harness is fixed here; the user re-runs it.
- **Ending the union-alpha trial** (Decision 6).
- **Scripts that call OpenRouter directly** (see [Current code](#scripts-that-call-openrouter-directly)).
- **The copilot.** `src/server/services/copilot/run-copilot-turn.ts` runs its own chain through `runToolCompletion` (`MODEL_COPILOT` plus `MODEL_COPILOT_FALLBACKS`, 300) and never calls `createStructuredCompletion`.

## Depends on

Nothing new. Existing code:
- `src/server/ai/structured-completion.ts`;
- `src/lib/types/ai.ts` (`StructuredCompletionInput`, `StructuredCompletionResult`);
- `src/lib/enums/ai.ts`;
- `src/lib/constants/models.ts`, `openrouter.ts`, `bakeoff.ts` and `search.ts`;
- the 14 call sites in the caller table below;
- `scripts/eval/run-model-bakeoff.ts` and `write-bakeoff-run.ts`;
- `src/server/cache/search-intent-cache.ts`.

## Current code (read before coding)

### The router

- **`src/server/ai/structured-completion.ts`:**
  - **203–206:** the JSDoc says "on union-alpha, falling back to the stage's own model".
  - **215–240:** the primary attempt. The model is `MODEL_UNION_ALPHA`, with `response_format: { type: "json_object" }`, `buildSchemaDirective(...)` prepended, `plugins` and `usage`. There is no `reasoning` and no `provider`. The catch rethrows `APIUserAbortError`; anything else, including `StructuredCompletionTimeoutError`, only logs and falls through.
  - **242–265:** the fallback. The model is `input.model`, with strict `json_schema`, `reasoning: { effort }`, `provider: OPENROUTER_PROVIDER_PREFERENCES` and `usage`.
  - **113–197:** `runCompletionAttempt`. It records one `llm_usage` row per attempt with `modelId: completion.model` (153–158). It returns `servingModel: completion.model` (171–178). `attemptCount` counts only the attempts of the model that won.
- **`src/lib/constants/models.ts`:**
  - **4–10:** the header says every production stage routes to union-alpha first.
  - **12–15:** `MODEL_UNION_ALPHA = "stealth/union-alpha"`, "under evaluation as the single primary across every stage".
  - **53–56:** `MODEL_ASSESSMENT_EVAL` stays on deepseek "until the eval bake-off says otherwise". That bake-off can't answer while it's routed through union-alpha.
- **`src/lib/types/ai.ts:40–56`:** `StructuredCompletionInput` has no routing field.
- **`.env.example:93–95`:** documents union-alpha-first for every stage.
- **No unit test** covers `structured-completion.ts`.

### Callers

Every call on HEAD. Line numbers are the `createStructuredCompletion({` line.

| Call site | Stage | Configured model | Effort | What it sends | Union-alpha first desirable? |
|---|---|---|---|---|---|
| `src/server/services/resume/parse-resume-content.ts:68` | `ResumeParse` | `MODEL_RESUME_PARSE` (glm-5.3-flash) | Medium | the whole resume, as a PDF plugin when multimodal | No. It is PII without ZDR. |
| `src/server/services/claims/extract-claims.ts:75` | `ClaimExtraction` | `MODEL_CLAIM_EXTRACTION` (kimi-k3) | High | resume text | No. PII, and High effort is dropped. |
| `src/server/services/claims/classify-resume-skills.ts:39` | `ResumeSkillClassification` | `MODEL_CLAIM_EXTRACTION` | Low | resume skills | Weakly no (PII). |
| `src/server/services/resume-revision/analyse-resume-content.ts:63` | `ResumeAnalysis` | `MODEL_RESUME_ANALYSIS` (kimi-k3) | Medium | the whole resume | No (PII). |
| `src/server/services/verification/adjudicate-claim.ts:81`, tier 1 (`adjudicateClaim`, 159–163) | `ClaimAdjudication` | `MODEL_CLAIM_ADJUDICATION` (deepseek) | High | claims plus GitHub evidence | Contested. The verdict is the product, and 75–76 says High effort on both tiers is deliberate. |
| same call, escalation (166–172) | `ClaimAdjudication` | `MODEL_CLAIM_ADJUDICATION_ESCALATION` (kimi-k3) | High | same | **Never.** It re-buys union-alpha. |
| `src/server/services/chunks/summarize-commit-cluster-chunk.ts:109` | `CommitSummary` | `MODEL_COMMIT_SUMMARY` (glm-5.3-flash) | Medium | candidate commit diffs, which may be private | User's call |
| `src/server/services/search/understand-query.ts:70` | `QueryUnderstanding` | `MODEL_QUERY_UNDERSTANDING` (glm-5.3-flash) | Low | the recruiter's query | User's call. It is latency-sensitive (see Context). |
| `src/server/services/workbench/score-workbench-session-prompts.ts:102` | `WorkbenchPromptScore` | `MODEL_WORKBENCH_PROMPT_SCORE` | Low | candidate prompts | Moot: 09b is being removed. |
| `src/server/services/workbench/judge-reasoning-chunk.ts:175` | `WorkbenchReasoningGraph` | `MODEL_WORKBENCH_REASONING_GRAPH` (deepseek) | Medium | agent transcripts and session events | No. Citation fidelity, effort, candidate data. |
| `src/server/services/assessment-evals/judge-code-quality.ts:63` (R1) | `AssessmentEval` | `MODEL_ASSESSMENT_EVAL` (deepseek) | `ASSESSMENT_EVAL_REASONING_EFFORT` | candidate diff | No |
| `src/server/services/assessment-evals/digest-ai-collaboration-window.ts:64` (R2) | `AssessmentEval` | `MODEL_ASSESSMENT_EVAL` | same | transcript window | No |
| `src/server/services/assessment-evals/roll-up-ai-collaboration-session.ts:96` (R2) | `AssessmentEval` | `MODEL_ASSESSMENT_EVAL` | same | window digests | No |
| `src/server/services/assessment-evals/run-evidence-key-judge.ts:58` (R2 via `judge-ai-collaboration.ts:54`, R3 via `judge-engineering-process.ts:40`) | `AssessmentEval` | `MODEL_ASSESSMENT_EVAL` | same | commits, PRs, digests, metrics | No |
| `scripts/eval/run-model-bakeoff.ts:479` | `ModelBakeoff` | the arm | High | adjudication fixtures | **Never.** It is the measurement. |

`createChoiceDecision` (`src/server/ai/decision-completion.ts`) isn't routed through union-alpha, so these are unaffected:
- claim triage (`adjudicate-claim.ts:52`);
- `scripts/eval/run-triage-bakeoff.ts:94`.

### Provenance

Every persisted model id already comes from the serving model, never the requested constant. When union-alpha serves a call, the stored id says so.

- **`llm_usage`** (`src/server/db/schema.ts`, table at 2706): one row per attempt, with `stage`, `model_id` and `provider_slug`. It includes union-alpha attempts that failed validation before a fallback.
- **Adjudication:** `adjudicate-claim.ts:130–131` stores `modelId: completion.servingModel` and `providerSlug`.
- **Assessment evals:**
  - `judge-code-quality.ts:80–81`;
  - `run-evidence-key-judge.ts:85–86`;
  - the R2 digest rows at `digest-ai-collaboration-window.ts:88–89` and `roll-up-ai-collaboration-session.ts:116–117`.
- **Reasoning graph:** `judge-reasoning-chunk.ts:192` keeps the last chunk's `servingModel`, and 238 writes it as the snapshot `modelId`.
- **Bakeoff:** `run-model-bakeoff.ts:550–551` records `servingModel` and `servingProvider` per fixture.

Gaps, none of which this PR has to close:
- **The escalation tier is indistinguishable** while both tiers are served by union-alpha. `docs/plans/search-pipeline/10c-model-bakeoff.md:281` says "a stored verdict naming `kimi-k3` means exactly that it was escalated". That is false today. Change §4 makes it true again.
- **A reasoning snapshot records one chunk's model,** the last one's, even when chunks were served by different models.
- **`attemptCount` hides a failed union-alpha try.** Only `llm_usage` shows it.

The plan docs already know that the judge model is only a fallback: `docs/plans/timed-assessments/mvp/r1-eval-pipeline-code-quality.md:39`.

### The bakeoff, and which results are suspect

- **`run-model-bakeoff.ts`:**
  - **1–3:** "Every part it does call is production's". That includes the union-alpha router.
  - **479–494:** one call per fixture with `model: arm`. A `.catch` turns a throw into a failed fixture.
  - **568–578:** the cost abort compares actual spend with the arm's list-price estimate. Union-alpha's reported cost is what gets summed, so the abort measures the wrong model.
  - **582–606:** provider homogeneity. An arm served entirely by union-alpha has one provider, so it reads as **homogeneous** and its gates are reported as measured. An arm that half fell back reads as `Degraded`.
- **`BAKEOFF_ARMS`** (`src/lib/constants/bakeoff.ts:11–16`): kimi-k3, deepseek-v4-pro-0813, glm-5.3, glm-5.3-flash.
- **`BAKEOFF_RUN_CAVEATS`** (100–105) states the quantization constraint as if every call carried it. The union-alpha requests carried none, so the run file's `quantizationConstraint` is also wrong for those calls.
- **`write-bakeoff-run.ts:36–55`:** `buildBakeoffConstantsSnapshot` pins `MODEL_CLAIM_ADJUDICATION` and `STRUCTURED_COMPLETION_MAX_ATTEMPTS`, but nothing about routing.

**Suspect results.** Any bakeoff run after 2026-09-16 16:41 -0700 (`568d53e`) measured union-alpha, not the arm. That covers every `eval-runs/bakeoff-*.json` file and every `llm_usage` row with `stage = 'model_bakeoff'` after that time.
- `eval-runs/` is gitignored (`.gitignore:51`).
- No run file exists in any worktree under `/Users/aakashkothari/conductor`.
- `10c-model-bakeoff.md` records no results. Its line 7 says the deepseek swap for adjudication "was made on the argument rather than on this measurement".

So nothing committed rests on a suspect run. Local results the user may hold can be checked (Change §8).

### Scripts that call OpenRouter directly

These are related but out of scope. None goes through `createStructuredCompletion`, and none sends candidate data except where noted.

| Script | Call | Notes |
|---|---|---|
| `scripts/eval/probe-prompt-cache.ts:145` | `openrouter.chat.completions.create` | Deliberately probes named models. It skips `recordLlmUsage`, so its spend is invisible. README D8 already proposes deleting it. |
| `scripts/ops/backfill-role-categories.ts:78` | chat completion on `MODEL_ROLE_CATEGORY_BACKFILL` | Role names only. |
| `scripts/ops/generate-role-avatars.ts:115` | `openrouter.post("/images")` on `MODEL_ROLE_AVATAR` | Role names only. |

## Change

### 1. `StructuredCompletionRouting`

`src/lib/enums/ai.ts`, a TS-only enum. It is never stored, so it has no pgEnum.

```ts
/** Whether a structured completion tries the union-alpha trial model before the caller's own. */
export enum StructuredCompletionRouting {
  UnionAlphaFirst = "union_alpha_first",
  ModelOnly = "model_only",
}
```

- **Why the member names union-alpha.** It says what happens. When the trial ends, the member and `MODEL_UNION_ALPHA` are deleted together. A neutral name like `PrimaryWithFallback` would hide which primary.

### 2. `createStructuredCompletion`

- **`src/lib/types/ai.ts`:** add a **required** field to `StructuredCompletionInput`:

  ```ts
  /** Whether union-alpha is tried before `model`; `ModelOnly` sends only `model`, with its provider block. */
  routing: StructuredCompletionRouting;
  ```

  It is required, not optional with a default. A silent default is how the bakeoff went wrong. A required field makes every call site state its routing and makes the compiler find them all.
- **`structured-completion.ts`:** wrap the try/catch at 218–240 in `if (input.routing === StructuredCompletionRouting.UnionAlphaFirst)`. The fallback at 244–265 becomes the only path for `ModelOnly`, unchanged.
- **Rewrite the JSDoc (203–206):** "Run a schema-validated chat completion on the caller's model, trying union-alpha first when the caller routes through it."
- **Result shape:** unchanged. `servingModel` already records who served.

### 3. Bakeoff

- **`src/lib/constants/bakeoff.ts`:**

  ```ts
  /** The bake-off measures the arm itself, so union-alpha must never serve a fixture. */
  export const BAKEOFF_STRUCTURED_COMPLETION_ROUTING = StructuredCompletionRouting.ModelOnly;
  ```

- **`run-model-bakeoff.ts:479`:** pass `routing: BAKEOFF_STRUCTURED_COMPLETION_ROUTING`.
- **`write-bakeoff-run.ts`, `buildBakeoffConstantsSnapshot`:** add `BAKEOFF_STRUCTURED_COMPLETION_ROUTING`. Each run file then says how it was routed.
- **Serving-model guard,** in the arm rollup at 582–606:
  - collect `servingModels` the way `servingProviders` is collected;
  - if any served model doesn't start with the arm slug, replace the arm's gates with `EvalMetricStatus.Degraded`, reason `served by <model>`;
  - use the same wholesale replacement the provider check uses.

  `startsWith` tolerates OpenRouter's dated suffixes (`…-0813`). The guard is belt and braces: §2 already makes a mismatch impossible. It is inline, because it is one condition next to its twin.
- **`BAKEOFF_RUN_CAVEATS`:** unchanged. The quantization caveat is true again once every call carries the provider block.

### 4. Adjudication escalation

- **`adjudicate-claim.ts`:** add `routing: StructuredCompletionRouting` to `AdjudicateWithModelInput` (34–38) and pass it through at 81.
  - The escalation call (168–172) passes `ModelOnly`.
  - Tier 1 (159–163) passes whatever Decision 2 decides. Until then it passes `UnionAlphaFirst`.
- **Replace the comment at 166–167** so it says the escalation always reaches `MODEL_CLAIM_ADJUDICATION_ESCALATION`. A second opinion from the same model is not a second opinion.
- **Why not share one field with tier 1:** they need different routing even if tier 1 stays on union-alpha. See Decision 1 for why a per-stage policy can't express this.

### 5. Product callers

Every other call in the caller table gets an explicit `routing:` line.
- **This PR ships `UnionAlphaFirst` on all of them.** That is today's behaviour. The PR is a no-op for product traffic apart from §4.
- **When the user approves Decision 2,** each approved row flips to `ModelOnly` in the same PR. That is a one-word change per call site.
- **`run-evidence-key-judge.ts`** is one call for R2 and R3. It takes a literal, not a parameter, unless Decision 2 splits them.

### 6. Search-intent cache key

`toIntentKey` (`src/server/cache/search-intent-cache.ts:25–31`) keys on `MODEL_UNION_ALPHA` because union-alpha answers today. The key must change whenever routing does, or cached intents from one model are served as another's.

- **`src/lib/constants/search.ts`:**

  ```ts
  /** How query understanding is routed; part of the intent cache key. */
  export const SEARCH_QUERY_UNDERSTANDING_ROUTING = StructuredCompletionRouting.UnionAlphaFirst;
  ```

- **`understand-query.ts:70`:** pass `routing: SEARCH_QUERY_UNDERSTANDING_ROUTING`.
- **`toIntentKey`:** parts become `[SEARCH_QUERY_UNDERSTANDING_PROMPT_VERSION, SEARCH_QUERY_UNDERSTANDING_ROUTING, MODEL_QUERY_UNDERSTANDING]`. Every input that can change the answer is named.
  - Drop the `MODEL_UNION_ALPHA` import.
  - This busts the cache once on deploy. A key lives a day (`SEARCH_INTENT_CACHE_TTL_SECONDS`), and a miss costs one call.

### 7. Comments and docs

- **`models.ts:4–15`:** routing is now each caller's choice. `MODEL_UNION_ALPHA` is tried only for `UnionAlphaFirst` callers, and `MODEL_*` constants are the models those callers ask for.
- **`.env.example:93–95`:** say the same in one line.
- **`10c-model-bakeoff.md`:** add one line under "Partly superseded". Runs between `568d53e` and this PR measured union-alpha, not the arms. After this PR, the 281 claim about `kimi-k3` verdicts holds.
- **`r1-eval-pipeline-code-quality.md:39`:** say the eval judges' routing is set per call (see B1). Leave the rest.

### 8. Auditing earlier results (manual, for the user)

Only the user's machines and database can hold these. Give them the checks; the agent does not run them.

- **Run files:**

  ```bash
  jq '.arms[] | {arm: .modelSlug, served: ([.fixtures[].call | select(. != null) | .servingModel] | unique)}' eval-runs/bakeoff-*.json
  ```

  Any arm whose `served` list includes `stealth/union-alpha` is invalid.
- **Ledger:**

  ```sql
  select model_id, count(*), min(created_at), max(created_at)
  from llm_usage
  where stage = 'model_bakeoff' and created_at >= '2026-09-16 23:41:14+00'
  group by model_id;
  ```

  `typesafe/jev-*` rows are the triage bakeoff and are fine. `stealth/union-alpha` rows are suspect.

## Schema changes

None. `StructuredCompletionRouting` is TS-only. No `LlmCallStage` is added, so `llm_call_stage` needs no migration.

## Files added / changed

| File | Change |
|---|---|
| `src/lib/enums/ai.ts` | `StructuredCompletionRouting` |
| `src/lib/types/ai.ts` | required `routing` on `StructuredCompletionInput` |
| `src/server/ai/structured-completion.ts` | union-alpha attempt only for `UnionAlphaFirst`; JSDoc |
| `src/lib/constants/bakeoff.ts` | `BAKEOFF_STRUCTURED_COMPLETION_ROUTING` |
| `scripts/eval/run-model-bakeoff.ts` | `routing`; serving-model guard in the arm rollup |
| `scripts/eval/write-bakeoff-run.ts` | routing in the constants snapshot |
| `src/server/services/verification/adjudicate-claim.ts` | `routing` on `AdjudicateWithModelInput`; escalation `ModelOnly`; comment |
| `src/lib/constants/search.ts` | `SEARCH_QUERY_UNDERSTANDING_ROUTING` |
| `src/server/services/search/understand-query.ts` | `routing` |
| `src/server/cache/search-intent-cache.ts` | key on routing and `MODEL_QUERY_UNDERSTANDING` |
| `parse-resume-content.ts`, `extract-claims.ts`, `classify-resume-skills.ts`, `analyse-resume-content.ts`, `summarize-commit-cluster-chunk.ts`, `score-workbench-session-prompts.ts`, `judge-reasoning-chunk.ts`, `judge-code-quality.ts`, `digest-ai-collaboration-window.ts`, `roll-up-ai-collaboration-session.ts`, `run-evidence-key-judge.ts` | one `routing:` line each (value per Decision 2) |
| `src/lib/constants/models.ts`, `.env.example` | comments |
| `docs/plans/search-pipeline/10c-model-bakeoff.md`, `docs/plans/timed-assessments/mvp/r1-eval-pipeline-code-quality.md` | one line each |
| `tests/unit/ai/structured-completion.test.ts` | **new** |
| `tests/unit/verification/adjudicate-claim.test.ts` | routing assertions |

## Verification

1. **`bun run check`** passes. The typecheck is the completeness proof: a call site without `routing` doesn't compile.
2. **Vitest:**
   - **`tests/unit/ai/structured-completion.test.ts`** (new). Mock `@/server/ai/openrouter` as `{ openrouter: { chat: { completions: { create } } } }` and `@/server/observability/record-llm-usage` with `vi.hoisted`, as `tests/unit/ai/decision-completion.test.ts` does. Cases:
     - **`ModelOnly`:** exactly one request. Its `model` is `input.model`, `response_format.type` is `json_schema`, `provider` equals `OPENROUTER_PROVIDER_PREFERENCES`, and `reasoning.effort` is the input's. No request names `MODEL_UNION_ALPHA`.
     - **`ModelOnly` failure:** three invalid responses throw `StructuredCompletionError`. All three requests name `input.model`, and none names union-alpha.
     - **`UnionAlphaFirst`:** the first request names `MODEL_UNION_ALPHA` with `json_object` and no `provider`. A valid reply returns `servingModel: "stealth/union-alpha"`.
     - **`UnionAlphaFirst` fallback:** union-alpha rejects. The next request names `input.model` with the provider block, and `servingModel` is the fallback response's `model`.
     - **Abort:** `APIUserAbortError` from union-alpha propagates, and no fallback request is made.
     - **Provenance:** a response whose `model` differs from the requested slug (`"deepseek/deepseek-v4-pro-0813-20260901"`) is returned as `servingModel`, and `recordLlmUsage` gets it as `modelId`.
   - **`tests/unit/verification/adjudicate-claim.test.ts`:**
     - extend "a deferred contradiction still escalates" (218) so the last call has `model: MODEL_CLAIM_ADJUDICATION_ESCALATION` and `routing: StructuredCompletionRouting.ModelOnly`;
     - add one assertion on tier 1's routing, per Decision 2.
   - **Existing tests that mock `createStructuredCompletion`** keep passing:
     - `tests/unit/assessment-evals/judge-engineering-process.test.ts`;
     - `judge-ai-collaboration.test.ts`;
     - `digest-ai-collaboration-window.test.ts`;
     - `roll-up-ai-collaboration-session.test.ts`.

     If Decision 2 flips the evals, add a `routing` expectation where they already assert on the call.
3. **Manual, for the user.** It spends OpenRouter credit, so ask first.
   1. `bun run eval:bakeoff -- --dry-run`. The plan prints as before.
   2. `bun run eval:bakeoff -- --confirm --arm=z-ai/glm-5.3-flash --fixtures=2`. Then run the §8 `jq` on the new file. `served` lists only `z-ai/glm-5.3-flash…`, and `constants.BAKEOFF_STRUCTURED_COMPLETION_ROUTING` is `model_only`.
   3. Run the §8 SQL for the last hour. There are no `stealth/union-alpha` rows at `model_bakeoff`.
   4. If Decision 2 flips the evals, run `bun run ops:run-evals --assessment <id> --eval code_quality --json` on an assessment with a settled run. The new run's `modelId` is `deepseek/deepseek-v4-pro-0813`.
   5. Run one recruiter search twice. The second is a cache hit under the new key.

## Decisions

- **Decision 1. A routing option on the call vs a per-stage policy.** **Recommend the option on the call.**

  | | `routing` on the input (recommended) | `ROUTING_BY_STAGE: Record<LlmCallStage, StructuredCompletionRouting>` |
  |---|---|---|
  | Escalation vs tier 1 | Expressible: same stage, different calls | Not expressible without a new `LlmCallStage`, which is a pgEnum and a migration |
  | Bakeoff | `ModelOnly` at the one call site | A `ModelBakeoff` row |
  | Where the policy is read | 14 call sites | one table |
  | Completeness | The required field makes every new call choose | `Record` forces a row for every stage, including ones that never use this function (`ClaimTriage`, `Copilot`, embeddings) |
  | Review of a new caller | Visible in the diff | Silently inherits its stage's row |
  | `AssessmentEval` (four call sites) and `MODEL_CLAIM_EXTRACTION` (two stages) | per call | per stage |

  The table's one advantage is reading the policy in one place. This doc's caller table covers that for now, and Decision 6 would remove the question.
- **Decision 2. Routing for each product caller. Open: the user decides.** The PR ships `UnionAlphaFirst` everywhere except the bakeoff and escalation, until this is answered. Recommendation:

  | Caller(s) | Recommend | Why |
  |---|---|---|
  | Assessment evals (R1, R2 digest and rollup, R2/R3 judge) | `ModelOnly` | Reasoning effort and strict schemas are dropped on union-alpha, the bakeoff that would choose their model can't measure anything else, and they send candidate code and transcripts without ZDR. |
  | Reasoning graph (`judge-reasoning-chunk.ts`) | n/a | Deleted by P2. Give it `ModelOnly` only if B1 lands first. |
  | Claim adjudication, tier 1 | `ModelOnly` | The verdict is the product, and 75–76 relies on High effort. |
  | Resume parse, claim extraction, skill classification, resume analysis | `ModelOnly` | Resumes are PII, and `OPENROUTER_PROVIDER_PREFERENCES` exists for them. |
  | Commit summary | User's call | Private repo diffs without ZDR, but low stakes per call. |
  | Query understanding | User's call | Recruiter-facing latency: a union-alpha timeout costs up to two timeouts. |
  | Prompt score (09b) | Leave `UnionAlphaFirst` | It is deleted with 09b. |

  If all of it is taken, union-alpha leads at most two stages.
- **Decision 3. Escalation goes `ModelOnly` in this PR.** Recommend yes, even if tier 1 stays on union-alpha. Otherwise the tier is a no-op and 10c's reasoning for dropping kimi-k3 as the adjudicator doesn't hold. Flagged because it changes product behaviour: a `contradicted` verdict now costs one kimi-k3 call.
- **Decision 4. Enum vs boolean.** **Recommend the enum.** The house rule is enums over flags for domain values. `routing: ModelOnly` reads better at a call site than `tryUnionAlpha: false`. And a third mode (a different trial model, or a chain) needs no signature change.
- **Decision 5. Required vs optional with a default.** **Recommend required.** An optional field defaulting to `UnionAlphaFirst` repeats the bakeoff bug for the next script. One defaulting to `ModelOnly` silently changes 13 product calls.
- **Decision 6. End the union-alpha trial.** Out of scope. The README lists "Evals on union-alpha" as open. If Decision 2 is taken in full, a follow-up could delete `MODEL_UNION_ALPHA`, `buildSchemaDirective`, the `UnionAlphaFirst` member and the routing field altogether.
- **Decision 7. Scripts that call OpenRouter directly** stay out of scope. `probe-prompt-cache.ts` is covered by README D8. The two ops scripts send only role names.
- **Decision 8. Re-running the bakeoff** is the user's call after this merges. Until then, no model choice may cite a bakeoff run from after `568d53e`.
