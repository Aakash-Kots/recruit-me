import { AssessmentSetupPageSkeleton } from "@/app/org/[orgSlug]/components/assessment-setup-page-skeleton";
import { AssessmentKind, AssessmentSetupMode } from "@/lib/enums/assessments";
import { listAssessmentSetupSteps } from "@/lib/helpers/assessments/list-assessment-setup-steps";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the new-assessment setup page while it loads. */
export default function NewRoleAssessmentLoading() {
  return (
    <AssessmentSetupPageSkeleton
      stepCount={
        listAssessmentSetupSteps({
          kind: AssessmentKind.Code,
          mode: AssessmentSetupMode.Create,
        }).length
      }
    />
  );
}
