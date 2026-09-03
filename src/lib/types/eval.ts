import type { ClaimRelevanceRule, EvalMetricStatus } from "@/lib/enums/eval";
import type { ScoreBreakdownTerm } from "@/lib/enums/search";
import type { SearchIntentFacet } from "@/lib/enums/search-terminal";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The load-bearing type in the harness. "No number" is a value the compiler
// forces every caller to handle, so there is no path that quietly prints a zero
// where a measurement belongs.
/** A metric that is either a number or a named reason there is no number. */
export type EvalMetricOutcome =
  | { status: EvalMetricStatus.Measured; value: number; sampleSize: number }
  | {
      status: Exclude<EvalMetricStatus, EvalMetricStatus.Measured>;
      reason: string;
    };

/** The fixed corpus a run was measured against, and how to tell it apart from another. */
export type CorpusSnapshot = {
  // md5 over the eligible chunk ids. Labels authored against one corpus mean
  // nothing against another, and this is what makes that detectable.
  /** Fingerprint of the eligible chunk set, in id order. */
  fingerprint: string;
  /** Chunks passing every filter both retrieval paths share. */
  eligibleChunkCount: number;
  /** Distinct searchable people those chunks belong to. */
  candidateProfileCount: number;
  embeddingVersion: number;
};

/** One arm of the brute-force comparison, at one depth. */
export type InstrumentedVectorScanResult = {
  /** Chunk ids in rank order, which is the whole output — nothing else is compared. */
  chunkIds: string[];
  // Read from EXPLAIN inside the same transaction as the scan. Without it,
  // "recall@10 = 1.000" cannot be distinguished from a sequential scan agreeing
  // with a sequential scan.
  /** Whether the plan actually used the HNSW index. */
  isIndexScanUsed: boolean;
};

/** Recall of the approximate path against the exact truth set, at one depth. */
export type VectorRecallOutcome = {
  depth: number;
  efSearch: number;
  recall: EvalMetricOutcome;
  isIndexScanUsed: boolean;
  /** Rows the exact arm returned, which is what CorpusTooSmall is decided against. */
  exactHitCount: number;
};

/** What query understanding read, against what the query was authored to mean. */
export type FilterExtractionOutcome = {
  // Split in two because only one half currently does anything: buildHardFilters
  // derives one clause, on languages. Reporting a single number would credit the
  // parser for filters that never run, or blame it for a schema gap.
  /** F1 over the facets retrieval actually filters on. */
  applied: EvalMetricOutcome;
  /** F1 over every facet the model was asked to extract. */
  parsed: EvalMetricOutcome;
  /** Facets the parse produced that no filter consumes, named rather than counted. */
  unappliedFacets: SearchIntentFacet[];
};

/** Whether fusion kept what the two paths handed it. */
export type FusionOutcome = {
  // Needs no labels, and it is the question a fusion bug answers loudest:
  // candidates surviving into the fused window as a share of those either raw
  // path found.
  /** Share of raw-path candidates that survived fusion. */
  preservationRecall: EvalMetricOutcome;
  /** Share of relevant candidates that survived fusion. */
  labelRecall: EvalMetricOutcome;
  vectorHitCount: number;
  fullTextHitCount: number;
  /** Share of the fused window the sparse path contributed. */
  fullTextShare: EvalMetricOutcome;
};

/** What reranking and scoring did to the ordering. */
export type RankingOutcome = {
  rerankNdcg: EvalMetricOutcome;
  scoreNdcg: EvalMetricOutcome;
  // The headline. nDCG after scoring cannot on its own separate "evidence
  // weighting helped" from "the reranker was already good"; the difference can.
  /** Scoring's nDCG minus reranking's. */
  scoreNdcgDelta: EvalMetricOutcome;
  /** Mean share of the final score each weighted term contributed. */
  termShares: Record<ScoreBreakdownTerm, EvalMetricOutcome>;
  // False when the reranker was unreachable and recall order was kept. A
  // degraded run averaged into a baseline poisons every later comparison.
  isRerankApplied: boolean;
};

/** Everything one golden query produced, stage by stage. */
export type GoldenQueryOutcome = {
  queryId: string;
  query: string;
  /** Null when the query was never labeled, which is different from labeled empty. */
  labeledCandidateCount: number | null;
  filterExtraction: FilterExtractionOutcome;
  vectorRecall: VectorRecallOutcome[];
  fusion: FusionOutcome;
  ranking: RankingOutcome;
  /** People the run actually returned, in final order. */
  returnedCandidateProfileIds: string[];
  // Set when locally-fused ids disagree with retrieveCandidates. A free drift
  // detector between the harness and the thing it measures.
  /** Named reason the harness and production diverged, or null when they agreed. */
  driftReason: string | null;
};

// Pinned by importing every constant rather than by restating them, so a run
// file cannot describe a configuration that never ran.
/** Every tunable the pipeline read during one run. */
export type EvalConstantsSnapshot = Record<string, number | string>;

/** One recorded run, complete enough to diff another against. */
export type EvalRunRecord = {
  /** Stamped by the caller, since a run is not reproducible enough to derive it. */
  startedAt: string;
  corpus: CorpusSnapshot;
  constants: EvalConstantsSnapshot;
  queries: GoldenQueryOutcome[];
  aggregate: EvalAggregate;
  // contradictionPenalty is capped and unweighted, so it does not re-scale with
  // the other terms and an offline weight sweep must treat it as its own axis.
  /** Caveats a reader of this file needs before trusting a derived number. */
  caveats: string[];
};

/** The run's numbers across every query that was eligible to contribute one. */
export type EvalAggregate = {
  queryCount: number;
  labeledQueryCount: number;
  /** Queries excluded because a stage degraded, named so the count is auditable. */
  excludedQueryIds: string[];
  appliedFilterF1: EvalMetricOutcome;
  fusionPreservationRecall: EvalMetricOutcome;
  rerankNdcg: EvalMetricOutcome;
  scoreNdcg: EvalMetricOutcome;
  scoreNdcgDelta: EvalMetricOutcome;
};

/** How one metric moved between two runs. */
export type EvalMetricDelta = {
  label: string;
  before: EvalMetricOutcome;
  after: EvalMetricOutcome;
  /** Null when either side was not measured, so a delta would be invented. */
  delta: number | null;
};

/** Two ranked lists compared without reference to any label. */
export type RankedListDiff = {
  addedIds: string[];
  removedIds: string[];
  /** Ids in both lists whose position changed, and by how much. */
  movedIds: { id: string; positionDelta: number }[];
  /** Share of the shorter list the two have in common. */
  overlap: number;
};

/** The shape of one assertion's scores, which is what an absolute cut assumes. */
export type ScoreDistributionSummary = {
  count: number;
  min: number;
  max: number;
  mean: number;
  standardDeviation: number;
  /** Largest step between consecutive sorted scores — where a relative rule cuts. */
  largestGap: number;
  /** Score just above the largest gap, or null when there were too few scores. */
  largestGapThreshold: number | null;
};

/** What one selection rule chose for one assertion. */
export type ClaimRelevanceRuleOutcome = {
  rule: ClaimRelevanceRule;
  /** Names the parameter this variant ran at, since a rule can be swept. */
  variant: string;
  selectedClaimIds: string[];
  // Invisible from outside: when nothing is selected, loadClaimVerdicts falls
  // back to subject matching and the evidence term stops varying.
  /** True when the rule selected nothing, so the evidence term would go quiet. */
  isEmptySelection: boolean;
};

/** One assertion swept against every rule, and the worksheet row it produces. */
export type ClaimRelevanceSweepRow = {
  assertion: string;
  /** Source golden query, so a surprising row can be traced back. */
  queryId: string;
  distribution: ScoreDistributionSummary;
  outcomes: ClaimRelevanceRuleOutcome[];
  /** Filled in by a human to turn this file into precision and recall per rule. */
  isRelevantByClaimId: Record<string, boolean> | null;
};
