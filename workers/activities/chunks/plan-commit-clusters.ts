import type { CommitClusterPlan } from "@/lib/types/chunks";
import { planCommitClusterChunks } from "@/server/services/chunks/plan-commit-cluster-chunks";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PlanCommitClustersActivityInput = {
  candidateProfileId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Work out which commit clusters need summarizing, and prune the ones that do not. */
export async function executePlanCommitClustersActivity(
  input: PlanCommitClustersActivityInput,
): Promise<CommitClusterPlan> {
  try {
    return await planCommitClusterChunks({
      candidateProfileId: input.candidateProfileId,
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
