import { and, eq, isNotNull, sql } from "drizzle-orm";
import { CHUNK_EMBEDDING_VERSION } from "@/lib/constants/chunks";
import type { CorpusSnapshot } from "@/lib/types/eval";
import { dbRead } from "@/server/db/client";
import { candidateProfile, profileChunk } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CorpusSnapshotRow = {
  fingerprint: string | null;
  eligibleChunkCount: number;
  candidateProfileCount: number;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Fingerprint the chunk set every search is measured against. Metrics computed
 * over a moving corpus are meaningless, and labels authored against one corpus
 * say nothing about another — this is what makes that detectable.
 */
export async function readCorpusSnapshot(): Promise<CorpusSnapshot> {
  const rows = await dbRead
    .select({
      // Ordered inside the aggregate, or string_agg follows scan order and the
      // same corpus fingerprints differently on consecutive runs.
      fingerprint: sql<
        string | null
      >`md5(string_agg(${profileChunk.id}, ',' order by ${profileChunk.id}))`,
      eligibleChunkCount: sql<number>`count(*)::int`,
      candidateProfileCount: sql<
        number
      >`count(distinct ${profileChunk.candidateProfileId})::int`,
    })
    .from(profileChunk)
    .innerJoin(
      candidateProfile,
      eq(profileChunk.candidateProfileId, candidateProfile.id),
    )
    // The same three predicates buildHardFilters opens with. Eligibility has to
    // mean here exactly what it means to retrieval, or the fingerprint describes
    // a corpus no search ever sees.
    .where(
      and(
        eq(candidateProfile.isSearchable, true),
        eq(profileChunk.embeddingVersion, CHUNK_EMBEDDING_VERSION),
        isNotNull(profileChunk.embedding),
      ),
    );

  const row: CorpusSnapshotRow | undefined = rows[0];

  return {
    // An empty corpus aggregates to null rather than to the hash of an empty
    // string, and naming that is more useful than a fingerprint that looks real.
    fingerprint: row?.fingerprint ?? "empty",
    eligibleChunkCount: Number(row?.eligibleChunkCount ?? 0),
    candidateProfileCount: Number(row?.candidateProfileCount ?? 0),
    embeddingVersion: CHUNK_EMBEDDING_VERSION,
  };
}
