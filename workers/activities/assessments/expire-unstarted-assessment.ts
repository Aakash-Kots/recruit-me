import type { AssessmentDeadlineJobDecision } from "@/lib/enums/assessments";
import { expireUnstartedAssessment } from "@/server/services/assessments/expire-unstarted-assessment";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ExpireUnstartedAssessmentActivityInput = {
  assessmentId: string;
  startBy: Date;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The clock is read here, inside the step, so every retry judges the window
// afresh rather than replaying a memoised instant.
/** Expire a timed assessment left unstarted past its window, returning what the job decided. */
export async function executeExpireUnstartedAssessmentActivity({
  assessmentId,
  startBy,
}: ExpireUnstartedAssessmentActivityInput): Promise<AssessmentDeadlineJobDecision> {
  try {
    return await expireUnstartedAssessment({
      assessmentId,
      startBy,
      now: new Date(),
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
