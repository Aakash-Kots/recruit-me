import { AssessmentStatus } from "@/lib/enums/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { lockAssessmentForCandidate } from "@/server/services/assessments/helpers";
import { transitionAssessment } from "@/server/services/assessments/transition-assessment";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DeclineAssessmentInput = {
  userId: string;
  assessmentId: string;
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
  database = db,
}: DeclineAssessmentInput): Promise<void> {
  await database.transaction(async (transaction) => {
    const locked = await lockAssessmentForCandidate({
      userId,
      assessmentId,
      database: transaction,
    });
    if (!locked) throw new AssessmentNotFoundError();

    await transitionAssessment({
      assessmentId,
      to: AssessmentStatus.Declined,
      expectedFrom: AssessmentStatus.Invited,
      database: transaction,
    });
  });
}
