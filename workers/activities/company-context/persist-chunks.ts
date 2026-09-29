import type { CompanyChunkRebuildCounts } from "@/lib/types/company-context";
import { rebuildCompanyDocumentChunks } from "@/server/services/company-context/rebuild-company-document-chunks";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PersistChunksActivityInput = {
  documentId: string;
  version: number;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Split a document's current version into chunks and upsert them. */
export async function executePersistChunksActivity(
  input: PersistChunksActivityInput,
): Promise<CompanyChunkRebuildCounts> {
  try {
    return await rebuildCompanyDocumentChunks(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
