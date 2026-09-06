import { AssessmentStatus } from "@/lib/enums/assessments";
import { transitionAssessment } from "@/server/services/assessments/transition-assessment";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkAssessmentInProgressActivityInput = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The guarded transition is itself the idempotency: a replay after the row has
// already left `accepted` throws an invalid-transition error, which to-inngest
// treats as permanent rather than retrying a move that is already done.
/** Open the assessment for work once its repository is ready. */
export async function executeMarkAssessmentInProgressActivity({
  assessmentId,
}: MarkAssessmentInProgressActivityInput): Promise<void> {
  try {
    await transitionAssessment({
      assessmentId,
      to: AssessmentStatus.InProgress,
      expectedFrom: AssessmentStatus.Accepted,
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
