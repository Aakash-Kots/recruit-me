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

Verified constraints: `rerank-2.5` and `rerank-2.5-lite` accept **32,000 tokens** of context and a maximum of **1,000 documents** per request. With ~50 candidates we are comfortably inside both, but the document budget is worth respecting — `buildRerankDocument` should assemble the candidate's top matching chunks, not their entire profile.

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
    eq(claimEvidence.evidenceVersion, ACTIVE_EVIDENCE_VERSION),
  ));
```

Relevance matching between a recruiter's `claimsToVerify` and a candidate's stored claims uses `normalizedSubject` (exact, cheap) plus embedding similarity over `claim_statement` chunks (fuzzy, for intent like "production experience" that names no specific subject).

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

Scale evidence score by confidence, and normalize by the number of *relevant, verifiable* claims — never by total claims. A candidate with one strongly corroborated relevant claim should not be penalized for having ten unrelated unverifiable ones.

### Contradiction penalty

Deliberately conservative. `Contradicted` requires positive conflicting evidence (PR 06, rule 3), but the gathering logic is imperfect and a false `Contradicted` does real harm to a real person's job search.

Cap the total penalty so no candidate is buried by a single contradiction, and log every application of it for the false-positive review in PR 10.

### Recency and depth

**Recency** — exponential decay on the candidate's most recent relevant activity. A recruiter searching for Rust cares more about someone writing Rust now than in 2018. Decay on *relevant* activity, not overall activity, or a prolific JavaScript developer looks "recent" for a Rust query.

**Depth** — sustained contribution over time versus a burst. Twelve months of steady commits to one project is stronger evidence than the same commit count in a single weekend. This is also the term that absorbs PR 02's per-repo cap: contribution to any one repository saturates, so a single megarepo cannot carry a profile.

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

Two requirements on how this renders (detailed in PR 09):

**The unverified case must render as prominently as the verified one.** "We could not verify this from public data" is not an error state and must not look like one. Hiding it would let recruiters read absence of a badge as absence of skill — which reintroduces the exact bias the scoring model was built to avoid.

**Citations must be real and clickable.** `citedEvidence` carries repository and commit IDs from PR 06's stored verdicts. A recruiter should be able to click through to the actual commit. Verdicts that cite nothing are rejected at validation, so this is always populatable.

An optional final synthesis call can turn the breakdown into a sentence — *"Strong Go and distributed-systems signal from three years of sustained work on `acme/gateway`; leadership claims could not be verified from public data."* Use `MODEL_RESULT_SYNTHESIS` with `reasoning: { effort: "low" }`; it is summarizing data already computed, not making judgements. It must be grounded strictly in the breakdown, and it must never introduce a claim the structured data does not support.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/ai/voyage.ts` | `rerankDocuments` |
| `src/server/services/search/rerank-candidates.ts` | **new** |
| `src/server/services/search/load-claim-verdicts.ts` | **new** |
| `src/server/services/search/score-candidates.ts` | **new** |
| `src/lib/helpers/search/compute-composite-score.ts` | **new** — pure |
| `src/lib/types/search.ts` | `SearchResult`, `ScoreBreakdown`, `CitedEvidence` |
| `src/lib/constants/search.ts` | weights, `VERDICT_WEIGHTS`, decay constants, `RERANK_TOP_K` |

Scoring is a pure function of a candidate's already-fetched signals, so it lives in `src/lib/helpers/search/` and is unit-testable with no database — which matters, because these are the numbers most likely to be tuned and most likely to be broken by tuning.

---

## Key decisions

**Cross-encoder before any LLM call.** Largest cost lever in the query path.

**`Unsupported` scores exactly zero.** The fairness constraint, expressed in code.

**Contradiction is a separate, capped term.** Independently tunable and disableable.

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

1. Confirm reranking measurably reorders results versus fusion order — if it does not, either the reranker or the document construction is broken.
2. Two candidates with identical relevance, one with corroborated claims: confirm the corroborated one ranks higher.
3. Two candidates with identical relevance, one `Unsupported` and one with no claims at all: confirm they score **identically** on the evidence term. This is the fairness regression test and it should never be removed.
4. Confirm a `Contradicted` verdict lowers rank but does not bury an otherwise excellent candidate.
5. Confirm `scoreBreakdown` terms sum to `finalScore`.
6. Confirm every `citedEvidence` ID resolves to a real row.
7. Confirm the synthesis sentence never asserts anything absent from the breakdown — spot-check for hallucinated praise.
8. Confirm a candidate whose activity is 6 years old ranks below an equivalent candidate active this year.
9. Confirm a single megarepo cannot carry a profile — the depth term saturates.

---

## Open questions

- **What are the actual weight values?** They need tuning against the golden set in PR 10. Ship reasonable defaults, document that they are provisional, and resist treating them as settled.
- **Should recruiters tune weights themselves?** Some will want to weight evidence heavily, others recency. Powerful, but a sliders UI invites incoherent configurations and makes results irreproducible across users.
- **How is "relevant to this query" decided for claims?** Exact `normalizedSubject` plus embedding similarity is a starting point; the fuzzy half needs a threshold that has not been measured.
- **Does the synthesis call earn its latency?** It is the last thing before results render. If the structured breakdown renders well on its own (PR 09), this may be removable.
- **Should contradictions be shown to recruiters at all, or only to the candidate?** Showing them is transparent but consequential — a false positive could cost someone a job, and they may never know it happened.
