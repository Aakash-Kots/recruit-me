import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import {
  INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED,
  INNGEST_EVENT_ASSESSMENT_FREEZE,
} from "@/lib/constants/inngest-events";
import { AssessmentKind, AssessmentStatus } from "@/lib/enums/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { buildFollowUpClosedEventId } from "@/lib/helpers/assessment-follow-ups/build-follow-up-closed-event-id";
import { toAssessmentKindFields } from "@/lib/helpers/assessments/to-assessment-kind-fields";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { db, type DbOrTransaction } from "@/server/db/client";
import { closeOpenFollowUp } from "@/server/services/assessment-follow-ups/close-open-follow-up";
import { lockAssessmentForOrganization } from "@/server/services/assessments/helpers";
import { transitionAssessment } from "@/server/services/assessments/transition-assessment";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import { inngest } from "@/server/inngest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CancelAssessmentInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

type CancelledAssessmentEffects = {
  hadRepositoryAccess: boolean;
  closedFollowUp: boolean;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Cancellable from any non-terminal state; the transition gate refuses a
// terminal one. A cancel once the candidate is a collaborator must also freeze the
// repository, so they cannot push, or press Start, after the company has withdrawn.
// A job simulation has no repository to freeze. A submitted attempt's open
// follow-up closes with it.
/** Cancel an assessment, freezing its repository if the candidate had access. */
export async function cancelAssessment({
  organizationId,
  actorUserId,
  assessmentId,
  database = db,
}: CancelAssessmentInput): Promise<void> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const effects = await database.transaction(
    async (transaction): Promise<CancelledAssessmentEffects> => {
      const locked = await lockAssessmentForOrganization({
        organizationId,
        assessmentId,
        database: transaction,
      });
      if (!locked) throw new AssessmentNotFoundError();

      const from = toAssessmentStatus(locked.status);
      await transitionAssessment({
        assessmentId,
        to: AssessmentStatus.Cancelled,
        expectedFrom: from,
        database: transaction,
      });

      return {
        hadRepositoryAccess:
          toAssessmentKindFields(locked).kind === AssessmentKind.Code &&
          (from === AssessmentStatus.InProgress ||
            from === AssessmentStatus.Ready),
        closedFollowUp: await closeOpenFollowUp({
          assessmentId,
          database: transaction,
        }),
      };
    },
  );

  if (effects.hadRepositoryAccess) {
    await inngest.send({
      id: `assessment-freeze-${assessmentId}`,
      name: INNGEST_EVENT_ASSESSMENT_FREEZE,
      data: { assessmentId },
    });
  }
  if (effects.closedFollowUp) {
    await inngest.send({
      id: buildFollowUpClosedEventId(assessmentId),
      name: INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED,
      data: { assessmentId },
    });
  }
}
