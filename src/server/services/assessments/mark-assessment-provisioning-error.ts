import { and, eq } from "drizzle-orm";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkAssessmentProvisioningErrorInput = {
  assessmentId: string;
  provisioningError: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Scoped to the accepted status so a late failure cannot overwrite a run that
// already reached in_progress: the provisioning workflow's onFailure has its own
// retries and could fire after a successful sibling completed.
/** Record why provisioning failed, leaving an accepted assessment where it is. */
export async function markAssessmentProvisioningError({
  assessmentId,
  provisioningError,
  database = db,
}: MarkAssessmentProvisioningErrorInput): Promise<void> {
  await database
    .update(assessment)
    .set({ provisioningError })
    .where(
      and(
        eq(assessment.id, assessmentId),
        eq(assessment.status, AssessmentStatus.Accepted),
      ),
    );
}
