import {
  AssessmentEnvironment,
  AssessmentProvisioningStep,
} from "@/lib/enums/assessments";
import type { BuildAssessmentProvisioningStepsInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Mirrors the provisioning workflow's branches, so the setup screen lists exactly
// the steps this run will take and never ticks one off that it skips.
/** The steps one assessment's provisioning run takes, in order. */
export function buildAssessmentProvisioningSteps({
  environment,
  isTemplated,
}: BuildAssessmentProvisioningStepsInput): AssessmentProvisioningStep[] {
  return [
    AssessmentProvisioningStep.CreatingRepository,
    ...(isTemplated ? [] : [AssessmentProvisioningStep.WritingBrief]),
    ...(environment === AssessmentEnvironment.OwnHarness
      ? [AssessmentProvisioningStep.WritingCaptureSettings]
      : []),
    AssessmentProvisioningStep.InvitingCandidate,
    AssessmentProvisioningStep.Finishing,
  ];
}
