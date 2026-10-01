import {
  AssessmentSetupMode,
  AssessmentSetupStep,
  RoleAssessmentSettingsOrigin,
} from "@/lib/enums/assessments";
import { listAssessmentSetupSteps } from "@/lib/helpers/assessments/list-assessment-setup-steps";
import type {
  ReadRoleAssessmentSettingsUrlStateInput,
  RoleAssessmentSettingsUrlState,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Opens on timing by default, the format being already chosen; a step editing
// this kind doesn't walk, like the name, falls back to it too.
/** A role assessment settings page's step and return page, read from its raw search params. */
export function readRoleAssessmentSettingsUrlState({
  step,
  from,
  kind,
}: ReadRoleAssessmentSettingsUrlStateInput): RoleAssessmentSettingsUrlState {
  return {
    step:
      listAssessmentSetupSteps({
        kind,
        mode: AssessmentSetupMode.Edit,
      }).find((entry) => entry === step) ?? AssessmentSetupStep.Timing,
    from:
      Object.values(RoleAssessmentSettingsOrigin).find(
        (entry) => entry === from,
      ) ?? RoleAssessmentSettingsOrigin.Editor,
  };
}
