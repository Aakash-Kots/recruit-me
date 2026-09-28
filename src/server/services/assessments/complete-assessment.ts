import { INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED } from "@/lib/constants/inngest-events";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { buildFollowUpClosedEventId } from "@/lib/helpers/assessment-follow-ups/build-follow-up-closed-event-id";
import { db, type DbOrTransaction } from "@/server/db/client";
import { closeOpenFollowUp } from "@/server/services/assessment-follow-ups/close-open-follow-up";
import { lockAssessmentForOrganization } from "@/server/services/assessments/helpers";
import { transitionAssessment } from "@/server/services/assessments/transition-assessment";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { inngest } from "@/server/inngest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompleteAssessmentInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Never gated on the follow-up: one still open is closed with the attempt, and
// its window job is cancelled once that commits.
/** Close a submitted assessment, and any follow-up it left open. */
export async function completeAssessment({
  organizationId,
  actorUserId,
  assessmentId,
  database = db,
}: CompleteAssessmentInput): Promise<void> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const closedFollowUp = await database.transaction(async (transaction) => {
    const row = await lockAssessmentForOrganization({
      organizationId,
      assessmentId,
      database: transaction,
    });
    if (!row) throw new AssessmentNotFoundError();

    // Stamps completedAt and refuses if someone else got there first.
    await transitionAssessment({
      assessmentId,
      to: AssessmentStatus.Completed,
      expectedFrom: AssessmentStatus.Submitted,
      database: transaction,
    });

    return closeOpenFollowUp({ assessmentId, database: transaction });
  });

  if (closedFollowUp) {
    await inngest.send({
      id: buildFollowUpClosedEventId(assessmentId),
      name: INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED,
      data: { assessmentId },
    });
  }
}
