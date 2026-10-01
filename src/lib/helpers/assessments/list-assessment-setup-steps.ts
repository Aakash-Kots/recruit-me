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
/* Constants */
// /////////////////////////////////////////////

// The kind is fixed once created, and the title and scenario are written in
// the studio alongside the content, so editing walks the settings alone.
const CREATE_ONLY_STEPS: readonly AssessmentSetupStep[] = [
  AssessmentSetupStep.Type,
  AssessmentSetupStep.Name,
  AssessmentSetupStep.Scenario,
];

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The setup wizard's steps for one kind, in order; editing skips the type, name and scenario. */
export function listAssessmentSetupSteps({
  kind,
  mode,
}: ListAssessmentSetupStepsInput): readonly AssessmentSetupStep[] {
  const { setupSteps } = ASSESSMENT_KIND_POLICIES[kind];
  if (mode === AssessmentSetupMode.Edit) {
    return setupSteps.filter((step) => !CREATE_ONLY_STEPS.includes(step));
  }
  return SIMULATION_KIND_ENABLED
    ? setupSteps
    : setupSteps.filter((step) => step !== AssessmentSetupStep.Type);
}
