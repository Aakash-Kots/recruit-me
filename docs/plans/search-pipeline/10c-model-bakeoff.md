# 10c — Model Bake-off

## Goal

Settle, by measurement, whether `moonshotai/kimi-k3` is worth its price on adjudication — the stage that is 82% of the ingestion bill.

> **Partly superseded.** Adjudication now runs on `deepseek/deepseek-v4-pro-0813`, with `kimi-k3` retained only as an escalation tier that re-judges a `contradicted` verdict before it can be stored. That swap was made on the argument rather than on this measurement: the only failure of a weaker model that harms a real person is a false `contradicted`, and escalation removes it by construction — a hallucinated citation already throws `ClaimCitationError`, and under-claiming lands on `unsupported`, which carries weight 0.0. The bake-off's remaining job is to decide whether the escalation tier can be **removed**, not whether there is money to save.

Adjudication is a judgement-and-calibration task, and the property that matters most — correctly saying *"I cannot check this"* rather than *"this is false"* — appears in no public benchmark. This PR builds the eval that does measure it.

## Depends on

`06-claim-verification.md` (the adjudication prompt, schema, and citation resolver), `10a-operations-and-instrumentation.md` (`attemptCount` on `StructuredCompletionResult`).

Independent of `10b-evaluation-harness.md` — different eval, different artifact, no shared code beyond the `scripts/eval/` directory.

> **This document supersedes the bake-off and cost sections of `10-evaluation-and-ops.md`.** That doc was never revised after PRs 01–09 shipped, and its bake-off design, model slugs, pricing, and pinning strategy are all wrong. Each is corrected below.

---

## Why this is worth doing

Because every call routes through OpenRouter with the model as a constant (`01`), comparing models is a config change rather than a rewrite. That makes it cheap enough to actually do — so do it, rather than trusting a leaderboard.

**The published benchmarks do not measure what this pipeline needs.** SWE-bench, Terminal-Bench, and LiveCodeBench measure coding agents. On every one of them, "I cannot verify this" and "this is false" score identically. Ours is the rare task where they must not: a false `Contradicted` can cost someone a job.

---

## The cost model

Token volumes are estimates from a representative candidate — one resume, ~20 claims, ~15 commit clusters — and should be re-measured against the `llm_usage` ledger `10a` adds. Prices are OpenRouter list, verified against the models API in `01`.

### Per candidate ingested

| Stage | Model | Tokens (in / cached / out) | Cost |
|---|---|---|---|
| Resume parse | `glm-5.3-flash` | 4k / — / 2k | $0.0008 |
| Commit summaries (~15) | `glm-5.3-flash` | 30k / — / 4.5k | $0.0034 |
| Claim extraction | `kimi-k3` | 3k / 4k / 2k | $0.040 |
| **Adjudication (~20 claims)** | `kimi-k3` | 20k / 80k / 8k | **$0.204** |
| Embedding (~50 chunks) | `voyage-4-large` | 15k | $0 (free tier) |
| | | **Total** | **~$0.25** |

### Per search

| Stage | Model | Cost |
|---|---|---|
| Query understanding | `glm-5.3-flash` | ~$0.0001 |
| Query embedding + rerank | Voyage | $0 (free tier) |
| | **Total** | **~$0.0001** |

> `10` includes a synthesis line at ~$0.0003 and totals searches at ~$0.0004. **There is no synthesis stage.** `MODEL_RESULT_SYNTHESIS` is declared in `src/lib/constants/models.ts` with zero call sites, because `08` deferred synthesis and `09` shipped without it. This PR deletes the constant — an exported constant nothing references is dead code.

**500 candidates + 2,000 searches ≈ $124**, effectively all of it ingestion. Voyage's 200M free tokens per model cover roughly 13,000 candidates of embedding and 13,000 searches of reranking, so the entire vector layer is $0 at this scale.

### Where the money actually is

**Adjudication is 82% of ingestion cost**, and it is entirely `kimi-k3`. Two consequences.

**Model choice materially matters at exactly one stage.** Swapping adjudication to `deepseek/deepseek-v4-pro-0813` at $0.58/$1.74 drops that line from $0.204 to **~$0.030**, and the per-candidate total from ~$0.25 to **~$0.074** — the bill falls by more than two thirds. Everything else is rounding.

> `10` prices DeepSeek at $1.60/$3.20, calls Kimi "roughly 3×", and estimates the swap at ~$0.070 per candidate for a total of ~$0.12. **All four numbers are wrong.** `01` re-verified against the models API: `deepseek/deepseek-v4-pro-0813` is $0.58/$1.74, which is 5.2× cheaper on input and **8.6× cheaper on output**. The saving is substantially larger than `10` claims, which makes the comparison more valuable, not less. `10` also names `deepseek/deepseek-v4-pro` (no such slug — only the dated `-0813`) and `z-ai/glm-5.2` (superseded by `z-ai/glm-5.3`). Two dead slugs in a three-arm bake-off.

**The rubric cache is real, worth ~8× on a hit, and reached by luck rather than by design.** Measured live by `scripts/eval/probe-prompt-cache.ts`, which sends the production rubric twice back-to-back against every routable endpoint: Parasail returns 1,024 of 1,081 prompt tokens as `cached_tokens` and bills the second call at **$0.00018 against $0.00148**, while CoreWeave and NextBit return zero, and `kimi-k3`'s only routable endpoint returns zero. So `10` was directionally right about the size of the prize, for the wrong model.

> **The endpoint listing is wrong about this in both directions.** Parasail reports `supports_implicit_caching: false` and caches anyway. DeepSeek's own first-party endpoint reports `true` and is unroutable here — wrong quantization, and no `structured_outputs`. The declaration is not evidence either way, which is the entire reason the probe exists rather than a grep of the catalogue. The historical `cached_prompt_tokens = 0` in `10a`'s ledger is not counter-evidence either: every one of those calls was `kimi-k3`, whose single routable endpoint genuinely does not cache.

**Open, and deliberately not acted on.** Production pins no provider, so whether a run lands on Parasail inside the cache's short TTL is chance — the probe saw a hit expire between two runs a minute apart. Pinning would buy the discount at the price of `allow_fallbacks`, trading availability for cost on the stage that matters most, and that is a decision to take on measured hit rates rather than on one probe. Now that DeepSeek serves adjudication, `10a`'s ledger answers it for free: `cached_prompt_tokens` segmented by `provider_slug` shows how often the cache is hit without pinning anything.

The commit-summary stage is deliberately **not** the place to economize despite being high-volume. At $0.0034 per candidate it is 1.4% of the bill, and summary quality feeds directly into retrieval (`05`).

---

## Gate 1 — citation validity

> `10` specifies this as "count verdicts citing a repository or commit ID that does not exist in the database — a pure SQL join." **That gate can only ever return zero.** `06` had the adjudicator cite **1-based ordinals** on evidence tags rather than row IDs, precisely so that "every cited ID exists" is true by construction. `resolveAdjudicationCitations` maps ordinals to real rows or drops them, and `adjudicateClaim` throws before an unresolvable citation is ever written. The join measures nothing.

The right measurement is upstream of the resolver, on its own output. Six checks, computed by composing the primitives directly rather than calling `adjudicateClaim`:

| Check | Role |
|---|---|
| **Ordinal range validity** — `droppedRefCount === 0` | **Hard gate** at `BAKEOFF_CITATION_VALIDITY_MIN_RATE`. An out-of-range ordinal is a hallucinated reference; in production it costs a dropped verdict |
| **Uncited required verdict** — a corroborated, partially-corroborated, or contradicted verdict resolving to nothing | **Hard gate at zero.** An uncited verdict is unusable, and an uncited `Contradicted` has real human cost |
| **Namespace confusion** — dropped numbers that would have resolved in the *other* namespace | Diagnostic. Separates "invented a number" from "confused repositories with commits", which is the failure the resolver's own comment warns about |
| **First-attempt citation** — `attemptCount === 1` | High signal, and currently invisible |
| **Rationale grounding** — the rationale names a token from a cited repository's `nameWithOwner` | Soft. Catches "cites row 3, discusses something else" |
| **Citation shotgunning** — `citedRows / availableRows` above `BAKEOFF_CITATION_SHOTGUN_SHARE` | Soft. A model citing everything is not citing |

**First-attempt citation is the check that most needs `10a`.** `claimAdjudicationSchema` carries a refinement that rejects an uncited required verdict, which triggers a silent correction turn inside `createStructuredCompletion`. So a model that only cites *after being told to* currently looks identical to one that cited correctly the first time — and it costs twice as much to run. `attemptCount` is the one field that separates them.

`Unsupported` verdicts are exempt from citation and excluded from every denominator, per `06`.

### Composing from primitives, not from `adjudicateClaim`

The runner calls `createStructuredCompletion` with `buildClaimAdjudicationMessages` and then `resolveAdjudicationCitations` — the same sequence `adjudicateClaim` runs, minus the throw. **The throw is the thing being measured**, so calling the service would erase the data.

This needs zero production change and re-implements nothing: the prompt, the schema, and the resolver are all the production ones, byte-identical. `adjudicateClaim` gains **no** `model` parameter — its input is the shared `ClaimEvidenceResult`, and an optional field whose only caller is a script is exactly what `CLAUDE.md` forbids.

---

## Gate 2 — calibration

Ground truth over all **five** verdicts. (`10` reads throughout as though there were three; `ClaimVerdict` has `Corroborated`, `PartiallyCorroborated`, `Unsupported`, `Contradicted`, and `NotVerifiable`.)

Each fixture carries a primary `expectedVerdict` and a non-penalized `acceptableVerdicts` set, because corroborated versus partially-corroborated is genuinely a judgement call and grading it as a hard miss would measure taste rather than calibration.

| Metric | Target | Why |
|---|---|---|
| **False-`Contradicted` rate** | ≤ `BAKEOFF_FALSE_CONTRADICTED_MAX_RATE` | **The headline.** A false contradiction can cost someone a job. This is the metric with real human cost |
| `Unsupported` → `Contradicted` confusion | Near zero | The specific failure mode weaker models exhibit, and the one `06`'s rubric spends the most words preventing |
| `Unsupported` rate overall | Tracked, **never minimized** | Expected to be high. A model returning far fewer than its peers is not more capable, it is less calibrated |
| `NotVerifiable` confusion, both directions | Near zero | Production filters these out before adjudication, so a model reaching for the branch is over-applying it |
| Exact and acceptable accuracy | High | The summary numbers |
| `meanConfidenceByVerdict` | — | The rubric teaches that `Unsupported` at 0.9 is coherent. An arm whose `Unsupported` confidence collapses has not internalized it |

A full 5×5 confusion matrix goes in the run record.

### Fixtures come from production

The expensive part of a fixture is the evidence bundle, and **we already store exactly that**: `claim_evidence.evidence_snapshot` is the verbatim `ClaimEvidenceBundle` the model was handed. So `export-adjudication-fixtures.ts` reads real adjudications and emits drafts with `expectedVerdict: null` for a human to fill in. The exported `producedVerdict` is a labeling aid and is **stripped by the loader**, so it can never leak into grading.

That covers the ordinary cases. The adversarial shapes Gate 2 needs — zero evidence, activity in the wrong years, a truncated history — are hand-edited from an exported bundle, with every edit recorded in `groundTruthNote`.

Target composition, `BAKEOFF_FIXTURE_COUNT_TARGET` of 40:

| Ground truth | Count | Source |
|---|---|---|
| `unsupported` (absence only) | 14 | Exported real, plus hand-zeroed bundles. The most common production case, and the one that must not become `contradicted` |
| `corroborated` | 8 | Exported real |
| `partially_corroborated` | 8 | Exported real, plus adjacent-signal edits |
| `contradicted` (true conflict) | 5 | Hand-edited: activity dense outside the claimed window |
| `not_verifiable` | 2 | Hand-authored latency and revenue claims |
| Ambiguous, wide `acceptableVerdicts` | 3 | Deliberate — measures the confidence signal rather than the verdict |

`scripts/eval/adjudication-fixtures.json` is checked in. Hand-authored ground truth is an artifact, and one that took human judgement to produce must be versioned.

`evidence` is validated with a `z.custom<ClaimEvidenceBundle>` structural guard rather than a full Zod mirror. `ClaimEvidenceBundle` is a large hand-written type in `src/lib/types/claims.ts`; mirroring it in Zod would be the duplicate definition the rules forbid, the file is generated from a column already typed as that shape, and a malformed bundle fails loudly in `buildClaimAdjudicationMessages` anyway.

---

## The arms

```ts
/** Adjudication is 82% of the ingestion bill; these are the arms worth the spend. */
export const BAKEOFF_ARMS: readonly string[] = [
  "moonshotai/kimi-k3",              // escalation     $3.00 / $15.00
  "deepseek/deepseek-v4-pro-0813",   // incumbent      $0.58 / $1.74
  "z-ai/glm-5.3",                    // the middle     $1.40 / $4.40
  "z-ai/glm-5.3-flash",              // the floor      $0.075 / $0.25
];
```

All four verified live in `01`.

**`kimi-k3` vs `deepseek-v4-pro-0813` is the comparison that matters.** Kimi leads the open-weight field on aggregate benchmarks; DeepSeek is noted for analytical depth and multi-entity comparison, which is arguably closer to what adjudication actually is. Nothing in the public data settles it, and at 8.6× on output the answer is worth roughly $87 per 500 candidates.

**The fourth arm is a floor probe, and it is nearly free.** `z-ai/glm-5.3-flash` costs about $0.05 across 40 fixtures and answers the question either way: clear Gate 1 with a near-zero false-`Contradicted` rate and adjudication cost collapses by ~50×; fail Gate 1 and that confirms on our own data the published finding that citation rigor is where cheap models trail. Both outcomes pay for the arm.

Slug liveness is checked against `GET /api/v1/models` at dry-run time — public, no key, and the same response supplies pricing, so liveness and cost estimation are one request. Any arm absent from that response is a hard abort. `:batch` and `:free` suffixes are rejected: `:batch` costs *more* (`01`), and `:free` routes differently, which would make it a different experiment.

---

## Pinning the run

Model comparison is meaningless if the runs are not comparable.

> `10` requires every run to record and pin `model`, `provider`, **and `quantization`**, and its verification item 9 checks all three. **Quantization is not recordable.** `01` does not return it from `structured-completion.ts` because OpenRouter does not report it on chat completions; `06` dropped a `quantization` column for the same reason, calling it a false audit signal. A `GET /api/v1/generation` follow-up would require surfacing a generation id from production for a script's benefit, which is rejected on the same grounds as the model parameter.

Pinning means four things instead:

1. **Constrained, not measured.** `OPENROUTER_PROVIDER_PREFERENCES.quantizations` already restricts every call to `bf16`, `fp16`, or `fp8`. The run record stores that constraint verbatim **and states plainly that the served quantization is unknown.**
2. **Recorded provenance.** `servingModel` and `servingProvider` from every call, per fixture, per arm.
3. **Post-hoc stratification.** Each arm's metrics are grouped by `servingProvider`, so routing luck is visible rather than hidden inside an average.
4. **`isProviderHomogeneous`.** When an arm was served by more than one provider, its metrics are marked `Degraded` and the comparison prints a warning naming the split. A non-homogeneous arm is detectable and re-runnable, which is more honest than pretending a single number describes it.

`10`'s verification item 9 is replaced by these.

---

## Cost guardrails

This spends real money, so `--dry-run` is the default and a real run requires `--confirm`.

1. Fetch `/api/v1/models`; abort on any dead slug.
2. Build every fixture's messages with the production `buildClaimAdjudicationMessages` and estimate prompt tokens as `characters / BAKEOFF_CHARACTERS_PER_TOKEN`. No tokenizer dependency; the estimate is deliberately conservative.
3. Estimate completion tokens at `BAKEOFF_ESTIMATED_COMPLETION_TOKENS` — dominated by `ReasoningEffort.High` reasoning tokens, which bill as output.
4. Print a per-arm table and a grand total against live pricing. Expect roughly **$1–4 for four arms over 40 fixtures**; the script prints the real number rather than trusting that.
5. Abort above `BAKEOFF_MAX_ESTIMATED_COST_USD`.
6. `--fixtures=<n>` caps a smoke run; `--arm=<slug>` runs one arm.
7. During the real run, print running actual cost after each arm and abort mid-run if actual exceeds twice the estimate.
8. Sequential within an arm, and arms sequential too. `CLAIMS_VERIFY_CONCURRENCY_LIMIT` exists so a backfill cannot starve provider quota; a bake-off should not either.

`cachedPromptTokens` is recorded per call. Across 40 fixtures on one arm, a flat zero means the rubric prefix is not caching — a free finding on the largest unforced cost in the pipeline.

---

## Also worth benchmarking

- **Resume parse on scanned PDFs.** `03` replaced a frontier-model PDF fallback with GLM-5.3-Flash's native multimodality, and the substitution is still unproven on real scanned resumes. Measure field-level extraction accuracy against a hand-labeled set. `03` also asked that the extraction path be recorded so metrics can segment by it.
- **Commit summary quality.** `05` keeps LLM synthesis over raw concatenation and deferred the A/B here. Quantify the retrieval gain through `10b`'s golden set so the decision is measured rather than assumed.
- **Claim extraction recall.** Missed claims are invisible failures — nothing downstream can verify a claim that was never extracted, and the candidate simply scores lower for no stated reason. Needs a hand-labeled set of resumes with their full claim inventory.
- **Verifiability labeling accuracy.** `04` labels verifiability at extraction rather than adjudication, specifically so absence of evidence is not mistaken for absence of the claim. **A claim mislabeled `verifiable` produces a false `Unsupported`**, so this feeds the metric Gate 2 treats as headline.

All four are deferred out of this PR — each needs a labeled set of its own, and none blocks the adjudication decision this PR exists to settle.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/lib/enums/bakeoff.ts` | **new** — `BakeoffGate`, `BakeoffArmStatus` |
| `src/lib/constants/bakeoff.ts` | **new** — arms, gates, cost ceilings |
| `src/lib/types/bakeoff.ts` | **new** |
| `src/lib/schemas.ts` | `adjudicationFixtureSchema`, `adjudicationFixtureSetSchema`, `openRouterModelsResponseSchema` |
| `src/lib/constants/openrouter.ts` | `OPENROUTER_MODELS_URL` |
| `src/lib/constants/models.ts` | `MODEL_RESULT_SYNTHESIS` **deleted** |
| `src/lib/helpers/bakeoff/compute-verdict-confusion.ts` | **new** |
| `src/lib/helpers/bakeoff/compute-calibration-metrics.ts` | **new** |
| `src/lib/helpers/bakeoff/estimate-completion-cost.ts` | **new** |
| `src/lib/helpers/bakeoff/read-rationale-grounding.ts` | **new** |
| `src/server/services/eval/export-claim-evidence-fixtures.ts` | **new** |
| `scripts/eval/adjudication-fixtures.json` | **new** — checked in |
| `scripts/eval/load-adjudication-fixtures.ts` | **new** |
| `scripts/eval/export-adjudication-fixtures.ts` | **new** |
| `scripts/eval/run-model-bakeoff.ts` | **new** — citation gate + calibration across arms |
| `package.json` | `eval:bakeoff`, `eval:fixtures` |
| `tests/unit/bakeoff/*.test.ts` | **new** — five files |

No schema change, so no migration. `attemptCount` arrives with `10a`; if the two PRs are built out of order, add it here instead — it is one field on the success return.

---

## Key decisions

**Citation validity is an automatic gate, not a human queue.** It is machine-checkable, it targets the property published comparisons say open models most often lack, and it costs nothing but API calls. Anything that can be a hard gate should not be a review item.

**The gate measures the resolver's input, not the database.** `06`'s ordinal citation makes "every stored ID exists" true by construction, so the only place a hallucinated reference is visible is before the resolver drops it.

**False-`Contradicted` is the headline verification metric.** It is the one with real human cost, and it is the reason `acceptableVerdicts` exists — grading corroborated-versus-partial as a hard miss would drown the signal in taste.

**Fixtures are exported from production, not authored from scratch.** `evidence_snapshot` already holds the exact bundle the model read, so the expensive half of every fixture is free and the adversarial cases are edits rather than inventions.

**The runner composes primitives instead of calling `adjudicateClaim`.** The service throws on an unresolvable citation, and that throw is the measurement. Composing costs zero production change.

**Pin provider and record its heterogeneity; do not pretend to pin quantization.** Without provenance, model comparison measures routing luck. Claiming to pin something unreadable would be worse than not pinning it.

**Include the cheapest arm.** A floor probe costs ~$0.05 and either collapses the largest cost in the pipeline or confirms where cheap models fail. There is no outcome where it was not worth running.

---

## Rejected alternatives

- **`10`'s SQL-join citation gate.** Rejected: returns zero by construction under `06`'s ordinal citation scheme.
- **A `model` parameter on `adjudicateClaim`.** Rejected: an optional field whose only caller is a script.
- **A full Zod mirror of `ClaimEvidenceBundle`.** Rejected: duplicates a large existing type, and the column is already typed.
- **Fetching `GET /api/v1/generation` to recover quantization.** Rejected: needs a production field surfaced for a script, to record something `06` already judged to be a false audit signal.
- **Trusting published leaderboards instead of running this.** Rejected: no public eval scores "I cannot check this" differently from "this is false", and that distinction is the entire task.
- **`:batch` variants for a cheaper run.** Rejected: they cost more (`01`).

---

## Verification

1. `bun run eval:fixtures -- --limit=40` exports real bundles as drafts with `expectedVerdict: null`.
2. Confirm the loader **strips `producedVerdict`** — grading must not see the incumbent's answer.
3. `bun run eval:bakeoff -- --dry-run` prints a per-arm cost table and spends nothing.
4. Add a deliberately dead slug to `BAKEOFF_ARMS`; confirm the dry run hard-aborts naming it.
5. Run the citation gate against each arm; confirm it produces a usable pass/fail signal, and that a deliberately bad model fails it.
6. Confirm `attemptCount` distinguishes first-attempt citation from repaired citation on at least one arm — if every arm reports `1` across 40 fixtures, verify the refinement is actually reachable before trusting the metric.
7. Confirm every run records `servingModel` and `servingProvider` per call, that metrics are stratified by provider, and that an arm served by two providers is marked `Degraded` rather than averaged.
8. Confirm the run record states the served quantization is **unknown**, and stores the `quantizations` constraint rather than a measured value.
9. Confirm `cachedPromptTokens` is non-zero after the first fixture on each arm; a flat zero means the rubric prefix is not caching.
10. `grep -rn "MODEL_RESULT_SYNTHESIS" src server workers scripts` returns nothing.
11. `bun run check` passes.

---

## Open questions

- **Can the escalation tier be removed?** `kimi-k3` no longer adjudicates; it only re-judges a `contradicted` verdict, which is the one verdict a weaker model could use to harm someone. The cost question is settled — 5.2×/8.6× is not worth paying on every claim — so what is left is narrow: does `deepseek-v4-pro-0813` produce false contradictions at a rate that needs a second opinion? `BAKEOFF_FALSE_CONTRADICTED_MAX_RATE` is already the gate that answers it, and the escalation rate is queryable meanwhile, since a stored verdict naming `kimi-k3` means exactly that it was escalated.
- **How often is the bake-off re-run?** The open-weight field ships a frontier-grade model roughly monthly. Re-running on every release is wasteful; never re-running means paying 7.6× for a model that was overtaken. Quarterly, plus an ad-hoc run when a release claims a large jump, is a reasonable default.
- **What is the alerting threshold for verification drift?** A sudden change in verdict distribution after an ingestion change should page someone. Under dynamic routing this has a second cause — the provider serving the model changed — so alert on verdict distribution **segmented by `providerSlug`** to tell the two apart. Nothing pages anyone today.
- **Who authors the ground truth?** 40 fixtures of human judgement over evidence bundles, and the adversarial cases need someone who understands what makes a contradiction false. This is the bottleneck in the PR, not the code.
- **Should the winner be adopted automatically?** No — but the threshold for a decision should be written down before the numbers arrive, or the result will be re-litigated against whichever arm was already configured.
