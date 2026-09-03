import { and, cosineDistance, eq, type SQL, sql } from "drizzle-orm";
import { SEARCH_HNSW_ITERATIVE_SCAN_MODE } from "@/lib/constants/search";
import { VectorScanMode } from "@/lib/enums/eval";
import { readIndexUsageFromPlan } from "@/lib/helpers/eval/read-index-usage-from-plan";
import type { InstrumentedVectorScanResult } from "@/lib/types/eval";
import { dbRead } from "@/server/db/client";
import { candidateProfile, profileChunk } from "@/server/db/schema";
import { supportsIterativeScan } from "@/server/services/search/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// Discriminated rather than an optional efSearch: the exact arm has no
// ef_search, and a mode that silently ignored one would be a comparison whose
// two halves differ by something the caller thought it had set.
type InstrumentedVectorScanInput =
  | {
      mode: VectorScanMode.Exact;
      queryEmbedding: number[];
      filters: SQL[];
      depth: number;
    }
  | {
      mode: VectorScanMode.Approximate;
      queryEmbedding: number[];
      filters: SQL[];
      depth: number;
      efSearch: number;
    };

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Must match the index declared in schema.ts. If it is renamed there and not
// here, every scan reports the index unused and the recall check degrades loudly
// rather than lying — which is the failure mode worth having.
const CHUNK_EMBEDDING_INDEX_NAME = "profile_chunk_embedding_idx";

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Run one vector scan down a forced planner path, reporting what it returned and
 * whether the HNSW index was actually used. The exact arm is the truth set the
 * approximate arm's recall is measured against.
 */
export async function runInstrumentedVectorScan(
  input: InstrumentedVectorScanInput,
): Promise<InstrumentedVectorScanResult> {
  const distance = cosineDistance(profileChunk.embedding, input.queryEmbedding);

  // Probed outside the transaction, because the probe is itself a query and
  // running it inside would sit between the SET LOCALs and the scan they scope.
  const isIterativeScanEnabled =
    input.mode === VectorScanMode.Approximate
      ? await supportsIterativeScan()
      : false;

  // Owns its transaction for the reason runVectorRetrieval does: SET LOCAL needs
  // a transaction to be local to, and without one the setting persists on
  // whichever pooled backend serves the next unrelated query.
  return dbRead.transaction(async (transaction) => {
    if (input.mode === VectorScanMode.Exact) {
      // All three, not just enable_indexscan: with only the first disabled the
      // planner reaches the same index through a bitmap scan and the "exact"
      // arm is approximate again.
      await transaction.execute(sql.raw("SET LOCAL enable_indexscan = off"));
      await transaction.execute(sql.raw("SET LOCAL enable_indexonlyscan = off"));
      await transaction.execute(sql.raw("SET LOCAL enable_bitmapscan = off"));
    } else {
      // SET LOCAL takes no bind parameters, so the value is interpolated after
      // being forced to an integer.
      await transaction.execute(
        sql.raw(`SET LOCAL hnsw.ef_search = ${Math.trunc(input.efSearch)}`),
      );
      if (isIterativeScanEnabled) {
        await transaction.execute(
          sql.raw(
            `SET LOCAL hnsw.iterative_scan = ${SEARCH_HNSW_ITERATIVE_SCAN_MODE}`,
          ),
        );
      }
    }

    // Built once and used for both the EXPLAIN and the execution, which is the
    // strongest available guarantee that the plan described is the plan run.
    // Columns match production's select so the two plans are the same shape.
    const query = transaction
      .select({
        id: profileChunk.id,
        candidateProfileId: profileChunk.candidateProfileId,
        chunkType: profileChunk.chunkType,
        sourceId: profileChunk.sourceId,
        score: sql<number>`1 - (${distance})`,
      })
      .from(profileChunk)
      .innerJoin(
        candidateProfile,
        eq(profileChunk.candidateProfileId, candidateProfile.id),
      )
      .where(and(...input.filters))
      // Ascending on the raw distance operator, for the same reason production
      // does it: `1 - distance` descending is the same ranking, but the planner
      // cannot match it to the HNSW index and sequentially scans instead.
      .orderBy(distance)
      .limit(input.depth);

    const plan = await transaction.execute(
      sql`EXPLAIN (FORMAT JSON) ${query.getSQL()}`,
    );
    const rows = await query;

    // Postgres returns the plan in a single column named "QUERY PLAN"; reading
    // the first value rather than the name keeps this working if that changes.
    const planRow = plan.rows[0];
    const planValue = planRow === undefined ? null : Object.values(planRow)[0];

    return {
      chunkIds: rows.map((row) => row.id),
      isIndexScanUsed: readIndexUsageFromPlan(
        planValue,
        CHUNK_EMBEDDING_INDEX_NAME,
      ),
    };
  });
}
