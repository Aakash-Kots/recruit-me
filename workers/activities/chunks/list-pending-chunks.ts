import { listPendingChunkIds } from "@/server/services/chunks/list-pending-chunk-ids";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListPendingChunksActivityInput = {
  candidateProfileId: string;
};

// Ids only. The chunk text is the largest thing in the pipeline and step outputs
// share a 4 MiB cap across the whole run, so the embed step re-reads it.
type ListPendingChunksActivityResult = {
  chunkIds: string[];
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** List the candidate's chunks that still need an embedding. */
export async function executeListPendingChunksActivity(
  input: ListPendingChunksActivityInput,
): Promise<ListPendingChunksActivityResult> {
  try {
    const chunkIds = await listPendingChunkIds({
      candidateProfileId: input.candidateProfileId,
    });
    return { chunkIds };
  } catch (error) {
    throw toInngestError(error);
  }
}
