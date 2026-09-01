import {
  StructuredCompletionError,
  StructuredCompletionTruncatedError,
} from "@/lib/errors/ai";
import { ValidationError } from "@/lib/errors/common";
import type { CommitClusterSummaryCounts } from "@/lib/types/chunks";
import { summarizeCommitClusterChunk } from "@/server/services/chunks/summarize-commit-cluster-chunk";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SummarizeCommitClusterActivityInput = {
  candidateProfileId: string;
  githubRepositoryId: string;
  windowKey: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/**
 * Summarize one repository quarter, degrading to a skipped cluster rather than a
 * failed run when the model cannot produce a usable summary.
 */
export async function executeSummarizeCommitClusterActivity(
  input: SummarizeCommitClusterActivityInput,
): Promise<CommitClusterSummaryCounts> {
  try {
    return await summarizeCommitClusterChunk(input);
  } catch (error) {
    // These reproduce exactly on retry, and raising would kill the run before
    // anything embeds — one bad cluster would leave the profile unsearchable.
    if (
      error instanceof StructuredCompletionTruncatedError ||
      error instanceof StructuredCompletionError ||
      error instanceof ValidationError
    ) {
      return { writtenCount: 0, failedCount: 1 };
    }
    throw toInngestError(error);
  }
}
