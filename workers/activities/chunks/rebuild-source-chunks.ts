import type { ChunkRebuildCounts } from "@/lib/types/chunks";
import { rebuildProfileSourceChunks } from "@/server/services/chunks/rebuild-profile-source-chunks";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RebuildSourceChunksActivityInput = {
  candidateProfileId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Rewrite the candidate's resume and repository chunks from their source rows. */
export async function executeRebuildSourceChunksActivity(
  input: RebuildSourceChunksActivityInput,
): Promise<ChunkRebuildCounts> {
  try {
    return await rebuildProfileSourceChunks({
      candidateProfileId: input.candidateProfileId,
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
