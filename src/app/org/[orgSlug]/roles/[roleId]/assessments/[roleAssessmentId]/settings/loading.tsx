import { AssessmentSetupPageSkeleton } from "@/app/org/[orgSlug]/components/assessment-setup-page-skeleton";
import { ASSESSMENT_EDIT_SETUP_STEPS } from "@/lib/constants/assessments";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like an assessment's delivery settings page while it loads. */
export default function RoleAssessmentSettingsLoading() {
  return <AssessmentSetupPageSkeleton stepCount={ASSESSMENT_EDIT_SETUP_STEPS.length} />;
}
