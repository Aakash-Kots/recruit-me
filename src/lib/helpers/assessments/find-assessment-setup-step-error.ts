import { ROLE_ASSESSMENT_SETTING_SETUP_STEPS } from "@/lib/constants/assessments";
import type { AssessmentSetupStep } from "@/lib/enums/assessments";
import type { FindAssessmentSetupStepErrorInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SETTING_SETUP_STEPS: ReadonlyMap<string, AssessmentSetupStep> = new Map(
  Object.entries(ROLE_ASSESSMENT_SETTING_SETUP_STEPS),
);

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A problem no step in this flow edits still counts everywhere, so it is never
// stepped past with nowhere left to fix it.
/** The first settings problem the given setup step can fix, or null when it has none. */
export function findAssessmentSetupStepError({
  issues,
  step,
  steps,
}: FindAssessmentSetupStepErrorInput): string | null {
  const blockingIssue = issues.find((issue) => {
    const field = issue.path[0];
    const fieldStep =
      typeof field === "string" ? SETTING_SETUP_STEPS.get(field) : undefined;
    return (
      fieldStep === undefined ||
      fieldStep === step ||
      !steps.includes(fieldStep)
    );
  });
  return blockingIssue?.message ?? null;
}
