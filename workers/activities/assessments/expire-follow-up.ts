import { AssessmentDeadlineJobDecision } from "@/lib/enums/assessments";
import { AssessmentFollowUpJobEarlyError } from "@/lib/errors/assessment-follow-ups";
import type { FollowUpExpiryResolution } from "@/lib/types/assessment-follow-ups";
import { expireFollowUp } from "@/server/services/assessment-follow-ups/expire-follow-up";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ExpireFollowUpActivityInput = {
  assessmentId: string;
  /** Whether the run already slept to the close, so an early wake retries instead of sleeping again. */
  requireDue: boolean;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The clock is read here, inside the step, so every retry judges the close
// afresh rather than replaying a memoised instant.
/** Expire a follow-up whose time ran out, returning the decision and when it closes. */
export async function executeExpireFollowUpActivity({
  assessmentId,
  requireDue,
}: ExpireFollowUpActivityInput): Promise<FollowUpExpiryResolution> {
  try {
    const resolution = await expireFollowUp({ assessmentId, now: new Date() });
    if (
      requireDue &&
      resolution.decision === AssessmentDeadlineJobDecision.NotYetDue
    ) {
      throw new AssessmentFollowUpJobEarlyError();
    }
    return resolution;
  } catch (error) {
    throw toInngestError(error);
  }
}
