import { and, asc, eq, isNull } from "drizzle-orm";
import { CHUNK_EMBEDDING_VERSION } from "@/lib/constants/chunks";
import { CompanyChunkPending } from "@/lib/enums/company-context";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companyChunk } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListPendingCompanyChunkIdsInput = {
  documentId: string;
  pending: CompanyChunkPending;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PENDING_COLUMNS = {
  [CompanyChunkPending.Context]: companyChunk.sourceFingerprint,
  [CompanyChunkPending.Embedding]: companyChunk.embedding,
} as const;

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** A document's chunks still missing a situating line or a vector, in reading order. */
export async function listPendingCompanyChunkIds({
  documentId,
  pending,
  database = db,
}: ListPendingCompanyChunkIdsInput): Promise<string[]> {
  const rows = await database
    .select({ id: companyChunk.id })
    .from(companyChunk)
    .where(
      and(
        eq(companyChunk.documentId, documentId),
        eq(companyChunk.embeddingVersion, CHUNK_EMBEDDING_VERSION),
        isNull(PENDING_COLUMNS[pending]),
      ),
    )
    .orderBy(asc(companyChunk.ordinal));

  return rows.map((row) => row.id);
}
