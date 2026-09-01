import { CHUNK_EMBED_BATCH_SIZE } from "@/lib/constants/chunks";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Split pending chunk ids into the groups one Voyage request can carry. Order is
 * preserved, because the workflow derives step ids from it.
 */
export function batchChunkIdsForEmbedding(chunkIds: string[]): string[][] {
  return Array.from(
    { length: Math.ceil(chunkIds.length / CHUNK_EMBED_BATCH_SIZE) },
    (_, batchIndex) =>
      chunkIds.slice(
        batchIndex * CHUNK_EMBED_BATCH_SIZE,
        batchIndex * CHUNK_EMBED_BATCH_SIZE + CHUNK_EMBED_BATCH_SIZE,
      ),
  );
}
