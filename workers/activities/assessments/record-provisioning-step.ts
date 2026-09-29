import type { AssessmentProvisioningStep } from "@/lib/enums/assessments";
import { recordAssessmentProvisioningStep } from "@/server/cache/assessment-provisioning-progress";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordProvisioningStepActivityInput = {
  assessmentId: string;
  steps: AssessmentProvisioningStep[];
  activeStep: AssessmentProvisioningStep;
  /** The workflow's zero-based attempt at the step now running. */
  attempt: number;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Never throws: live progress is for the candidate watching, and a Redis outage
// must not fail the step that actually creates their repository.
/** Tell the setup screen which provisioning step is running now. */
export async function executeRecordProvisioningStepActivity(
  input: RecordProvisioningStepActivityInput,
): Promise<void> {
  await recordAssessmentProvisioningStep(input);
}
