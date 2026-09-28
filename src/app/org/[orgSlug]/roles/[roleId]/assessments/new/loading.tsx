import { AssessmentSetupPageSkeleton } from "@/app/org/[orgSlug]/components/assessment-setup-page-skeleton";
import { ASSESSMENT_CREATE_SETUP_STEPS } from "@/lib/constants/assessments";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the new-assessment setup page while it loads. */
export default function NewRoleAssessmentLoading() {
  return <AssessmentSetupPageSkeleton stepCount={ASSESSMENT_CREATE_SETUP_STEPS.length} />;
}
