import type { AssessmentDeadlineJobDecision } from "@/lib/enums/assessments";
import { enforceAssessmentDeadline } from "@/server/services/assessments/enforce-assessment-deadline";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EnforceAssessmentDeadlineActivityInput = {
  assessmentId: string;
  dueAt: Date;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The clock is read here, inside the step, so every retry judges the deadline
// afresh rather than replaying a memoised instant.
/** Collect a timed assessment at its deadline, returning what the job decided. */
export async function executeEnforceAssessmentDeadlineActivity({
  assessmentId,
  dueAt,
}: EnforceAssessmentDeadlineActivityInput): Promise<AssessmentDeadlineJobDecision> {
  try {
    return await enforceAssessmentDeadline({
      assessmentId,
      dueAt,
      now: new Date(),
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
