import { AssessmentStatus } from "@/lib/enums/assessments";
import { transitionAssessment } from "@/server/services/assessments/transition-assessment";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkAssessmentReadyActivityInput = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The guarded transition is itself the idempotency, as for in-progress: a replay
// after the row has left `accepted` fails permanently rather than retrying.
/** Hold a timed assessment at `ready` once its repository is ready, until the candidate presses Start. */
export async function executeMarkAssessmentReadyActivity({
  assessmentId,
}: MarkAssessmentReadyActivityInput): Promise<void> {
  try {
    await transitionAssessment({
      assessmentId,
      to: AssessmentStatus.Ready,
      expectedFrom: AssessmentStatus.Accepted,
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
