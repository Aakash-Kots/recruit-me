import { AssessmentStatus } from "@/lib/enums/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { lockAssessmentForOrganization } from "@/server/services/assessments/helpers";
import { transitionAssessment } from "@/server/services/assessments/transition-assessment";
import { moveLead } from "@/server/services/leads/move-lead";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompleteAssessmentInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  /** Null when the assessment decided nothing about where the lead stands. */
  toStageId: string | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The decision about the candidate usually is the outcome of the assessment, so
// completing and moving them are one action rather than two.
/** Close a submitted assessment and, when it decided one, move the lead. */
export async function completeAssessment({
  organizationId,
  actorUserId,
  assessmentId,
  toStageId,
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

    // Stamps completedAt and refuses the move if someone else got there first.
    await transitionAssessment({
      assessmentId,
      to: AssessmentStatus.Completed,
      expectedFrom: AssessmentStatus.Submitted,
      database: transaction,
    });

    // A nested transaction on this driver is a SAVEPOINT, so a refused move
    // takes the completion down with it rather than leaving the two disagreeing.
    if (toStageId !== null) {
      await moveLead({
        organizationId,
        actorUserId,
        leadId: row.leadId,
        toStageId,
        database: transaction,
      });
    }
  });
}
