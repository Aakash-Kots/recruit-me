import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { INNGEST_EVENT_ASSESSMENT_FREEZE } from "@/lib/constants/inngest-events";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { db, type DbOrTransaction } from "@/server/db/client";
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

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Cancellable from any non-terminal state; the transition gate refuses a
// terminal one. A cancel of in-progress work must also freeze the repository, so
// the candidate cannot keep pushing after the company has withdrawn.
/** Cancel an assessment, freezing its repository if work had started. */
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

  const wasInProgress = await database.transaction(async (transaction) => {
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

    return from === AssessmentStatus.InProgress;
  });

  if (wasInProgress) {
    await inngest.send({
      id: `assessment-freeze-${assessmentId}`,
      name: INNGEST_EVENT_ASSESSMENT_FREEZE,
      data: { assessmentId },
    });
  }
}
