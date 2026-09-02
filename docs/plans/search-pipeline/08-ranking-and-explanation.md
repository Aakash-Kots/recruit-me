# 08 — Ranking and Explanation

## Goal

Take ~50 recalled candidates down to a precise, evidence-weighted top ~15, and return a result a recruiter can interrogate.

PR 07 optimized recall. This PR optimizes precision, and then explains itself.

## Depends on

`06-claim-verification.md` (verdicts), `07-search-retrieval.md` (candidates).

---

## Stage 2 — cross-encoder rerank

The bi-encoder in PR 05 embeds query and document *separately*. That is what makes precomputed ANN search possible, and it is also its ceiling: the document was embedded with no knowledge of the query.

A cross-encoder reads query and document **together**, so it can weigh which parts of a profile matter for this specific question. Far more accurate, far too slow to run over a corpus — which is exactly why it belongs here, on 50 candidates rather than 50,000.

```ts
const reranked = await rerankDocuments({
  model: "rerank-2.5",
  query: intent.semanticQuery,
  documents: candidates.map(buildRerankDocument),
  topK: RERANK_TOP_K,
});
```

Verified constraints: `rerank-2.5` and `rerank-2.5-lite` accept **32,000 tokens** of context and a maximum of **1,000 documents** per request. With ~50 candidates we are comfortably inside both, but the document budget is worth respecting — `buildRerankDocument` assembles the candidate's top matching chunks, not their entire profile. Voyage bills `query_tokens × document_count + Σ document_tokens`, so document length is the only real cost lever on this call.

Three things the response contract makes easy to get wrong, all verified against the reference rather than assumed:

- **`data` is sorted by descending score, not by input index**, and `index` points back into the array *you* sent. Position in the response is the new ranking; `index` is how you recover who it belongs to.
- **`top_k` truncates the response**, so `data` is short *and* sparse in `index`. `rerankDocuments` must therefore be written *unlike* `embedDocuments`, which asserts every input index came back — here a missing index means the document was cut by design, and asserting would throw on every call.
- **The `0..1` range is not a documented contract**, only what every published example shows. Clamp defensively. Do **not** min–max normalize across the returned set: that makes the best of a uniformly bad set score exactly `1.0`, and it is `0/0` when one candidate survives or when scores tie.

**The reranker must degrade, not fail.** A search that returns nobody because its precision optimization is down is worse than a search that returns recall order. `rerankCandidates` catches `VoyageRequestError` and keeps fusion order, scored by position rather than zeroed — zeroing the relevance term would hand the ranking entirely to evidence and recency, which is a worse ordering than the one it was replacing. The fallback also stops the provider's response body reaching the page, since `VoyageRequestError` is an `AppError` and the search view renders those verbatim. `isRerankApplied` is surfaced, because a silently degraded search that looks identical to a healthy one is exactly what PR 10 would otherwise have to debug blind.

**This step runs before any LLM call, deliberately.** It delivers most of the available precision gain at a fraction of the cost and latency of LLM reranking, and it costs zero LLM tokens. Spending generation tokens on candidates a reranker would have dropped is pure waste — the ordering of these two stages is the single largest cost decision in the query path.

---

## Stage 3 — evidence lookup

Not a computation. A join.

This is where the architecture pays off. `intent.claimsToVerify` from PR 07 ("actually shipped in production, not side projects") maps onto verdicts already computed in PR 06:

```ts
const verdicts = await dbRead
  .select()
  .from(claimEvidence)
  .innerJoin(profileClaim, eq(claimEvidence.profileClaimId, profileClaim.id))
  .where(and(
    inArray(profileClaim.candidateProfileId, rerankedIds),
    eq(claimEvidence.evidenceVersion, CLAIM_EVIDENCE_VERSION),
  ));
```

> This document wrote `ACTIVE_EVIDENCE_VERSION`. No such constant exists — PR 06 shipped `CLAIM_EVIDENCE_VERSION` in `src/lib/constants/verification.ts`, and every read of `claim_evidence` must filter on it, because the unique key is per-version and a bump leaves both generations in the table.

Relevance matching between a recruiter's `claimsToVerify` and a candidate's stored claims uses `normalizedSubject` (exact, cheap) plus a **second reranker pass over `profile_claim.statement`** (fuzzy, for intent like "production experience" that names no specific subject).

> An earlier draft said the fuzzy half would use embedding similarity over `claim_statement` chunks. **Those chunks do not exist.** `ChunkType.ClaimStatement` is in the enum and has a display label, but nothing writes it: `rebuildProfileSourceChunks` builds only `resume_experience`, `resume_summary`, and `repo_summary`, and commit clusters come from a separate step. The similarity query would have returned nothing, forever, with no error — so the fuzzy half runs through `rerankDocuments` instead, which needs no new chunks and no new embedding call.

Three constraints on that pass, each closing a silent failure:

- **One call per `claimsToVerify` entry, not one call over them joined.** A cross-encoder given a blended query returns one blended score, so a claim answering exactly one of three assertions scores mid-range and falls under the threshold.
- **No `top_k`.** A global `top_k` over pooled claims lets one candidate's five matches eat the budget while another candidate's single relevant claim is dropped. Threshold only. Pooling itself is safe: a cross-encoder scores each pair independently, with no softmax over the set.
- **Fall back to subject matching when nothing clears the threshold.** `SEARCH_CLAIM_RELEVANCE_MIN_SCORE` is an absolute cut on a scale Voyage does not document and that can move with the model version. Set too high, no claim is ever relevant; set too low, every claim is; and the saturating denominator makes both look the same from the outside — the evidence term simply stops affecting the ranking. The search page shows the relevant-claim count so a mis-set threshold is visible rather than inferred.

No LLM call. No re-adjudication. The expensive reasoning happened at ingestion.

---

## Stage 4 — composite score

```text
final = w_relevance   × rerankScore
      + w_evidence    × evidenceScore
      + w_recency     × recencyScore
      + w_depth       × depthScore
      − w_contradiction × contradictionPenalty
```

Every weight lives in `src/lib/constants/search.ts`. None are inlined.

### Evidence score — where the fairness constraint is enforced

```ts
/** Verdict contributions. Unsupported is exactly zero — absence is not doubt. */
export const VERDICT_WEIGHTS: Record<ClaimVerdict, number> = {
  [ClaimVerdict.Corroborated]: 1.0,
  [ClaimVerdict.PartiallyCorroborated]: 0.5,
  [ClaimVerdict.Unsupported]: 0.0,
  [ClaimVerdict.Contradicted]: 0.0,
  [ClaimVerdict.NotVerifiable]: 0.0,
};
```

Three properties this table must preserve:

**`Unsupported` is exactly `0.0`, never negative.** Most professional work is private. A candidate we could not verify is *unranked* on that dimension, not *downranked*. Making this negative would systematically bury senior engineers with private work histories and float junior developers with time for public side projects — the precise inversion of what the product is for. This is the constraint from the README, and this line is where it either holds or fails.

**`NotVerifiable` is `0.0` and never reaches this table anyway** — PR 04 marks it, PR 06 skips it. It appears here as a defensive zero.

**`Contradicted` is `0.0` here, not negative.** Its penalty is a separate term, so it can be tuned, capped, and disabled independently. Folding it in as a negative weight would entangle "we found conflicting evidence" with "we found supporting evidence," and make it impossible to reason about either.

Scale evidence score by confidence, and normalize against a **saturation point** — `min(1, Σ(weight × confidence) / SEARCH_EVIDENCE_SATURATION_CLAIMS)` — never by a claim count.

> An earlier draft said "normalize by the number of relevant, verifiable claims." **That reintroduces the penalty this section exists to forbid**, through the denominator rather than the weight: one corroborated claim beside one unsupported claim scores `1.0/2 = 0.5`, while the same corroborated claim alone scores `1.0/1 = 1.0`. The `Unsupported` verdict costs its holder half their evidence score, which is precisely the asymmetry the README argues against — and it is invisible, because the weight table still reads `0.0`. With a saturating denominator an unsupported claim moves neither the numerator nor the denominator, so it is exactly neutral. `tests/unit/search/compute-composite-score.test.ts` pins both halves: parity against a candidate with no claims, and no dilution of a corroborated one.

### Contradiction penalty

Deliberately conservative. `Contradicted` requires positive conflicting evidence (PR 06, rule 3), but the gathering logic is imperfect and a false `Contradicted` does real harm to a real person's job search.

Cap the total penalty so no candidate is buried by a single contradiction, and log every application of it for the false-positive review in PR 10.

### Recency and depth

Both read `commit_cluster` chunks, which is what makes them cheap: a cluster is already one repository quarter, so `sourceId` carries the repository, `windowKey` carries the quarter, and `languages` carries relevance. No commit table is touched. `occurredAt` is nullable on the chunk and must be filtered in the query — a null would decay to `NaN` and propagate silently through the whole score rather than to zero.

**Recency** — exponential decay on the candidate's most recent relevant activity. A recruiter searching for Rust cares more about someone writing Rust now than in 2018. Decay on *relevant* activity, not overall activity, or a prolific JavaScript developer looks "recent" for a Rust query. **Clamp the age at zero:** git author dates come from the committer's machine, so a future-dated commit is reachable without anything being wrong on our side, and `exp(-negative)` would exceed 1 and break the 0..1 invariant every other term depends on.

**Depth** — sustained contribution over time versus a burst. Twelve months of steady commits to one project is stronger evidence than the same commit count in a single weekend. The unit is *distinct quarters*, taken from `windowKey` rather than re-derived from `occurredAt` — re-deriving would be a second, drifting copy of `toCommitQuarterKey`. This is also the term that absorbs PR 02's per-repo cap: contribution to any one repository saturates at `SEARCH_DEPTH_QUARTERS_PER_REPOSITORY_CAP`, half the target, so a single megarepo tops out at 0.5 and cannot carry a profile.

---

## Stage 5 — explanation

**The explanation is the product.** A recruiter will not trust a ranking they cannot interrogate, and "trust me, this person is a 0.87 match" is not a product — it is a black box asking for faith.

Every result returns:

```text
SearchResult {
  candidate: CandidateSummary
  finalScore: number
  scoreBreakdown: {
    relevance, evidence, recency, depth, contradictionPenalty
  }
  matchedChunks: MatchedChunk[]        // why retrieval surfaced them
  claimVerdicts: ClaimVerdictSummary[] // per claim: statement, verdict, confidence, rationale
  citedEvidence: CitedEvidence[]       // actual repos and commits
}
```

`citedEvidence` needs one thing the schema does not give it: neither `github_repository` nor `github_commit` stores a URL, and a commit stores no owner either — so resolving a cited commit requires joining its repository before it can be addressed at all. Private repositories are filtered out of citations here as well as at adjudication: a private link 404s for the recruiter, and the `owner/name` string may itself be confidential.

Two requirements on how this renders (detailed in PR 09):

**The unverified case must render as prominently as the verified one.** "We could not verify this from public data" is not an error state and must not look like one. Hiding it would let recruiters read absence of a badge as absence of skill — which reintroduces the exact bias the scoring model was built to avoid.

**Citations must be real and clickable.** `citedEvidence` carries repository and commit IDs from PR 06's stored verdicts. A recruiter should be able to click through to the actual commit. Verdicts that cite nothing are rejected at validation, so this is always populatable.

An optional final synthesis call could turn the breakdown into a sentence — *"Strong Go and distributed-systems signal from three years of sustained work on `acme/gateway`; leadership claims could not be verified from public data."*

> **Not shipped.** It is deferred until PR 09 has tried to render the structured breakdown on its own, which is what this document's own open question asks for. Shipping it now would put the query path's only LLM call, and the only thing in the pipeline that can hallucinate about a person, in front of a recruiter before anyone has established that the structured data reads badly without it. `MODEL_RESULT_SYNTHESIS` stays declared and unused. When it lands: `reasoningEffort: ReasoningEffort.Low`, grounded strictly in the breakdown — and note that the draft's `reasoning: { effort: "low" }` is the same mistake PR 07 already corrected, since `createStructuredCompletion` builds the `reasoning` object itself.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/ai/voyage.ts` | `rerankDocuments` |
| `src/lib/types/ai.ts` | `RerankedDocument` |
| `src/server/services/search/rerank-candidates.ts` | **new** — rerank, with a recall-order fallback |
| `src/server/services/search/load-claim-verdicts.ts` | **new** |
| `src/server/services/search/load-candidate-activity.ts` | **new** — recency and depth signals |
| `src/server/services/search/resolve-cited-evidence.ts` | **new** — ids to links |
| `src/server/services/search/score-candidates.ts` | **new** |
| `src/lib/helpers/search/compute-composite-score.ts` | **new** — pure |
| `src/lib/helpers/search/build-rerank-document.ts` | **new** — pure |
| `src/lib/helpers/chunks/from-commit-cluster-source-id.ts` | **new** — pure, the inverse PR 05 never needed |
| `src/lib/types/search.ts` | `SearchResult`, `ScoreBreakdown`, `CitedEvidence`, and the reranked/scored shapes |
| `src/lib/constants/search.ts` | weights, `VERDICT_WEIGHTS`, decay constants, `SEARCH_RERANK_TOP_K`, `VOYAGE_RERANK_MODEL` |
| `src/app/dashboard/search/components/*` | the harness now ranks, breaks down, and cites |

`VOYAGE_RERANK_MODEL` sits in `constants/search.ts` rather than beside `VOYAGE_INDEX_MODEL` and `VOYAGE_QUERY_MODEL` in `constants/chunks.ts`. Those two live together because they must name the *same embedding space* as the stored vectors — a mismatch silently returns garbage. The reranker has no relationship to what is indexed.

**No `src/lib/errors/search.ts`.** PR 07 predicted this PR would need `SearchRerankError`; it does not. A rerank failure degrades to recall order rather than propagating, so a class that only wraps `VoyageRequestError` would have no thrower and no catcher.

Scoring is a pure function of a candidate's already-fetched signals, so it lives in `src/lib/helpers/search/` and is unit-testable with no database — which matters, because these are the numbers most likely to be tuned and most likely to be broken by tuning.

---

## Key decisions

**Cross-encoder before any LLM call.** Largest cost lever in the query path. In this PR there is no LLM call at all, so it is also the only model on the path.

**`Unsupported` scores exactly zero — including in the denominator.** The fairness constraint, expressed in code. A weight of `0.0` is only half of it; the normalization has to be neutral too.

**Contradiction is a separate, capped term.** Independently tunable and disableable.

**The reranker degrades to recall order.** Precision is an optimization; returning nobody is not a degradation, it is an outage.

**No synthesis call.** Deferred until PR 09 shows the structured breakdown cannot carry itself.

**Weights are constants, not learned.** With no click data there is nothing to learn from. Hand-tuned weights against a golden set are honest and debuggable; a model fit to no data is neither. Revisit when PR 10 produces real interaction data.

---

## Rejected alternatives

- **LLM reranking of all 50 candidates instead of a cross-encoder.** Rejected: far more expensive and slower for a marginal gain over a purpose-built reranker.
- **Skipping the cross-encoder and scoring straight from fused retrieval scores.** Rejected: retrieval scores come from a bi-encoder that never saw the query alongside the document. The precision gap is large and it is exactly what shows up as "these results are vaguely related but not right."
- **A single blended relevance number with no breakdown.** Rejected: unexplainable, untunable, and undebuggable. When ranking looks wrong, the breakdown is the only way to find out which term caused it.
- **Penalizing `Unsupported`.** Rejected on fairness grounds, in the strongest terms available. See above.
- **Learning weights from recruiter clicks.** Deferred, not rejected. There is no click data yet, and clicks encode recruiter bias as much as candidate quality — worth thinking hard about before optimizing for them.

---

## Verification

Items marked ✅ ship as unit tests in `tests/unit/search/compute-composite-score.test.ts` unless noted.

1. Confirm reranking measurably reorders results versus fusion order — if it does not, either the reranker or the document construction is broken. *(Manual; needs a corpus with more than a handful of profiles.)*
2. ✅ Two candidates with identical relevance, one with corroborated claims: the corroborated one ranks higher.
3. ✅ Two candidates with identical relevance, one `Unsupported` and one with no claims at all: they score **identically** on the evidence term. This is the fairness regression test and it should never be removed. Its corollary ships beside it: an `Unsupported` claim must not dilute a corroborated one either, which is the failure the original normalization would have had.
4. ✅ A `Contradicted` verdict lowers rank by at most the cap and never reaches zero.
5. ✅ `scoreBreakdown` terms sum to `finalScore` — asserted on the unclamped total, with the clamped case tested separately. The two cannot both hold: a penalty larger than every other term truncates at zero, and the breakdown then legitimately sums lower.
6. Confirm every `citedEvidence` ID resolves to a real row. *(Manual: unresolvable ids are dropped rather than rendered, so this is checked by the links present, not by an error.)*
7. ~~Synthesis sentence.~~ Not shipped; see Stage 5.
8. ✅ A candidate whose activity is 6 years old ranks below an equivalent candidate active this year — plus the exact half-life, and a future-dated commit that cannot exceed a present one.
9. ✅ A single megarepo cannot carry a profile — depth saturates at the per-repository cap, while the same quarter count spread across repositories reaches the ceiling.
10. ✅ The weights sum to 1. Cheap, and the only thing that catches a tuning edit that silently rescales every score.
11. ✅ Activity in an unrelated language contributes to neither recency nor depth.
12. Kill `VOYAGE_API_KEY` and search again: results still return, the page reads `rerank unavailable, showing recall order`, and no provider text reaches the recruiter.
13. Run a query whose `claimsToVerify` is non-empty and confirm the relevant-claim count is non-zero. A zero there means the threshold is mis-set, not that the corpus is empty — which is the whole reason the count is on the page.

---

## Open questions

- **What are the actual weight values?** Shipped as `0.55 / 0.25 / 0.12 / 0.08` — relevance dominant because this is still a search, evidence second because it is what makes it more than one. Provisional; they need tuning against the golden set in PR 10, and the unit tests assert against the constants rather than against numbers so tuning does not break them.
- **Where does `SEARCH_CLAIM_RELEVANCE_MIN_SCORE` actually belong, and should it be absolute at all?** Measured against the live corpus while building this: two realistic assertions over 40 stored claims produced scores spanning **0.198 to 0.523**, not the full `0..1`. The first draft's `0.5` matched *nothing* on one assertion whose best hit — "Built and deployed a course-specific chatbot" against "has shipped production applications" — was obviously relevant at `0.428`. Shipped at `0.4`, where the correct match cleared on both and the runner-up sat 0.07–0.15 below.
  That is a sample of two assertions on one profile, and the real finding is not the number: it is that reranker scores for *this* comparison are compressed into a narrow band, so an absolute cut is fragile at both ends and will drift with the model version. PR 10 should measure whether a **relative** rule — top-N per assertion, or a cut at the largest score gap — separates better than a fixed threshold. The subject-match fallback exists precisely because this number is expected to be wrong.
- **Should recruiters tune weights themselves?** Some will want to weight evidence heavily, others recency. Powerful, but a sliders UI invites incoherent configurations and makes results irreproducible across users.
- **Should `claim_statement` chunks exist at all?** PR 05 declared the type and never wrote it. The reranker pass makes them unnecessary for *this* stage, which weakens the case for building them — but it also means a candidate's claims are invisible to retrieval, so a query that matches only a claim's phrasing will never surface them in the first place.
- **Does the synthesis call earn its latency?** Deferred rather than answered — PR 09 gets to try rendering the breakdown without it first.
- **Should contradictions be shown to recruiters at all, or only to the candidate?** Showing them is transparent but consequential — a false positive could cost someone a job, and they may never know it happened.
