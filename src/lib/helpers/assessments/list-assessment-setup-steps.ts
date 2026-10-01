import {
  ASSESSMENT_KIND_POLICIES,
  SIMULATION_KIND_ENABLED,
} from "@/lib/constants/assessment-kinds";
import {
  AssessmentSetupMode,
  AssessmentSetupStep,
} from "@/lib/enums/assessments";
import type { ListAssessmentSetupStepsInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The kind is fixed once created, and there is nothing to pick while coding
// tasks are the only kind on offer.
/** The setup wizard's steps for one kind, in order; editing skips the type. */
export function listAssessmentSetupSteps({
  kind,
  mode,
}: ListAssessmentSetupStepsInput): readonly AssessmentSetupStep[] {
  const { setupSteps } = ASSESSMENT_KIND_POLICIES[kind];
  return mode === AssessmentSetupMode.Create && SIMULATION_KIND_ENABLED
    ? setupSteps
    : setupSteps.filter((step) => step !== AssessmentSetupStep.Type);
}
