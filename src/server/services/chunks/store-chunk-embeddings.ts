import { eq } from "drizzle-orm";
import { VOYAGE_INDEX_MODEL } from "@/lib/constants/chunks";
import type { ChunkEmbedding } from "@/lib/types/chunks";
import { db, type DbOrTransaction } from "@/server/db/client";
import { profileChunk } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoreChunkEmbeddingsInput = {
  embeddings: ChunkEmbedding[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The model is written with the vector, never before it, so no row can name a
// model it was not embedded by.
/** Attach embeddings to their chunks, all of them or none. */
export async function storeChunkEmbeddings(
  input: StoreChunkEmbeddingsInput,
): Promise<number> {
  if (input.embeddings.length === 0) return 0;
  const database = input.database ?? db;

  await database.transaction(async (transaction) => {
    for (const item of input.embeddings) {
      await transaction
        .update(profileChunk)
        .set({
          embedding: item.embedding,
          embeddingModel: VOYAGE_INDEX_MODEL,
          updatedAt: new Date(),
        })
        .where(eq(profileChunk.id, item.chunkId));
    }
  });

  return input.embeddings.length;
}
