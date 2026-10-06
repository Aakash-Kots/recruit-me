import { AssessmentSetupPageSkeleton } from "@/app/org/[orgSlug]/components/assessment-setup-page-skeleton";
import { AssessmentKind, AssessmentSetupMode } from "@/lib/enums/assessments";
import { listAssessmentSetupChapters } from "@/lib/helpers/assessments/list-assessment-setup-chapters";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the new-assessment setup page while it loads. */
export default function NewRoleAssessmentLoading() {
  return (
    <AssessmentSetupPageSkeleton
      hasHeader={false}
      chapterCount={
        listAssessmentSetupChapters({
          kind: AssessmentKind.Code,
          mode: AssessmentSetupMode.Create,
          codeTaskType: null,
        }).length
      }
    />
  );
}
