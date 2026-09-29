import type { CompanyChunkPending } from "@/lib/enums/company-context";
import { listPendingCompanyChunkIds } from "@/server/services/company-context/list-pending-company-chunk-ids";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListPendingCompanyChunksActivityInput = {
  documentId: string;
  pending: CompanyChunkPending;
};

type ListPendingCompanyChunksActivityResult = {
  chunkIds: string[];
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** List a document's chunks still missing a situating line or a vector. */
export async function executeListPendingCompanyChunksActivity(
  input: ListPendingCompanyChunksActivityInput,
): Promise<ListPendingCompanyChunksActivityResult> {
  try {
    return { chunkIds: await listPendingCompanyChunkIds(input) };
  } catch (error) {
    throw toInngestError(error);
  }
}
