import { and, eq, inArray, notInArray } from "drizzle-orm";
import {
  CHUNK_EMBEDDING_VERSION,
  COMMIT_CLUSTER_MAX_PER_PROFILE,
} from "@/lib/constants/chunks";
import { ChunkType } from "@/lib/enums/chunks";
import { buildCommitClusterFingerprint } from "@/lib/helpers/chunks/build-commit-cluster-fingerprint";
import { buildCommitClusters } from "@/lib/helpers/chunks/build-commit-clusters";
import { toCommitClusterSourceId } from "@/lib/helpers/chunks/to-commit-cluster-source-id";
import type { CommitClusterPlan } from "@/lib/types/chunks";
import { db, type DbOrTransaction } from "@/server/db/client";
import { profileChunk } from "@/server/db/schema";
import {
  loadCommitClusterCandidates,
  loadCommitClusterSources,
} from "@/server/services/chunks/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PlanCommitClusterChunksInput = {
  candidateProfileId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Decide which repository quarters still need a summary call, delete the chunks
 * no longer backed by one, and skip every window whose commits have not moved.
 */
export async function planCommitClusterChunks(
  input: PlanCommitClusterChunksInput,
): Promise<CommitClusterPlan> {
  const database = input.database ?? db;

  const candidates = await loadCommitClusterCandidates({
    candidateProfileId: input.candidateProfileId,
    database,
  });

  const grouped = buildCommitClusters(candidates);
  const kept = grouped.clusters.slice(0, COMMIT_CLUSTER_MAX_PER_PROFILE);
  const keptSourceIds = kept.map((cluster) => toCommitClusterSourceId(cluster));

  // Every kept cluster, including the ones about to be skipped — pruning against
  // only the pending set would delete and re-pay for the whole profile each run.
  const pruned = await database
    .delete(profileChunk)
    .where(
      and(
        eq(profileChunk.candidateProfileId, input.candidateProfileId),
        eq(profileChunk.chunkType, ChunkType.CommitCluster),
        eq(profileChunk.embeddingVersion, CHUNK_EMBEDDING_VERSION),
        // An empty list means the candidate has no qualifying history left, and
        // this unfiltered delete is the only thing that cleans up after them.
        ...(keptSourceIds.length === 0
          ? []
          : [notInArray(profileChunk.sourceId, keptSourceIds)]),
      ),
    )
    .returning({ id: profileChunk.id });

  const [sources, stored] = await Promise.all([
    loadCommitClusterSources({ clusters: kept, database }),
    keptSourceIds.length === 0
      ? []
      : database
          .select({
            sourceId: profileChunk.sourceId,
            sourceFingerprint: profileChunk.sourceFingerprint,
          })
          .from(profileChunk)
          .where(
            and(
              eq(profileChunk.chunkType, ChunkType.CommitCluster),
              eq(profileChunk.embeddingVersion, CHUNK_EMBEDDING_VERSION),
              inArray(profileChunk.sourceId, keptSourceIds),
            ),
          ),
  ]);

  const fingerprintBySourceId = new Map(
    stored.map((row) => [row.sourceId, row.sourceFingerprint]),
  );

  const fingerprinted = await Promise.all(
    sources.map(async (source) => {
      const fingerprint = await buildCommitClusterFingerprint(source);
      const sourceId = toCommitClusterSourceId(source);

      return {
        githubRepositoryId: source.githubRepositoryId,
        windowKey: source.windowKey,
        isCurrent: fingerprintBySourceId.get(sourceId) === fingerprint,
      };
    }),
  );

  const pending = fingerprinted
    .filter((entry) => !entry.isCurrent)
    .map((entry) => ({
      githubRepositoryId: entry.githubRepositoryId,
      windowKey: entry.windowKey,
    }));

  return {
    pending,
    keptCount: kept.length,
    skippedCount: fingerprinted.length - pending.length,
    prunedCount: pruned.length,
    undersizedCount: grouped.undersizedCount,
    cappedCount: grouped.clusters.length - kept.length,
  };
}
