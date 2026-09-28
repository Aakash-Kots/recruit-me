import { and, eq } from "drizzle-orm";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import {
  AssessmentFollowUpClosedError,
  AssessmentFollowUpInvalidTransitionError,
  AssessmentFollowUpNotFoundError,
  AssessmentFollowUpQuestionMismatchError,
} from "@/lib/errors/assessment-follow-ups";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { isDeadlinePassed } from "@/lib/helpers/assessments/is-deadline-passed";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentFollowUpAnswer } from "@/server/db/schema";
import {
  lockFollowUpByAssessmentId,
  toAssessmentFollowUpSummary,
} from "@/server/services/assessment-follow-ups/helpers";
import { lockAssessmentForCandidate } from "@/server/services/assessments/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AdvanceFollowUpQuestionInput = {
  userId: string;
  assessmentId: string;
  /** The question the candidate is leaving. */
  questionId: string;
  /** Server receipt time of the request; one marker ends and the next begins here. */
  advancedAt: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Keyed by the question being left, so a double click that lands after the
// first is a no-op rather than skipping a question. The last one is Finish's.
/** Close the open question's answer marker and open the next question's. */
export async function advanceFollowUpQuestion({
  userId,
  assessmentId,
  questionId,
  advancedAt,
  database = db,
}: AdvanceFollowUpQuestionInput): Promise<void> {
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

    const questions = locked.followUpQuestions ?? [];
    const summary = toAssessmentFollowUpSummary({ followUp, questions });
    if (summary.status !== AssessmentFollowUpStatus.InProgress) {
      throw new AssessmentFollowUpInvalidTransitionError();
    }
    if (isDeadlinePassed({ deadline: summary.expiresAt, now: advancedAt })) {
      throw new AssessmentFollowUpClosedError();
    }

    const questionIndex = questions.findIndex(
      (question) => question.id === questionId,
    );
    const nextQuestion = questions[questionIndex + 1];
    const [marker] = await transaction
      .select()
      .from(assessmentFollowUpAnswer)
      .where(
        and(
          eq(assessmentFollowUpAnswer.followUpId, followUp.id),
          eq(assessmentFollowUpAnswer.questionId, questionId),
        ),
      )
      .limit(1);
    if (marker !== undefined && marker.endedAt !== null) return;
    if (questionIndex === -1 || !marker || nextQuestion === undefined) {
      throw new AssessmentFollowUpQuestionMismatchError();
    }

    await transaction
      .update(assessmentFollowUpAnswer)
      .set({ endedAt: advancedAt })
      .where(eq(assessmentFollowUpAnswer.id, marker.id));
    await transaction
      .insert(assessmentFollowUpAnswer)
      .values({
        followUpId: followUp.id,
        questionId: nextQuestion.id,
        startedAt: advancedAt,
      })
      .onConflictDoNothing();
  });
}
