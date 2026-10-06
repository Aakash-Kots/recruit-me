import {
  ASSESSMENT_KIND_POLICIES,
  SIMULATION_KIND_ENABLED,
} from "@/lib/constants/assessment-kinds";
import { CODE_TASK_TYPES_AVAILABLE } from "@/lib/constants/code-task-types";
import {
  AssessmentSetupMode,
  AssessmentSetupStep,
  CodeTaskType,
} from "@/lib/enums/assessments";
import { resolveCodeTaskType } from "@/lib/helpers/assessments/resolve-code-task-type";
import type { ListAssessmentSetupStepsInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The kind and task type are fixed once created, and there is nothing to pick
// while only one is on offer. A general task has no grader reference to write.
/** The setup wizard's steps for one kind, in order; editing skips the type pickers. */
export function listAssessmentSetupSteps({
  kind,
  mode,
  codeTaskType,
}: ListAssessmentSetupStepsInput): readonly AssessmentSetupStep[] {
  const isCreating = mode === AssessmentSetupMode.Create;
  const hiddenSteps = new Set<AssessmentSetupStep>([
    ...(isCreating && SIMULATION_KIND_ENABLED
      ? []
      : [AssessmentSetupStep.Type]),
    ...(isCreating && CODE_TASK_TYPES_AVAILABLE.length > 1
      ? []
      : [AssessmentSetupStep.TaskType]),
    ...(resolveCodeTaskType(codeTaskType) === CodeTaskType.General
      ? [AssessmentSetupStep.Reference]
      : []),
  ]);
  return ASSESSMENT_KIND_POLICIES[kind].setupSteps.filter(
    (step) => !hiddenSteps.has(step),
  );
}
