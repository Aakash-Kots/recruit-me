import type { SubmissionCommitList } from "@/lib/types/assessment-evals";
import { listSubmissionCommits } from "@/server/services/assessment-evals/list-submission-commits";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListSubmissionCommitsActivityInput = {
  runId: string;
  attempt: number;
  assessmentId: string;
  headSha: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** List a submission's commit SHAs in history order, settling the run when GitHub cannot compare. */
export async function executeListSubmissionCommitsActivity({
  runId,
  attempt,
  assessmentId,
  headSha,
}: ListSubmissionCommitsActivityInput): Promise<SubmissionCommitList> {
  try {
    return await listSubmissionCommits({ runId, attempt, assessmentId, headSha });
  } catch (error) {
    throw toInngestError(error);
  }
}
