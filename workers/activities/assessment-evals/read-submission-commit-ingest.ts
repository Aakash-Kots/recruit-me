import type { SubmissionCommitIngest } from "@/lib/types/assessment-evals";
import { readSubmissionCommitIngest } from "@/server/services/assessment-evals/read-submission-commit-ingest";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadSubmissionCommitIngestActivityInput = {
  assessmentId: string;
  shas: string[];
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** How many of a submission's commits are not stored yet, and how many stored ones are the candidate's. */
export async function executeReadSubmissionCommitIngestActivity({
  assessmentId,
  shas,
}: ReadSubmissionCommitIngestActivityInput): Promise<SubmissionCommitIngest> {
  try {
    return await readSubmissionCommitIngest({ assessmentId, shas });
  } catch (error) {
    throw toInngestError(error);
  }
}
