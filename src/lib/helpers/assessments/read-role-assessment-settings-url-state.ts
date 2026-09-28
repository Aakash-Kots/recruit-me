import { ASSESSMENT_EDIT_SETUP_STEPS } from "@/lib/constants/assessments";
import { AssessmentSetupStep, RoleAssessmentSettingsOrigin } from "@/lib/enums/assessments";
import type {
  RoleAssessmentSettingsRawSearchParams,
  RoleAssessmentSettingsUrlState,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Opens on timing by default, the format being already chosen; a step editing
// doesn't walk, like the name, falls back to it too.
/** A role assessment settings page's step and return page, read from its raw search params. */
export function readRoleAssessmentSettingsUrlState({
  step,
  from,
}: RoleAssessmentSettingsRawSearchParams): RoleAssessmentSettingsUrlState {
  return {
    step:
      ASSESSMENT_EDIT_SETUP_STEPS.find((entry) => entry === step) ??
      AssessmentSetupStep.Timing,
    from:
      Object.values(RoleAssessmentSettingsOrigin).find((entry) => entry === from) ??
      RoleAssessmentSettingsOrigin.Editor,
  };
}
