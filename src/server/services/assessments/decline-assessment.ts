import {
  AssessmentClockState,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  AssessmentInvitationExpiredError,
  AssessmentNotFoundError,
} from "@/lib/errors/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  lockAssessmentForCandidate,
  readAssessmentClock,
} from "@/server/services/assessments/helpers";
import { transitionAssessment } from "@/server/services/assessments/transition-assessment";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DeclineAssessmentInput = {
  userId: string;
  assessmentId: string;
  /** Server receipt time of the request; the decision is judged at it. */
  requestedAt: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One click, no reason: declining is only offered while invited, and the
// transition gate refuses it from any later state, so no separate status check
// is needed here.
/** Decline an invitation, closing the assessment. */
export async function declineAssessment({
  userId,
  assessmentId,
  requestedAt,
  database = db,
}: DeclineAssessmentInput): Promise<void> {
  await database.transaction(async (transaction) => {
    const locked = await lockAssessmentForCandidate({
      userId,
      assessmentId,
      database: transaction,
    });
    if (!locked) throw new AssessmentNotFoundError();

    const { clock } = await readAssessmentClock({
      row: locked,
      now: requestedAt,
      database: transaction,
    });
    if (clock === AssessmentClockState.InvitationExpired) {
      throw new AssessmentInvitationExpiredError();
    }

    await transitionAssessment({
      assessmentId,
      to: AssessmentStatus.Declined,
      expectedFrom: AssessmentStatus.Invited,
      database: transaction,
    });
  });
}
