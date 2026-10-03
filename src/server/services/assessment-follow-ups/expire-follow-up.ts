import { INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED } from "@/lib/constants/inngest-events";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { AssessmentDeadlineJobDecision } from "@/lib/enums/assessments";
import {
  AssessmentFollowUpInvalidTransitionError,
  AssessmentFollowUpNotFoundError,
} from "@/lib/errors/assessment-follow-ups";
import { buildFollowUpClosedEventId } from "@/lib/helpers/assessment-follow-ups/build-follow-up-closed-event-id";
import { resolveFollowUpExpiry } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-expiry";
import { sumFollowUpSuggestedMinutes } from "@/lib/helpers/assessment-follow-ups/summarize-pinned-follow-up";
import { toAssessmentFollowUpStatus } from "@/lib/helpers/assessment-follow-ups/to-assessment-follow-up-status";
import type { FollowUpExpiryResolution } from "@/lib/types/assessment-follow-ups";
import { db, type DbOrTransaction } from "@/server/db/client";
import { findFollowUpByAssessmentId } from "@/server/services/assessment-follow-ups/helpers";
import { transitionFollowUp } from "@/server/services/assessment-follow-ups/transition-follow-up";
import { findAssessmentById } from "@/server/services/assessments/helpers";
import { inngest } from "@/server/inngest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ExpireFollowUpInput = {
  assessmentId: string;
  now: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A move that lands in between, such as a take beginning or finishing, loses the
// guarded write for this job; it re-reads and decides again from the new status.
/** Close a follow-up whose time has run out, reporting the decision and when it closes. */
export async function expireFollowUp({
  assessmentId,
  now,
  database = db,
}: ExpireFollowUpInput): Promise<FollowUpExpiryResolution> {
  const found = await findAssessmentById({ assessmentId, database });
  const followUp = await findFollowUpByAssessmentId({ assessmentId, database });
  if (!found || !followUp) throw new AssessmentFollowUpNotFoundError();

  const status = toAssessmentFollowUpStatus(followUp.status);
  const resolution = resolveFollowUpExpiry({
    status,
    dueAt: followUp.dueAt,
    startedAt: followUp.startedAt,
    totalSuggestedMinutes: sumFollowUpSuggestedMinutes(
      found.followUpQuestions ?? [],
    ),
    now,
  });
  if (resolution.decision !== AssessmentDeadlineJobDecision.Act) {
    return resolution;
  }

  // One transaction, so the status and the capture scope's end land together;
  // the retry stays outside it so a lost race re-reads committed state.
  try {
    await database.transaction((transaction) =>
      transitionFollowUp({
        followUpId: followUp.id,
        to: AssessmentFollowUpStatus.Expired,
        expectedFrom: status,
        milestoneAt: now,
        database: transaction,
      }),
    );
  } catch (error) {
    if (!(error instanceof AssessmentFollowUpInvalidTransitionError))
      throw error;
    return expireFollowUp({ assessmentId, now, database });
  }

  await inngest.send({
    id: buildFollowUpClosedEventId(assessmentId),
    name: INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED,
    data: { assessmentId },
  });
  return resolution;
}
