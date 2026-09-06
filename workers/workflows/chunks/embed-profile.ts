import {
  CHUNKS_EMBED_CONCURRENCY_LIMIT,
  CHUNKS_EMBED_RETRIES,
} from "@/lib/constants/chunks";
import { INNGEST_EVENT_CHUNKS_EMBED } from "@/lib/constants/inngest-events";
import { batchChunkIdsForEmbedding } from "@/lib/helpers/chunks/batch-chunk-ids-for-embedding";
import { executeEmbedChunkBatchActivity } from "../../activities/chunks/embed-chunk-batch";
import { executeListPendingChunksActivity } from "../../activities/chunks/list-pending-chunks";
import { hasIngestWork } from "@/lib/helpers/candidate-profile/has-ingest-work";
import { executeSummarizeIngestSourcesActivity } from "../../activities/candidate-profile/summarize-ingest-sources";
import { executePlanCommitClustersActivity } from "../../activities/chunks/plan-commit-clusters";
import { executeRebuildSourceChunksActivity } from "../../activities/chunks/rebuild-source-chunks";
import { executeSummarizeCommitClusterActivity } from "../../activities/chunks/summarize-commit-cluster";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

/** Rebuild a candidate's profile chunks and embed whatever is missing a vector. */
export const embedProfileChunksFunction = inngest.createFunction(
  {
    id: "chunks-embed-profile",
    retries: CHUNKS_EMBED_RETRIES,
    // Serialized per candidate because a GitHub sync and a resume parse both fire
    // this and often land together. Not `singleton: skip`: each carries source
    // data the other does not, so skipping the second would drop it. The queued
    // run is cheap anyway, since unchanged text keeps its existing vector.
    concurrency: [
      { key: "event.data.candidateProfileId", limit: 1 },
      { limit: CHUNKS_EMBED_CONCURRENCY_LIMIT },
    ],
    // No cancelOn: cancelling discards embeddings already paid for, and the
    // events are already deduplicated upstream by their send id.
  },
  { event: INNGEST_EVENT_CHUNKS_EMBED },
  async ({ event, step }) => {
    const { candidateProfileId } = event.data;

    const sources = await step.run("summarize-ingest-sources", () =>
      executeSummarizeIngestSourcesActivity({ candidateProfileId }),
    );

    // Nothing to build or prune — true of every profile between signup and its
    // first sync — so skip opening a transaction to issue no-op deletes.
    if (!hasIngestWork(sources)) {
      return {
        writtenCount: 0,
        prunedCount: 0,
        claimCappedCount: 0,
        clusterKeptCount: 0,
        clusterSkippedCount: 0,
        clusterPrunedCount: 0,
        clusterUndersizedCount: 0,
        clusterCappedCount: 0,
        clusterSummarizedCount: 0,
        clusterFailedCount: 0,
        pendingCount: 0,
        embeddedCount: 0,
        skippedForNoSources: true,
      };
    }

    const rebuilt = await step.run("rebuild-source-chunks", () =>
      executeRebuildSourceChunksActivity({ candidateProfileId }),
    );

    const clusters = await step.run("plan-commit-clusters", () =>
      executePlanCommitClustersActivity({ candidateProfileId }),
    );

    // Sequential, and bounded further by this function's own concurrency, so a
    // backfill cannot exhaust the provider quota live ingestion needs.
    let summarizedCount = 0;
    let failedClusterCount = 0;
    for (const cluster of clusters.pending) {
      // Keyed on the cluster's identity, never its position: a position shifts
      // when a cluster is pruned between attempts and desynchronises memoization.
      const result = await step.run(
        `summarize-cluster-${cluster.githubRepositoryId}-${cluster.windowKey.toLowerCase()}`,
        () =>
          executeSummarizeCommitClusterActivity({
            candidateProfileId,
            githubRepositoryId: cluster.githubRepositoryId,
            windowKey: cluster.windowKey,
          }),
      );
      summarizedCount += result.writtenCount;
      failedClusterCount += result.failedCount;
    }

    // After the clusters, so a summary written above is embedded in this run
    // rather than waiting for whatever triggers the next one.
    const pending = await step.run("list-pending-chunks", () =>
      executeListPendingChunksActivity({ candidateProfileId }),
    );

    // Batching is a pure function of a memoized step output, which is what makes
    // this loop replay-safe.
    const batches = batchChunkIdsForEmbedding(pending.chunkIds);

    // Sequential rather than parallel: the SDK charges two round trips per
    // parallel step, and a profile is a handful of batches at most.
    let embeddedCount = 0;
    for (const batch of batches) {
      const [first] = batch;
      if (!first) continue;

      // Keyed on a chunk id, never a position: an id is stable when a chunk is
      // pruned between attempts and a position is not.
      const result = await step.run(`embed-chunks-${first}`, () =>
        executeEmbedChunkBatchActivity({ chunkIds: batch }),
      );
      embeddedCount += result.embeddedCount;
    }

    // Every cap reports what it discarded: capped data is indistinguishable from
    // absent data, and a silent drop reads as complete coverage.
    return {
      writtenCount: rebuilt.writtenCount,
      prunedCount: rebuilt.prunedCount,
      claimCappedCount: rebuilt.cappedCount,
      clusterKeptCount: clusters.keptCount,
      clusterSkippedCount: clusters.skippedCount,
      clusterPrunedCount: clusters.prunedCount,
      clusterUndersizedCount: clusters.undersizedCount,
      clusterCappedCount: clusters.cappedCount,
      clusterSummarizedCount: summarizedCount,
      clusterFailedCount: failedClusterCount,
      pendingCount: pending.chunkIds.length,
      embeddedCount,
      skippedForNoSources: false,
    };
  },
);
