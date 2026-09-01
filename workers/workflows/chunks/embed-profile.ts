import {
  CHUNKS_EMBED_CONCURRENCY_LIMIT,
  CHUNKS_EMBED_RETRIES,
} from "@/lib/constants/chunks";
import { INNGEST_EVENT_CHUNKS_EMBED } from "@/lib/constants/inngest-events";
import { batchChunkIdsForEmbedding } from "@/lib/helpers/chunks/batch-chunk-ids-for-embedding";
import { executeEmbedChunkBatchActivity } from "../../activities/chunks/embed-chunk-batch";
import { executeListPendingChunksActivity } from "../../activities/chunks/list-pending-chunks";
import { executeRebuildSourceChunksActivity } from "../../activities/chunks/rebuild-source-chunks";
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

    const rebuilt = await step.run("rebuild-source-chunks", () =>
      executeRebuildSourceChunksActivity({ candidateProfileId }),
    );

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

    return {
      writtenCount: rebuilt.writtenCount,
      prunedCount: rebuilt.prunedCount,
      pendingCount: pending.chunkIds.length,
      embeddedCount,
    };
  },
);
