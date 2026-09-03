// Recall against a brute-force exact scan is the only way to detect ANN
// under-return, which is otherwise completely silent: the filtered-HNSW problem
// does not error, it just quietly returns less.
import {
  EVAL_EF_SEARCH_SWEEP,
  EVAL_RECALL_DEPTHS,
  EVAL_VECTOR_RECALL_MIN,
} from "@/lib/constants/eval";
import { EvalMetricStatus, VectorScanMode } from "@/lib/enums/eval";
import { computeRecallAtK } from "@/lib/helpers/eval/compute-recall-at-k";
import type { SearchIntent } from "@/lib/schemas";
import type { EvalMetricOutcome } from "@/lib/types/eval";
import { embedQuery } from "@/server/ai/voyage";
import { readCorpusSnapshot } from "@/server/services/eval/read-corpus-snapshot";
import { runInstrumentedVectorScan } from "@/server/services/eval/run-instrumented-vector-scan";
import { buildHardFilters } from "@/server/services/search/helpers";
import { loadGoldenQueries } from "./load-golden-queries";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RollupKey = { depth: number; efSearch: number };

type Rollup = RollupKey & {
  measuredRecalls: number[];
  degradedCount: number;
  corpusTooSmallCount: number;
  indexScanCount: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Decide whether one comparison produced a number, and name the reason when it did not. */
function toRecallOutcome(
  recall: number,
  exactHitCount: number,
  depth: number,
  isIndexScanUsed: boolean,
): EvalMetricOutcome {
  // The exact arm returned fewer rows than the depth asked about, so both arms
  // hold the entire eligible set and recall is 1.000 by construction. This is
  // the lie the doc warns about, and naming it is the whole point.
  if (exactHitCount < depth) {
    return {
      status: EvalMetricStatus.CorpusTooSmall,
      reason: `only ${exactHitCount} eligible chunks at depth ${depth}, so both arms return everything`,
    };
  }

  // Postgres will not choose an HNSW scan on a small table, so the "approximate"
  // arm was a sequential scan and this compares an exact scan to an exact scan.
  if (!isIndexScanUsed) {
    return {
      status: EvalMetricStatus.Degraded,
      reason: "the approximate arm did not scan the HNSW index",
    };
  }

  return { status: EvalMetricStatus.Measured, value: recall, sampleSize: depth };
}

/** Mean of the recalls that were actually measured, or null when none were. */
function toMeanRecall(recalls: number[]): number | null {
  if (recalls.length === 0) return null;
  return recalls.reduce((total, recall) => total + recall, 0) / recalls.length;
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const corpus = await readCorpusSnapshot();
const goldenQueries = await loadGoldenQueries();

console.log("");
console.log(
  `Corpus ${corpus.fingerprint} — ${corpus.eligibleChunkCount} eligible chunk(s) across ${corpus.candidateProfileCount} searchable candidate(s), embedding version ${corpus.embeddingVersion}.`,
);

if (corpus.eligibleChunkCount === 0) {
  console.log("");
  console.log(
    "Nothing is embedded and searchable, so there is no scan to instrument. Ingest and embed a corpus first.",
  );
  process.exit(0);
}

const scanCount =
  goldenQueries.length *
  EVAL_RECALL_DEPTHS.length *
  (1 + EVAL_EF_SEARCH_SWEEP.length);
console.log(
  `Running ${scanCount} scans over ${goldenQueries.length} queries × ${EVAL_RECALL_DEPTHS.length} depths × ${EVAL_EF_SEARCH_SWEEP.length} ef_search values, plus one exact arm each.`,
);

const rollups = new Map<string, Rollup>();

for (const goldenQuery of goldenQueries) {
  // The authored intent, not a parsed one. Recall is a property of the index
  // rather than of the query parse, and paying for 40 completions to measure it
  // would buy nothing but a source of run-to-run variance.
  const intent: SearchIntent = {
    ...goldenQuery.expectedIntent,
    semanticQuery: goldenQuery.query,
    softSignals: [],
  };
  const filters = buildHardFilters(intent);
  const queryEmbedding = await embedQuery({ text: goldenQuery.query });

  for (const depth of EVAL_RECALL_DEPTHS) {
    // Awaited sequentially throughout, so SET LOCAL never leaks onto a pooled
    // backend between two arms that are meant to differ only by one GUC.
    const exact = await runInstrumentedVectorScan({
      mode: VectorScanMode.Exact,
      queryEmbedding,
      filters,
      depth,
    });

    for (const efSearch of EVAL_EF_SEARCH_SWEEP) {
      const approximate = await runInstrumentedVectorScan({
        mode: VectorScanMode.Approximate,
        queryEmbedding,
        filters,
        depth,
        efSearch,
      });

      const outcome = toRecallOutcome(
        computeRecallAtK(approximate.chunkIds, exact.chunkIds, depth),
        exact.chunkIds.length,
        depth,
        approximate.isIndexScanUsed,
      );

      const key = `${depth}:${efSearch}`;
      const rollup = rollups.get(key) ?? {
        depth,
        efSearch,
        measuredRecalls: [],
        degradedCount: 0,
        corpusTooSmallCount: 0,
        indexScanCount: 0,
      };

      rollups.set(key, {
        ...rollup,
        measuredRecalls:
          outcome.status === EvalMetricStatus.Measured
            ? [...rollup.measuredRecalls, outcome.value]
            : rollup.measuredRecalls,
        degradedCount:
          rollup.degradedCount +
          (outcome.status === EvalMetricStatus.Degraded ? 1 : 0),
        corpusTooSmallCount:
          rollup.corpusTooSmallCount +
          (outcome.status === EvalMetricStatus.CorpusTooSmall ? 1 : 0),
        indexScanCount:
          rollup.indexScanCount + (approximate.isIndexScanUsed ? 1 : 0),
      });
    }
  }
}

console.log("");
console.log("  depth  ef_search  recall      indexed  status");
console.log("  -----  ---------  ----------  -------  ------");

for (const rollup of rollups.values()) {
  const meanRecall = toMeanRecall(rollup.measuredRecalls);
  const status =
    meanRecall !== null
      ? `${EvalMetricStatus.Measured} over ${rollup.measuredRecalls.length} quer(ies)`
      : rollup.corpusTooSmallCount >= rollup.degradedCount
        ? `${EvalMetricStatus.CorpusTooSmall} — fewer than ${rollup.depth} eligible chunks`
        : `${EvalMetricStatus.Degraded} — the HNSW index was not scanned`;

  console.log(
    `  ${String(rollup.depth).padStart(5)}  ${String(rollup.efSearch).padStart(9)}  ${(meanRecall === null ? "—" : meanRecall.toFixed(3)).padStart(10)}  ${`${rollup.indexScanCount}/${goldenQueries.length}`.padStart(7)}  ${status}`,
  );
}

const measuredTotal = [...rollups.values()].flatMap(
  (rollup) => rollup.measuredRecalls,
);

console.log("");

if (measuredTotal.length === 0) {
  console.log(
    `No recall number is honest against this corpus, so none is reported. The bar — recall@${Math.max(...EVAL_RECALL_DEPTHS)} ≥ ${EVAL_VECTOR_RECALL_MIN} with the index scanned — stays unmeasurable until the corpus supports it.`,
  );
  process.exit(0);
}

const worst = Math.min(...measuredTotal);
console.log(
  `Lowest measured recall ${worst.toFixed(3)} against a floor of ${EVAL_VECTOR_RECALL_MIN}: ${worst >= EVAL_VECTOR_RECALL_MIN ? "the approximate path is not losing candidates." : "the approximate path is losing candidates the filters allow."}`,
);

export {};
