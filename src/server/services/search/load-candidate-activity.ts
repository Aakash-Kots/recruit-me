import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { CHUNK_EMBEDDING_VERSION } from "@/lib/constants/chunks";
import { ChunkType } from "@/lib/enums/chunks";
import { fromCommitClusterSourceId } from "@/lib/helpers/chunks/from-commit-cluster-source-id";
import type { CandidateActivityWindow } from "@/lib/types/search";
import { dbRead } from "@/server/db/client";
import { profileChunk } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadCandidateActivityInput = {
  candidateProfileIds: string[];
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Read the commit-cluster chunks the recency and depth terms are computed from.
 * A cluster is already one repository quarter, so distinct quarters are the
 * depth unit and per-repository saturation falls out of the grouping.
 */
export async function loadCandidateActivity(
  input: LoadCandidateActivityInput,
): Promise<CandidateActivityWindow[]> {
  if (input.candidateProfileIds.length === 0) return [];

  const rows = await dbRead
    .select({
      candidateProfileId: profileChunk.candidateProfileId,
      sourceId: profileChunk.sourceId,
      occurredAt: profileChunk.occurredAt,
      languages: profileChunk.languages,
    })
    .from(profileChunk)
    .where(
      and(
        inArray(profileChunk.candidateProfileId, input.candidateProfileIds),
        eq(profileChunk.chunkType, ChunkType.CommitCluster),
        eq(profileChunk.embeddingVersion, CHUNK_EMBEDDING_VERSION),
        // Nullable on the table, and a null date would decay to NaN rather than
        // to zero, which would propagate silently through the whole score.
        isNotNull(profileChunk.occurredAt),
      ),
    );

  return rows.flatMap((row) => {
    const cluster = fromCommitClusterSourceId(row.sourceId);
    if (cluster === null || row.occurredAt === null) return [];

    return [
      {
        candidateProfileId: row.candidateProfileId,
        githubRepositoryId: cluster.githubRepositoryId,
        windowKey: cluster.windowKey,
        occurredAt: row.occurredAt,
        languages: row.languages,
      },
    ];
  });
}
