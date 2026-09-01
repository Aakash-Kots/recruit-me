import { inArray } from "drizzle-orm";
import type { ChunkContent } from "@/lib/types/chunks";
import { db, type DbOrTransaction } from "@/server/db/client";
import { profileChunk } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindChunkContentsInput = {
  chunkIds: string[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Read here rather than carried from the previous step: chunk text is the largest
// thing in the pipeline and Inngest caps a run's combined step output at 4 MiB.
/** Read the text of the given chunks, dropping any deleted since they were listed. */
export async function findChunkContents(
  input: FindChunkContentsInput,
): Promise<ChunkContent[]> {
  if (input.chunkIds.length === 0) return [];
  const database = input.database ?? db;

  return database
    .select({ id: profileChunk.id, content: profileChunk.content })
    .from(profileChunk)
    .where(inArray(profileChunk.id, input.chunkIds));
}
