import type { CompanyChunkContextCounts } from "@/lib/types/company-context";
import { writeCompanyChunkContexts } from "@/server/services/company-context/write-company-chunk-contexts";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WriteChunkContextsActivityInput = {
  documentId: string;
  chunkIds: string[];
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Write situating lines for one batch of a document's chunks. */
export async function executeWriteChunkContextsActivity(
  input: WriteChunkContextsActivityInput,
): Promise<CompanyChunkContextCounts> {
  try {
    return await writeCompanyChunkContexts(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
