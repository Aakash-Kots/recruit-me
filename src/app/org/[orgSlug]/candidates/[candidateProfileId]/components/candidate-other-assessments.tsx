import { CaretRight } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { DashboardAudience } from "@/lib/enums/assessments";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { buildOrgCandidateRoute } from "@/lib/helpers/routes/build-org-route";
import type { AssessmentSummary } from "@/lib/types/assessments";
import type { CandidatePersonRoleCandidate } from "@/lib/types/candidates";
import { AssessmentStatusLabel } from "@/shared-components/assessment-status-label";
import { ListBox, ListBoxRow, ListBoxRows } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateOtherAssessmentsProps = {
  orgSlug: string;
  candidateProfileId: string;
  /** Every assessment but the focused one, in the page's order. */
  assessments: AssessmentSummary[];
  roleCandidates: CandidatePersonRoleCandidate[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Most people only ever take one assessment, so the rest start folded; opening a
// row refocuses the card above rather than leaving the page.
/** The candidate's other assessments, each a link that brings it into focus. */
export function CandidateOtherAssessments({
  orgSlug,
  candidateProfileId,
  assessments,
  roleCandidates,
}: CandidateOtherAssessmentsProps) {
  if (assessments.length === 0) return null;
  const roleNameByRoleCandidateId = new Map(roleCandidates.map((roleCandidate) => [roleCandidate.roleCandidateId, roleCandidate.roleName] as const));

  return (
    <details className="group">
      <summary className="text-muted-foreground hover:text-foreground flex w-fit cursor-pointer list-none items-center gap-1.5 text-sm transition-colors">
        <CaretRight aria-hidden className="size-3.5 transition-transform group-open:rotate-90" />
        Other assessments ({assessments.length})
      </summary>
      <div className="pt-3">
        <ListBox>
          <ListBoxRows>
            {assessments.map((assessment) => {
              const context = [
                roleNameByRoleCandidateId.get(assessment.roleCandidateId) ?? null,
                `issued ${formatCalendarDate(assessment.milestones.invitedAt)}`,
              ].filter((part): part is string => part !== null);
              return (
                <ListBoxRow key={assessment.id} isInteractive>
                  <Link
                    href={buildOrgCandidateRoute({
                      slug: orgSlug,
                      candidateProfileId,
                      assessmentId: assessment.id,
                    })}
                    className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-3"
                  >
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-sm font-medium">{assessment.briefTitle}</span>
                      <span className="text-muted-foreground truncate text-xs">
                        {context.join(" · ")}
                      </span>
                    </span>
                    <AssessmentStatusLabel
                      status={assessment.status}
                      isOverdue={assessment.isOverdue}
                      audience={DashboardAudience.Business}
                    />
                  </Link>
                </ListBoxRow>
              );
            })}
          </ListBoxRows>
        </ListBox>
      </div>
    </details>
  );
}
