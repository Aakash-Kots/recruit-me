import type { AssessmentProvisioningOutcome } from "@/lib/enums/assessments";
import { settleAssessmentProvisioningProgress } from "@/server/cache/assessment-provisioning-progress";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SettleProvisioningProgressActivityInput = {
  assessmentId: string;
  outcome:
    | AssessmentProvisioningOutcome.Succeeded
    | AssessmentProvisioningOutcome.Failed;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Runs after the row is written, so a screen that refreshes on this already
// reads the new status or the recorded error. Never throws, like its sibling.
/** Tell the setup screen a provisioning run finished or gave up. */
export async function executeSettleProvisioningProgressActivity(
  input: SettleProvisioningProgressActivityInput,
): Promise<void> {
  await settleAssessmentProvisioningProgress(input);
}
