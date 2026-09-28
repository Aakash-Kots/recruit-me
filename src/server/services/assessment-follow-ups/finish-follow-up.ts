import { and, eq, isNull } from "drizzle-orm";
import { INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED } from "@/lib/constants/inngest-events";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import {
  AssessmentFollowUpInvalidTransitionError,
  AssessmentFollowUpNotFoundError,
} from "@/lib/errors/assessment-follow-ups";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { buildFollowUpClosedEventId } from "@/lib/helpers/assessment-follow-ups/build-follow-up-closed-event-id";
import { toAssessmentFollowUpStatus } from "@/lib/helpers/assessment-follow-ups/to-assessment-follow-up-status";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentFollowUpAnswer } from "@/server/db/schema";
import { lockFollowUpByAssessmentId } from "@/server/services/assessment-follow-ups/helpers";
import { transitionFollowUp } from "@/server/services/assessment-follow-ups/transition-follow-up";
import { lockAssessmentForCandidate } from "@/server/services/assessments/helpers";
import { inngest } from "@/server/inngest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FinishFollowUpInput = {
  userId: string;
  assessmentId: string;
  /** Server receipt time of the request; the last answer and the follow-up end here. */
  finishedAt: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A take past its limit may still finish until the expiry job gets there, whose
// guarded write then loses. The close event saves the diff and kills the box.
/** Complete an in-progress follow-up, closing its open answer; a repeat is a no-op. */
export async function finishFollowUp({
  userId,
  assessmentId,
  finishedAt,
  database = db,
}: FinishFollowUpInput): Promise<void> {
  const isNewlyCompleted = await database.transaction(async (transaction) => {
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
    if (status === AssessmentFollowUpStatus.Completed) return false;
    if (status !== AssessmentFollowUpStatus.InProgress) {
      throw new AssessmentFollowUpInvalidTransitionError();
    }

    await transaction
      .update(assessmentFollowUpAnswer)
      .set({ endedAt: finishedAt })
      .where(
        and(
          eq(assessmentFollowUpAnswer.followUpId, followUp.id),
          isNull(assessmentFollowUpAnswer.endedAt),
        ),
      );
    await transitionFollowUp({
      followUpId: followUp.id,
      to: AssessmentFollowUpStatus.Completed,
      expectedFrom: AssessmentFollowUpStatus.InProgress,
      milestoneAt: finishedAt,
      database: transaction,
    });
    return true;
  });

  if (!isNewlyCompleted) return;
  await inngest.send({
    id: buildFollowUpClosedEventId(assessmentId),
    name: INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED,
    data: { assessmentId },
  });
}
