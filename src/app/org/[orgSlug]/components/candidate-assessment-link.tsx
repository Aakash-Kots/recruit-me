import Link from "next/link";
import { DashboardAudience } from "@/lib/enums/assessments";
import { buildOrgAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type { AssessmentSummary } from "@/lib/types/assessments";
import { AssessmentStatusLabel } from "@/shared-components/assessment-status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateAssessmentLinkProps = {
  orgSlug: string;
  assessment: AssessmentSummary;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One assessment's status pill, linking through to the assessment. */
export function CandidateAssessmentLink({ orgSlug, assessment }: CandidateAssessmentLinkProps) {
  return (
    <Link
      href={buildOrgAssessmentRoute({ slug: orgSlug, assessmentId: assessment.id })}
      aria-label={`Assessment: ${assessment.briefTitle}`}
      title={assessment.briefTitle}
      className="focus-visible:ring-ring/50 cursor-pointer rounded-full outline-none focus-visible:ring-[3px]"
    >
      <AssessmentStatusLabel
        status={assessment.status}
        isOverdue={assessment.isOverdue}
        audience={DashboardAudience.Business}
      />
    </Link>
  );
}
