// Walks the stages itself rather than calling the route's orchestrator: that
// composition lives in the route for a `server-only` reason, it reaches the
// Redis intent cache this run must not touch, and it discards every intermediate
// artifact the harness exists to measure. Every function it calls is production's.
import {
  EVAL_MIN_LABELED_QUERIES,
  EVAL_RECALL_DEPTHS,
  EVAL_REFRESH_INTENTS_FLAG,
  EVAL_RUN_CAVEATS,
} from "@/lib/constants/eval";
import {
  SEARCH_CANDIDATE_LIMIT,
  SEARCH_HNSW_EF_SEARCH,
  SEARCH_RERANK_TOP_K,
} from "@/lib/constants/search";
import { EvalMetricStatus, RelevanceGrade, VectorScanMode } from "@/lib/enums/eval";
import { ScoreBreakdownTerm } from "@/lib/enums/search";
import { SearchIntentFacet } from "@/lib/enums/search-terminal";
import { computeNdcg } from "@/lib/helpers/eval/compute-ndcg";
import { computeRecallAtK } from "@/lib/helpers/eval/compute-recall-at-k";
import { computeSetF1 } from "@/lib/helpers/eval/compute-set-f1";
import { toIntentFacets } from "@/lib/helpers/eval/to-intent-facets";
import { aggregateChunksToCandidates } from "@/lib/helpers/search/aggregate-chunks-to-candidates";
import { fuseByReciprocalRank } from "@/lib/helpers/search/fuse-by-reciprocal-rank";
import type { GoldenIntentCache, GoldenQuery, SearchIntent } from "@/lib/schemas";
import type {
  EvalAggregate,
  EvalMetricOutcome,
  GoldenQueryOutcome,
  VectorRecallOutcome,
} from "@/lib/types/eval";
import type { SearchResult } from "@/lib/types/search";
import { embedQuery } from "@/server/ai/voyage";
import { readCorpusSnapshot } from "@/server/services/eval/read-corpus-snapshot";
import { runInstrumentedVectorScan } from "@/server/services/eval/run-instrumented-vector-scan";
import {
  buildHardFilters,
  runFullTextRetrieval,
  runVectorRetrieval,
} from "@/server/services/search/helpers";
import { rerankCandidates } from "@/server/services/search/rerank-candidates";
import { retrieveCandidates } from "@/server/services/search/retrieve-candidates";
import { scoreCandidates } from "@/server/services/search/score-candidates";
import { understandQuery } from "@/server/services/search/understand-query";
import {
  loadGoldenQueries,
  readGoldenIntents,
  writeGoldenIntents,
} from "./load-golden-queries";
import { buildConstantsSnapshot, writeEvalRun } from "./write-eval-run";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Only the facet buildHardFilters actually derives a clause from. The other two
// parse and then do nothing, because candidate_profile.years_experience and
// .location have no writer yet.
const APPLIED_FACETS = [SearchIntentFacet.Language] as const;

const PARSED_FACETS = [
  SearchIntentFacet.Language,
  SearchIntentFacet.Location,
  SearchIntentFacet.MinYears,
] as const;

const UNAPPLIED_FACETS = [
  SearchIntentFacet.Location,
  SearchIntentFacet.MinYears,
] as const;

const SCORE_BREAKDOWN_TERMS = [
  ScoreBreakdownTerm.Relevance,
  ScoreBreakdownTerm.Evidence,
  ScoreBreakdownTerm.Recency,
  ScoreBreakdownTerm.Depth,
  ScoreBreakdownTerm.ContradictionPenalty,
] as const;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A metric that was measured, carrying the sample it was measured over. */
function measured(value: number, sampleSize: number): EvalMetricOutcome {
  return { status: EvalMetricStatus.Measured, value, sampleSize };
}

/** A metric that was not measured, carrying why. */
function unmeasured(
  status: Exclude<EvalMetricStatus, EvalMetricStatus.Measured>,
  reason: string,
): EvalMetricOutcome {
  return { status, reason };
}

/** Grades by candidate, or null when this query was never labeled. */
function toGradesById(
  goldenQuery: GoldenQuery,
): ReadonlyMap<string, RelevanceGrade> | null {
  if (goldenQuery.labels === null) return null;

  return new Map(
    goldenQuery.labels.map((label) => [label.candidateProfileId, label.grade]),
  );
}

// Every label-dependent metric funnels through here, so there is exactly one
// place that decides whether a number may be computed at all.
/** Score a ranking, or name the reason it cannot be scored. */
function toNdcgOutcome(
  rankedIds: string[],
  gradesById: ReadonlyMap<string, RelevanceGrade> | null,
  candidateProfileCount: number,
): EvalMetricOutcome {
  if (gradesById === null) {
    return unmeasured(
      EvalMetricStatus.Unlabeled,
      "no human judgements exist for this query",
    );
  }

  // Every candidate fits inside the window, so ranking is trivially complete and
  // an nDCG here measures nothing about ordering.
  if (candidateProfileCount <= SEARCH_RERANK_TOP_K) {
    return unmeasured(
      EvalMetricStatus.CorpusTooSmall,
      `${candidateProfileCount} searchable candidates fit inside a top-${SEARCH_RERANK_TOP_K} window`,
    );
  }

  return measured(
    computeNdcg(rankedIds, gradesById, SEARCH_RERANK_TOP_K),
    rankedIds.length,
  );
}

/** Mean of the outcomes that carried a number, or a named reason there were none. */
function toMeanOutcome(
  outcomes: EvalMetricOutcome[],
  emptyStatus: Exclude<EvalMetricStatus, EvalMetricStatus.Measured>,
  emptyReason: string,
): EvalMetricOutcome {
  const values = outcomes.flatMap((outcome) =>
    outcome.status === EvalMetricStatus.Measured ? [outcome.value] : [],
  );

  if (values.length === 0) return unmeasured(emptyStatus, emptyReason);

  return measured(
    values.reduce((total, value) => total + value, 0) / values.length,
    values.length,
  );
}

// Each term is already weight-multiplied, so this reads as "which term decided
// the ranking". Against the sum of absolute values, because the contradiction
// penalty is negative and a signed denominator would make shares meaningless.
/** Mean share of the final score each weighted term contributed. */
function toTermShares(
  results: SearchResult[],
): Record<ScoreBreakdownTerm, EvalMetricOutcome> {
  const shares = new Map<ScoreBreakdownTerm, number[]>(
    SCORE_BREAKDOWN_TERMS.map((term) => [term, []]),
  );

  for (const result of results) {
    const magnitude = SCORE_BREAKDOWN_TERMS.reduce(
      (total, term) => total + Math.abs(result.scoreBreakdown[term]),
      0,
    );
    if (magnitude === 0) continue;

    for (const term of SCORE_BREAKDOWN_TERMS) {
      shares.get(term)?.push(result.scoreBreakdown[term] / magnitude);
    }
  }

  const entries = SCORE_BREAKDOWN_TERMS.map((term) => {
    const values = shares.get(term) ?? [];
    return [
      term,
      values.length === 0
        ? unmeasured(
            EvalMetricStatus.CorpusTooSmall,
            "no scored candidates to take a share of",
          )
        : measured(
            values.reduce((total, value) => total + value, 0) / values.length,
            values.length,
          ),
    ] as const;
  });

  return Object.fromEntries(entries) as Record<
    ScoreBreakdownTerm,
    EvalMetricOutcome
  >;
}

/** Print one metric as a number, or as the status word standing in for one. */
function formatOutcome(outcome: EvalMetricOutcome): string {
  return outcome.status === EvalMetricStatus.Measured
    ? outcome.value.toFixed(3)
    : `${outcome.status} (${outcome.reason})`;
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const startedAt = new Date().toISOString();
const isRefreshingIntents = process.argv.includes(EVAL_REFRESH_INTENTS_FLAG);

const corpus = await readCorpusSnapshot();
const goldenQueries = await loadGoldenQueries();
const cachedIntents = isRefreshingIntents ? {} : await readGoldenIntents();

console.log("");
console.log(
  `Corpus ${corpus.fingerprint} — ${corpus.eligibleChunkCount} eligible chunk(s) across ${corpus.candidateProfileCount} searchable candidate(s).`,
);
console.log(
  `${goldenQueries.length} golden quer(ies); ${Object.keys(cachedIntents).length} parse(s) already cached${isRefreshingIntents ? " (ignored: --refresh-intents)" : ""}.`,
);

const intentCache: GoldenIntentCache = { ...cachedIntents };
const outcomes: GoldenQueryOutcome[] = [];

for (const goldenQuery of goldenQueries) {
  console.log("");
  console.log(`${goldenQuery.id} — "${goldenQuery.query}"`);

  // Stage 0. The disk cache exists so that re-running at a different ef_search
  // cannot smear a paid, non-deterministic parse difference into stage 1.
  const cached = intentCache[goldenQuery.id];
  const intent: SearchIntent =
    cached ?? (await understandQuery({ rawQuery: goldenQuery.query }));
  intentCache[goldenQuery.id] = intent;

  const filterExtraction = {
    applied: measured(
      computeSetF1(
        toIntentFacets(intent, APPLIED_FACETS),
        toIntentFacets(goldenQuery.expectedIntent, APPLIED_FACETS),
      ),
      APPLIED_FACETS.length,
    ),
    parsed: measured(
      computeSetF1(
        toIntentFacets(intent, PARSED_FACETS),
        toIntentFacets(goldenQuery.expectedIntent, PARSED_FACETS),
      ),
      PARSED_FACETS.length,
    ),
    unappliedFacets: [...UNAPPLIED_FACETS],
  };

  const filters = buildHardFilters(intent);
  const queryEmbedding = await embedQuery({ text: intent.semanticQuery });

  // Stage 1. The headline production number comes from the real
  // runVectorRetrieval; the instrumented scans exist only to establish the exact
  // truth set the approximate path is compared against.
  const [vectorChunks, fullTextChunks] = await Promise.all([
    runVectorRetrieval({ queryEmbedding, filters }),
    runFullTextRetrieval({ semanticQuery: intent.semanticQuery, filters }),
  ]);

  const vectorRecall: VectorRecallOutcome[] = [];
  for (const depth of EVAL_RECALL_DEPTHS) {
    const exact = await runInstrumentedVectorScan({
      mode: VectorScanMode.Exact,
      queryEmbedding,
      filters,
      depth,
    });
    const approximate = await runInstrumentedVectorScan({
      mode: VectorScanMode.Approximate,
      queryEmbedding,
      filters,
      depth,
      efSearch: SEARCH_HNSW_EF_SEARCH,
    });

    vectorRecall.push({
      depth,
      efSearch: SEARCH_HNSW_EF_SEARCH,
      exactHitCount: exact.chunkIds.length,
      isIndexScanUsed: approximate.isIndexScanUsed,
      recall:
        exact.chunkIds.length < depth
          ? unmeasured(
              EvalMetricStatus.CorpusTooSmall,
              `only ${exact.chunkIds.length} eligible chunks at depth ${depth}`,
            )
          : !approximate.isIndexScanUsed
            ? unmeasured(
                EvalMetricStatus.Degraded,
                "the approximate arm did not scan the HNSW index",
              )
            : measured(
                computeRecallAtK(approximate.chunkIds, exact.chunkIds, depth),
                depth,
              ),
    });
  }

  // Stage 2. Preservation recall needs no labels and is exactly the question a
  // fusion bug answers loudest: did fusion keep what either raw path found?
  const rawCandidateIds = [
    ...new Set(
      [...vectorChunks, ...fullTextChunks].map(
        (chunk) => chunk.candidateProfileId,
      ),
    ),
  ];
  const locallyFused = aggregateChunksToCandidates(
    fuseByReciprocalRank([vectorChunks, fullTextChunks]),
  ).slice(0, SEARCH_CANDIDATE_LIMIT);
  const locallyFusedIds = locallyFused.map(
    (candidate) => candidate.candidateProfileId,
  );

  const fusedChunkIds = new Set(
    locallyFused.flatMap((candidate) =>
      candidate.matchedChunks.map((chunk) => chunk.id),
    ),
  );
  const fullTextChunkIds = new Set(fullTextChunks.map((chunk) => chunk.id));
  const fullTextContribution = [...fusedChunkIds].filter((id) =>
    fullTextChunkIds.has(id),
  ).length;

  const gradesById = toGradesById(goldenQuery);

  // The real thing, which re-runs both retrieval paths internally. The duplicated
  // query pair buys a drift detector between the harness and production.
  const retrieval = await retrieveCandidates({ intent, queryEmbedding });
  const retrievedIds = retrieval.candidates.map(
    (candidate) => candidate.candidateProfileId,
  );

  const driftReason =
    JSON.stringify(locallyFusedIds) === JSON.stringify(retrievedIds)
      ? null
      : `locally fused ${locallyFusedIds.length} candidate(s) but retrieveCandidates returned ${retrievedIds.length}`;

  const fusion = {
    preservationRecall: measured(
      computeRecallAtK(locallyFusedIds, rawCandidateIds, SEARCH_CANDIDATE_LIMIT),
      rawCandidateIds.length,
    ),
    labelRecall:
      gradesById === null
        ? unmeasured(
            EvalMetricStatus.Unlabeled,
            "no human judgements exist for this query",
          )
        : measured(
            computeRecallAtK(
              locallyFusedIds,
              [...gradesById.keys()],
              SEARCH_CANDIDATE_LIMIT,
            ),
            gradesById.size,
          ),
    vectorHitCount: vectorChunks.length,
    fullTextHitCount: fullTextChunks.length,
    fullTextShare:
      fusedChunkIds.size === 0
        ? unmeasured(
            EvalMetricStatus.CorpusTooSmall,
            "fusion produced no chunks to take a share of",
          )
        : measured(fullTextContribution / fusedChunkIds.size, fusedChunkIds.size),
  };

  // Stages 3 and 4.
  const reranked = await rerankCandidates({
    candidates: retrieval.candidates,
    semanticQuery: intent.semanticQuery,
  });
  const results = await scoreCandidates({
    candidates: reranked.candidates,
    intent,
  });

  // A search that silently degraded to recall order looks identical to a healthy
  // one, and averaging it into a baseline poisons every later comparison.
  const degradedReason = reranked.isRerankApplied
    ? null
    : "the reranker was unreachable and recall order was kept";

  const rerankNdcg =
    degradedReason !== null
      ? unmeasured(EvalMetricStatus.Degraded, degradedReason)
      : toNdcgOutcome(
          reranked.candidates.map((candidate) => candidate.candidateProfileId),
          gradesById,
          corpus.candidateProfileCount,
        );

  const scoreNdcg =
    degradedReason !== null
      ? unmeasured(EvalMetricStatus.Degraded, degradedReason)
      : toNdcgOutcome(
          results.map((result) => result.candidateProfileId),
          gradesById,
          corpus.candidateProfileCount,
        );

  outcomes.push({
    queryId: goldenQuery.id,
    query: goldenQuery.query,
    labeledCandidateCount: gradesById === null ? null : gradesById.size,
    filterExtraction,
    vectorRecall,
    fusion,
    ranking: {
      rerankNdcg,
      scoreNdcg,
      // The headline. nDCG after scoring cannot on its own separate "evidence
      // weighting helped" from "the reranker was already good"; this can.
      scoreNdcgDelta:
        rerankNdcg.status === EvalMetricStatus.Measured &&
        scoreNdcg.status === EvalMetricStatus.Measured
          ? measured(scoreNdcg.value - rerankNdcg.value, results.length)
          : unmeasured(
              EvalMetricStatus.Unlabeled,
              "a delta needs both stages measured",
            ),
      termShares: toTermShares(results),
      isRerankApplied: reranked.isRerankApplied,
    },
    returnedCandidateProfileIds: results.map(
      (result) => result.candidateProfileId,
    ),
    driftReason,
  });

  console.log(
    `  applied filter F1  ${formatOutcome(filterExtraction.applied)}   parsed  ${formatOutcome(filterExtraction.parsed)}`,
  );
  console.log(
    `  fusion preservation  ${formatOutcome(fusion.preservationRecall)}   vector ${vectorChunks.length} / fts ${fullTextChunks.length}`,
  );
  console.log(`  rerank nDCG  ${formatOutcome(rerankNdcg)}`);
  console.log(`  score nDCG   ${formatOutcome(scoreNdcg)}`);
  console.log(
    `  returned  ${results.length === 0 ? "nobody" : `${results.length} candidate(s)`}`,
  );
  if (driftReason !== null) {
    console.log(`  DRIFT  ${driftReason}`);
  }
}

await writeGoldenIntents(intentCache);

// Degraded queries are named rather than counted, so the exclusion is auditable
// against the run file rather than taken on trust.
const excludedQueryIds = outcomes
  .filter((outcome) => !outcome.ranking.isRerankApplied)
  .map((outcome) => outcome.queryId);

const labeledQueryCount = outcomes.filter(
  (outcome) => outcome.labeledCandidateCount !== null,
).length;

const eligible = outcomes.filter(
  (outcome) => outcome.ranking.isRerankApplied,
);

const unlabeledReason = `${labeledQueryCount} labeled quer(ies), fewer than the ${EVAL_MIN_LABELED_QUERIES} an aggregate needs`;
const isAggregateLabeled = labeledQueryCount >= EVAL_MIN_LABELED_QUERIES;

const aggregate: EvalAggregate = {
  queryCount: outcomes.length,
  labeledQueryCount,
  excludedQueryIds,
  appliedFilterF1: toMeanOutcome(
    outcomes.map((outcome) => outcome.filterExtraction.applied),
    EvalMetricStatus.Degraded,
    "no query produced an applied filter F1",
  ),
  fusionPreservationRecall: toMeanOutcome(
    outcomes.map((outcome) => outcome.fusion.preservationRecall),
    EvalMetricStatus.CorpusTooSmall,
    "no query recalled anything to preserve",
  ),
  rerankNdcg: isAggregateLabeled
    ? toMeanOutcome(
        eligible.map((outcome) => outcome.ranking.rerankNdcg),
        EvalMetricStatus.Unlabeled,
        unlabeledReason,
      )
    : unmeasured(EvalMetricStatus.Unlabeled, unlabeledReason),
  scoreNdcg: isAggregateLabeled
    ? toMeanOutcome(
        eligible.map((outcome) => outcome.ranking.scoreNdcg),
        EvalMetricStatus.Unlabeled,
        unlabeledReason,
      )
    : unmeasured(EvalMetricStatus.Unlabeled, unlabeledReason),
  scoreNdcgDelta: isAggregateLabeled
    ? toMeanOutcome(
        eligible.map((outcome) => outcome.ranking.scoreNdcgDelta),
        EvalMetricStatus.Unlabeled,
        unlabeledReason,
      )
    : unmeasured(EvalMetricStatus.Unlabeled, unlabeledReason),
};

const path = await writeEvalRun({
  startedAt,
  corpus,
  constants: buildConstantsSnapshot(),
  queries: outcomes,
  aggregate,
  caveats: EVAL_RUN_CAVEATS,
});

console.log("");
console.log("========================================");
console.log(`  ${outcomes.length} queries, ${labeledQueryCount} labeled`);
console.log("========================================");
console.log(`  applied filter F1     ${formatOutcome(aggregate.appliedFilterF1)}`);
console.log(
  `  fusion preservation   ${formatOutcome(aggregate.fusionPreservationRecall)}`,
);
console.log(`  rerank nDCG           ${formatOutcome(aggregate.rerankNdcg)}`);
console.log(`  score nDCG            ${formatOutcome(aggregate.scoreNdcg)}`);
console.log(`  score nDCG delta      ${formatOutcome(aggregate.scoreNdcgDelta)}`);
if (excludedQueryIds.length > 0) {
  console.log(
    `  excluded (degraded)   ${excludedQueryIds.length}: ${excludedQueryIds.join(", ")}`,
  );
}
console.log("");
console.log(`Run written to ${path}`);

export {};
