import { and, eq } from "drizzle-orm";
import { INNGEST_EVENT_ASSESSMENT_PROVISION } from "@/lib/constants/inngest-events";
import { AssessmentStatus } from "@/lib/enums/assessments";
import {
  AssessmentInvalidTransitionError,
  AssessmentNotFoundError,
} from "@/lib/errors/assessments";
import { clearAssessmentProvisioningProgress } from "@/server/cache/assessment-provisioning-progress";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment } from "@/server/db/schema";
import { lockAssessmentForCandidate } from "@/server/services/assessments/helpers";
import { inngest } from "@/server/inngest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RetryAssessmentProvisioningInput = {
  userId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A test affordance while provisioning is being hardened: an accepted assessment
// whose run failed is stuck until the event is sent again. The retry carries a
// fresh event id so Inngest does not dedupe it against the original send.
/** Re-enqueue provisioning for a candidate's accepted-but-unprovisioned assessment. */
export async function retryAssessmentProvisioning({
  userId,
  assessmentId,
  database = db,
}: RetryAssessmentProvisioningInput): Promise<void> {
  await database.transaction(async (transaction) => {
    const locked = await lockAssessmentForCandidate({
      userId,
      assessmentId,
      database: transaction,
    });
    if (!locked) throw new AssessmentNotFoundError();
    if (locked.status !== AssessmentStatus.Accepted) {
      throw new AssessmentInvalidTransitionError();
    }

    // Clear the last failure so the screen reads as a fresh attempt; the run
    // stamps a new one if it fails again.
    await transaction
      .update(assessment)
      .set({ provisioningError: null })
      .where(
        and(
          eq(assessment.id, assessmentId),
          eq(assessment.status, AssessmentStatus.Accepted),
        ),
      );
  });

  await clearAssessmentProvisioningProgress(assessmentId);
  await inngest.send({
    id: `assessment-provision-${assessmentId}-retry-${Date.now()}`,
    name: INNGEST_EVENT_ASSESSMENT_PROVISION,
    data: { assessmentId },
  });
}
