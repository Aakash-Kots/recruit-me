import type { JudgeReasoningChunkResult } from "@/lib/types/workbench";
import { judgeReasoningChunk } from "@/server/services/workbench/judge-reasoning-chunk";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JudgeReasoningChunkActivityInput = {
  snapshotId: string;
  chunkKey: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Fold one chunk of activity into the snapshot's running graph with a single judge call. */
export async function executeJudgeReasoningChunkActivity({
  snapshotId,
  chunkKey,
}: JudgeReasoningChunkActivityInput): Promise<JudgeReasoningChunkResult> {
  try {
    return await judgeReasoningChunk({ snapshotId, chunkKey });
  } catch (error) {
    throw toInngestError(error);
  }
}
