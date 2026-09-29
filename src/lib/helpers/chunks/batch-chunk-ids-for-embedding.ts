import { CHUNK_EMBED_BATCH_SIZE } from "@/lib/constants/chunks";
import { splitIntoBatches } from "@/lib/helpers/common/split-into-batches";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Split pending chunk ids into the groups one Voyage request can carry. Order is
 * preserved, because the workflow derives step ids from it.
 */
export function batchChunkIdsForEmbedding(chunkIds: string[]): string[][] {
  return splitIntoBatches(chunkIds, CHUNK_EMBED_BATCH_SIZE);
}
