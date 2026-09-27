import { AssessmentStatus } from "@/lib/enums/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { lockAssessmentForOrganization } from "@/server/services/assessments/helpers";
import { transitionAssessment } from "@/server/services/assessments/transition-assessment";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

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

/** Close a submitted assessment. */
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

  await database.transaction(async (transaction) => {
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
  });
}
