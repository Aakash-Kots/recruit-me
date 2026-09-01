import { and, asc, eq, isNull } from "drizzle-orm";
import { CHUNK_EMBEDDING_VERSION } from "@/lib/constants/chunks";
import { db, type DbOrTransaction } from "@/server/db/client";
import { profileChunk } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListPendingChunkIdsInput = {
  candidateProfileId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A null embedding is the whole queue: newly built chunks have never had one, and
// a chunk whose text changed had its cleared by the rebuild.
/** Read the ids of a candidate's chunks still awaiting an embedding. */
export async function listPendingChunkIds(
  input: ListPendingChunkIdsInput,
): Promise<string[]> {
  const database = input.database ?? db;

  const pending = await database
    .select({ id: profileChunk.id })
    .from(profileChunk)
    .where(
      and(
        eq(profileChunk.candidateProfileId, input.candidateProfileId),
        eq(profileChunk.embeddingVersion, CHUNK_EMBEDDING_VERSION),
        isNull(profileChunk.embedding),
      ),
    )
    .orderBy(asc(profileChunk.id));

  return pending.map((chunk) => chunk.id);
}
