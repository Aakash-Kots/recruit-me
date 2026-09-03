import { SEARCH_CHUNK_CANDIDATE_LIMIT } from "@/lib/constants/search";
import { ClaimRelevanceRule, RelevanceGrade } from "@/lib/enums/eval";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Several depths rather than one. At the production limit both arms return the
// whole corpus and recall is 1.000 by construction, which is a lie that looks
// like a pass — the shallow depths are where the ANN list is actually truncated
// and the two arms have something to disagree about.
/** Depths the brute-force recall comparison is measured at. */
export const EVAL_RECALL_DEPTHS = [
  10,
  25,
  50,
  SEARCH_CHUNK_CANDIDATE_LIMIT,
] as const;

// Spans pgvector's default of 40 and the value the search shipped with, so the
// sweep can say whether raising it bought anything.
/** ef_search values the instrumented scan sweeps. */
export const EVAL_EF_SEARCH_SWEEP = [40, 100, 200, 400] as const;

// Below this an aggregate nDCG is one or two people's opinions rather than a
// measurement, and reporting it would invite comparison against a later run
// labeled properly.
/** Labeled queries required before an aggregate nDCG is reported at all. */
export const EVAL_MIN_LABELED_QUERIES = 20;

// Not yet assertable: on a corpus this small Postgres will not choose an HNSW
// scan at all, so the approximate arm is exact and the comparison says nothing.
/** Recall against brute force below which the approximate path is losing candidates. */
export const EVAL_VECTOR_RECALL_MIN = 0.95;

// 2^grade - 1, which is the standard nDCG gain. The exponential step is the
// point: an ideal match is worth materially more than three merely relevant
// ones, which is how a recruiter actually reads a result list.
/** What each relevance grade contributes to a discounted cumulative gain. */
export const RELEVANCE_GRADE_GAINS: Record<RelevanceGrade, number> = {
  [RelevanceGrade.Irrelevant]: 0,
  [RelevanceGrade.Relevant]: 1,
  [RelevanceGrade.Ideal]: 3,
};

/** Directory run records and cached parses are written to, relative to the repo root. */
export const EVAL_RUNS_DIRECTORY = "eval-runs";

// On disk rather than in Redis deliberately. The Redis intent cache has the
// wrong TTL and the wrong key for this, and it is `server-only` — a script
// importing it throws before it can spend anything.
/** File holding golden-query parses, so a re-run at a new constant re-pays nothing. */
export const EVAL_INTENT_CACHE_FILE = "intent-cache.json";

/** Forces a fresh query-understanding call for every golden query. */
export const EVAL_REFRESH_INTENTS_FLAG = "--refresh-intents";

// Spans the live 0.4 on both sides. Reranker scores were measured compressed
// into 0.198-0.523, so a sweep starting at 0.4 would only ever confirm it.
/** Absolute thresholds the fixed rule is swept over. */
export const EVAL_CLAIM_RELEVANCE_THRESHOLDS = [
  0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5,
] as const;

/** Selection sizes the top-N rule is swept over. */
export const EVAL_CLAIM_RELEVANCE_TOP_N = [1, 2, 3, 5] as const;

// Every rule the sweep reports on, so the output iterates this rather than
// hand-listing four names beside an enum that can grow without them.
/** The claim-relevance rules compared against each other. */
export const EVAL_CLAIM_RELEVANCE_RULES = [
  ClaimRelevanceRule.Fixed,
  ClaimRelevanceRule.TopN,
  ClaimRelevanceRule.LargestGap,
  ClaimRelevanceRule.MeanPlusSigma,
] as const;

// A gap rule on two scores is not a rule, it is a coin flip. Below this the
// largest-gap selection is reported as not applicable rather than as a choice.
/** Scores an assertion needs before the largest-gap rule says anything. */
export const EVAL_LARGEST_GAP_MIN_SCORES = 3;

// Recorded in every run file, so a reader deriving a re-weighted score from one
// cannot silently get the contradiction term wrong.
/** Caveats that apply to every run this harness writes. */
export const EVAL_RUN_CAVEATS = [
  "Weights are sweepable offline: every ScoreBreakdown term is weight-multiplied, so term / weight recovers the raw sub-score exactly.",
  "contradictionPenalty is capped and unweighted, so it does not re-scale with the other terms and is a separate axis in any offline sweep.",
  "Metrics reported as unlabeled, corpus_too_small, or degraded carry no number and must not be averaged into a baseline.",
];
