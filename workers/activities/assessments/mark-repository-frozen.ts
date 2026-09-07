import { AssessmentRepositoryStatus } from "@/lib/enums/assessments";
import {
  markAssessmentRepositoryStatus,
  RepositoryKey,
} from "@/server/services/assessments/mark-assessment-repository-status";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkRepositoryFrozenActivityInput = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The service returns null rather than throwing when no repository row exists, so
// a freeze for an assessment that never provisioned is a quiet no-op.
/** Mark the assessment's repository frozen after the collaborator is downgraded. */
export async function executeMarkRepositoryFrozenActivity({
  assessmentId,
}: MarkRepositoryFrozenActivityInput): Promise<void> {
  try {
    await markAssessmentRepositoryStatus({
      by: RepositoryKey.AssessmentId,
      assessmentId,
      status: AssessmentRepositoryStatus.Frozen,
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
