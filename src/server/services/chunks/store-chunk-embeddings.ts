import { sql } from "drizzle-orm";
import { VOYAGE_INDEX_MODEL } from "@/lib/constants/chunks";
import type { ChunkEmbedding } from "@/lib/types/chunks";
import { db, type DbOrTransaction } from "@/server/db/client";
import type { companyChunk, profileChunk } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoreChunkEmbeddingsInput = {
  table: typeof profileChunk | typeof companyChunk;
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

  // One statement rather than one UPDATE per chunk: a batch is 48 round trips
  // each shipping a 1,024-float vector, and a single statement is atomic anyway.
  const rows = sql.join(
    input.embeddings.map(
      (item) => sql`(${item.chunkId}, ${JSON.stringify(item.embedding)}::vector)`,
    ),
    sql`, `,
  );

  await database.execute(sql`
    update ${input.table}
    set embedding = batch.embedding,
        embedding_model = ${VOYAGE_INDEX_MODEL},
        updated_at = now()
    from (values ${rows}) as batch(id, embedding)
    where ${input.table.id} = batch.id
  `);

  return input.embeddings.length;
}
