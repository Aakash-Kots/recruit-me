import { inArray } from "drizzle-orm";
import type { ChunkContent } from "@/lib/types/chunks";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companyChunk } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindCompanyChunkContentsInput = {
  chunkIds: string[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The prefix is embedded with the content, so a passage deep in a section still
// lands near queries about the document and topic it belongs to.
/** Read the embedding text of the given company chunks, dropping any deleted since they were listed. */
export async function findCompanyChunkContents({
  chunkIds,
  database = db,
}: FindCompanyChunkContentsInput): Promise<ChunkContent[]> {
  if (chunkIds.length === 0) return [];

  const rows = await database
    .select({
      id: companyChunk.id,
      contextPrefix: companyChunk.contextPrefix,
      content: companyChunk.content,
    })
    .from(companyChunk)
    .where(inArray(companyChunk.id, chunkIds));

  return rows.map((row) => ({
    id: row.id,
    content: `${row.contextPrefix}\n\n${row.content}`,
  }));
}
