// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Shapes rather than topics: the set exists to cover the ways a query can break
// the pipeline, and two queries about Rust that stress the same path measure the
// same thing twice.
/** What a golden query is testing about the pipeline. */
export enum GoldenQueryShape {
  /** A named technology, testing the sparse path and alias normalization. */
  Literal = "literal",
  /** Prose with no matchable literal, testing the dense path alone. */
  Semantic = "semantic",
  /** Asks for evidence rather than mention — the thing this product claims. */
  VerificationDependent = "verification_dependent",
  /** Carries filters, testing what query understanding extracts and applies. */
  Constrained = "constrained",
  /** A term most of the corpus lists, testing precision rather than recall. */
  Adversarial = "adversarial",
  /** Nothing in the corpus answers it; the honest result is zero results. */
  EmptyByDesign = "empty_by_design",
}

// Three grades rather than binary: nDCG needs graded judgements, and "relevant
// but not the person you want" is most of the interesting middle.
/** How relevant one candidate is to one golden query.  */
export enum RelevanceGrade {
  Irrelevant = "irrelevant",
  Relevant = "relevant",
  Ideal = "ideal",
}

// The whole point of the union this keys: at a 22-chunk corpus most metrics
// cannot honestly be computed, and a zero printed where a number belongs reads
// as a result rather than as an absence.
/** Whether a metric is a number, and if not, why not. */
export enum EvalMetricStatus {
  Measured = "measured",
  /** No human judgements for this query, so nothing label-dependent can be scored. */
  Unlabeled = "unlabeled",
  /** The corpus is smaller than the depth asked about, so the answer is trivial. */
  CorpusTooSmall = "corpus_too_small",
  /** A stage did not run as designed, so its number would describe something else. */
  Degraded = "degraded",
}

// The two arms of the recall check. They differ only in the GUCs set before an
// otherwise byte-identical select, which is what makes the comparison mean
// anything at all.
/** Which planner path a vector scan was forced down. */
export enum VectorScanMode {
  /** Index scans disabled, so the result is the exact nearest-neighbour truth set. */
  Exact = "exact",
  /** The approximate path production actually runs, at a given ef_search. */
  Approximate = "approximate",
}

// Named so the sweep's output says which rule it is describing. Fixed is the
// live behaviour; the other three are relative, needing no calibrated scale.
/** How a claim-relevance sweep decides which stored claims count as relevant. */
export enum ClaimRelevanceRule {
  /** An absolute cut, which is what SEARCH_CLAIM_RELEVANCE_MIN_SCORE applies today. */
  Fixed = "fixed",
  /** The best N by score, regardless of what those scores are. */
  TopN = "top_n",
  /** Cut at the largest consecutive gap, which needs no calibrated scale. */
  LargestGap = "largest_gap",
  /** Cut at the mean plus one standard deviation of this assertion's scores. */
  MeanPlusSigma = "mean_plus_sigma",
}
