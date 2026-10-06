import { AssessmentSetupPageSkeleton } from "@/app/org/[orgSlug]/components/assessment-setup-page-skeleton";
import { AssessmentKind, AssessmentSetupMode } from "@/lib/enums/assessments";
import { listAssessmentSetupChapters } from "@/lib/helpers/assessments/list-assessment-setup-chapters";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the assessment's setup page while it loads. */
export default function RoleAssessmentLoading() {
  return (
    <AssessmentSetupPageSkeleton
      hasHeader={true}
      chapterCount={
        listAssessmentSetupChapters({
          kind: AssessmentKind.Code,
          mode: AssessmentSetupMode.Edit,
          codeTaskType: null,
        }).length
      }
    />
  );
}
