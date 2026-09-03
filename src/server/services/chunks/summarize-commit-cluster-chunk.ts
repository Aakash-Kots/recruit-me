import { and, eq, sql } from "drizzle-orm";
import {
  CHUNK_EMBEDDING_VERSION,
  COMMIT_CLUSTER_MIN_SUMMARY_CHARACTERS,
} from "@/lib/constants/chunks";
import { MODEL_COMMIT_SUMMARY } from "@/lib/constants/models";
import { LlmCallStage, ReasoningEffort } from "@/lib/enums/ai";
import { ChunkType } from "@/lib/enums/chunks";
import { ValidationError } from "@/lib/errors/common";
import { buildCommitClusterChunk } from "@/lib/helpers/chunks/build-commit-cluster-chunk";
import { buildCommitClusterFingerprint } from "@/lib/helpers/chunks/build-commit-cluster-fingerprint";
import { buildCommitClusterMessages } from "@/lib/helpers/chunks/build-commit-cluster-messages";
import { buildCommitClusters } from "@/lib/helpers/chunks/build-commit-clusters";
import { toCommitClusterSourceId } from "@/lib/helpers/chunks/to-commit-cluster-source-id";
import { commitClusterSummarySchema } from "@/lib/schemas";
import type { CommitClusterSummaryCounts } from "@/lib/types/chunks";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import { db, type DbOrTransaction } from "@/server/db/client";
import { profileChunk } from "@/server/db/schema";
import {
  loadCommitClusterCandidates,
  loadCommitClusterSources,
} from "@/server/services/chunks/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SummarizeCommitClusterChunkInput = {
  candidateProfileId: string;
  githubRepositoryId: string;
  windowKey: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Synthesize one repository quarter's commits into prose and store it as a
 * chunk, stamped with the fingerprint of the commits it was actually written
 * from so the next resync can price the call before making it.
 */
export async function summarizeCommitClusterChunk(
  input: SummarizeCommitClusterChunkInput,
): Promise<CommitClusterSummaryCounts> {
  const database = input.database ?? db;

  const candidates = await loadCommitClusterCandidates({
    candidateProfileId: input.candidateProfileId,
    githubRepositoryId: input.githubRepositoryId,
    database,
  });

  // Regrouped from the commits as they are now rather than trusting the plan:
  // ingestion writes from another function and can land in between, and a
  // fingerprint stored against a set this call never read would mark a stale
  // summary current forever.
  const cluster = buildCommitClusters(candidates).clusters.find(
    (grouped) => grouped.windowKey === input.windowKey,
  );
  // The window has since fallen under the size floor or lost its repository.
  // The next plan run prunes the row; writing now would only resurrect it.
  if (!cluster) return { writtenCount: 0, failedCount: 0 };

  const [source] = await loadCommitClusterSources({
    clusters: [cluster],
    database,
  });
  if (!source) return { writtenCount: 0, failedCount: 0 };

  const sourceId = toCommitClusterSourceId(source);
  const fingerprint = await buildCommitClusterFingerprint(source);

  const [existing] = await database
    .select({
      sourceFingerprint: profileChunk.sourceFingerprint,
      occurredAt: profileChunk.occurredAt,
    })
    .from(profileChunk)
    .where(
      and(
        eq(profileChunk.chunkType, ChunkType.CommitCluster),
        eq(profileChunk.sourceId, sourceId),
        eq(profileChunk.embeddingVersion, CHUNK_EMBEDDING_VERSION),
      ),
    )
    .limit(1);

  if (existing?.sourceFingerprint === fingerprint) {
    // Outside the fingerprint because the model never sees it, so it must not
    // price a completion — but it drives recency, so it cannot go stale either.
    if (existing.occurredAt?.getTime() !== source.latestAuthoredAt.getTime()) {
      await database
        .update(profileChunk)
        .set({ occurredAt: source.latestAuthoredAt })
        .where(
          and(
            eq(profileChunk.chunkType, ChunkType.CommitCluster),
            eq(profileChunk.sourceId, sourceId),
            eq(profileChunk.embeddingVersion, CHUNK_EMBEDDING_VERSION),
          ),
        );
    }
    return { writtenCount: 0, failedCount: 0 };
  }

  const completion = await createStructuredCompletion({
    model: MODEL_COMMIT_SUMMARY,
    schema: commitClusterSummarySchema,
    schemaName: "commit_cluster_summary",
    stage: LlmCallStage.CommitSummary,
    reasoningEffort: ReasoningEffort.Medium,
    messages: buildCommitClusterMessages(source),
  });

  const summary = completion.data.summary.trim();
  // A header with nothing behind it embeds to noise, and storing it would stamp
  // a fingerprint saying the cluster is current so nothing would ever retry it.
  if (summary.length < COMMIT_CLUSTER_MIN_SUMMARY_CHARACTERS) {
    throw new ValidationError(
      `Commit cluster ${sourceId} summarized to ${summary.length} characters`,
    );
  }

  const chunk = buildCommitClusterChunk({ ...source, summary });

  await database
    .insert(profileChunk)
    .values({
      candidateProfileId: input.candidateProfileId,
      chunkType: chunk.chunkType,
      sourceId: chunk.sourceId,
      content: chunk.content,
      sourceFingerprint: fingerprint,
      embeddingVersion: CHUNK_EMBEDDING_VERSION,
      occurredAt: chunk.occurredAt,
      languages: chunk.languages,
      charCount: chunk.content.length,
    })
    .onConflictDoUpdate({
      target: [
        profileChunk.chunkType,
        profileChunk.sourceId,
        profileChunk.embeddingVersion,
      ],
      set: {
        content: sql`excluded.content`,
        sourceFingerprint: sql`excluded.source_fingerprint`,
        occurredAt: sql`excluded.occurred_at`,
        languages: sql`excluded.languages`,
        charCount: sql`excluded.char_count`,
        // Same rule as the source chunks: the vector survives text that did not
        // move, so a resync re-embeds only what changed.
        embedding: sql`case when ${profileChunk.content} is distinct from excluded.content
                       then null else ${profileChunk.embedding} end`,
        embeddingModel: sql`case when ${profileChunk.content} is distinct from excluded.content
                            then null else ${profileChunk.embeddingModel} end`,
        // $onUpdate does not fire inside a conflict set clause.
        updatedAt: new Date(),
      },
    });

  return { writtenCount: 1, failedCount: 0 };
}
