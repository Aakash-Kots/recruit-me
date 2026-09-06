import type { AssessmentProvisioningContext } from "@/lib/types/assessments";
import { loadAssessmentProvisioningContext } from "@/server/services/assessments/load-provisioning-context";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadProvisioningContextActivityInput = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The context carries no secret — the numeric installation id is public, and each
// later step re-mints its own token from it. Resolving it once keeps the GitHub
// steps from re-reading these tables on every replay.
/** Resolve the brief, installation, and candidate a provisioning run needs. */
export async function executeLoadProvisioningContextActivity({
  assessmentId,
}: LoadProvisioningContextActivityInput): Promise<AssessmentProvisioningContext> {
  try {
    return await loadAssessmentProvisioningContext({ assessmentId });
  } catch (error) {
    throw toInngestError(error);
  }
}
