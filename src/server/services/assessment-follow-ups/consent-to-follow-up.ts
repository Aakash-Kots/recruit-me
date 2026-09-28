import { eq } from "drizzle-orm";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { AssessmentStatus } from "@/lib/enums/assessments";
import {
  AssessmentFollowUpClosedError,
  AssessmentFollowUpNotFoundError,
} from "@/lib/errors/assessment-follow-ups";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { toAssessmentFollowUpStatus } from "@/lib/helpers/assessment-follow-ups/to-assessment-follow-up-status";
import { isDeadlinePassed } from "@/lib/helpers/assessments/is-deadline-passed";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentFollowUp } from "@/server/db/schema";
import { lockFollowUpByAssessmentId } from "@/server/services/assessment-follow-ups/helpers";
import { lockAssessmentForCandidate } from "@/server/services/assessments/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ConsentToFollowUpInput = {
  userId: string;
  assessmentId: string;
  requestedAt: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Consent is kept apart from beginning the take: the candidate agrees here, and
// the take starts once their camera and screen are shared. A repeat is a no-op.
/** Record a candidate's consent to be recorded for their follow-up. */
export async function consentToFollowUp({
  userId,
  assessmentId,
  requestedAt,
  database = db,
}: ConsentToFollowUpInput): Promise<void> {
  await database.transaction(async (transaction) => {
    const locked = await lockAssessmentForCandidate({
      userId,
      assessmentId,
      database: transaction,
    });
    if (!locked) throw new AssessmentNotFoundError();

    const followUp = await lockFollowUpByAssessmentId({
      assessmentId,
      database: transaction,
    });
    if (!followUp) throw new AssessmentFollowUpNotFoundError();

    const status = toAssessmentFollowUpStatus(followUp.status);
    if (status === AssessmentFollowUpStatus.InProgress) return;
    if (
      toAssessmentStatus(locked.status) !== AssessmentStatus.Submitted ||
      status !== AssessmentFollowUpStatus.Pending ||
      isDeadlinePassed({ deadline: followUp.dueAt, now: requestedAt })
    ) {
      throw new AssessmentFollowUpClosedError();
    }
    if (followUp.consentedAt !== null) return;

    await transaction
      .update(assessmentFollowUp)
      .set({ consentedAt: requestedAt })
      .where(eq(assessmentFollowUp.id, followUp.id));
  });
}
