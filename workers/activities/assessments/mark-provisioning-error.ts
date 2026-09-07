import { markAssessmentProvisioningError } from "@/server/services/assessments/mark-assessment-provisioning-error";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkProvisioningErrorActivityInput = {
  assessmentId: string;
  provisioningError: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Runs only from the workflow's onFailure, which is a separate function with its
// own retries. The service scopes the write to `accepted`, so a failure that
// arrives after a sibling run already reached in_progress cannot undo it.
/** Record why a provisioning run gave up, leaving the assessment accepted. */
export async function executeMarkProvisioningErrorActivity({
  assessmentId,
  provisioningError,
}: MarkProvisioningErrorActivityInput): Promise<void> {
  try {
    await markAssessmentProvisioningError({ assessmentId, provisioningError });
  } catch (error) {
    throw toInngestError(error);
  }
}
