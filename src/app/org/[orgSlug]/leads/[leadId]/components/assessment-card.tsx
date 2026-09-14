import Link from "next/link";
import { DashboardAudience } from "@/lib/enums/assessments";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { buildOrgAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type { AssessmentSummary } from "@/lib/types/assessments";
import { Card, CardContent } from "@/shadcn-components/card";
import { AssessmentStatusLabel } from "@/shared-components/assessment-status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentCardProps = {
  orgSlug: string;
  assessment: AssessmentSummary;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One assessment issued to this lead, linking to its detail page. */
export function AssessmentCard({ orgSlug, assessment }: AssessmentCardProps) {
  return (
    <Link
      href={buildOrgAssessmentRoute({ slug: orgSlug, assessmentId: assessment.id })}
      className="cursor-pointer"
    >
      <Card className="hover:border-primary/40 transition-colors">
        <CardContent className="flex flex-col gap-1.5">
          <div className="flex items-start justify-between gap-3">
            <span className="text-sm font-medium">{assessment.briefTitle}</span>
            <AssessmentStatusLabel
              status={assessment.status}
              isOverdue={assessment.isOverdue}
              audience={DashboardAudience.Business}
            />
          </div>
          {assessment.dueAt === null ? null : (
            <span className="text-muted-foreground font-mono text-xs">
              Due {formatCalendarDate(assessment.dueAt)}
            </span>
          )}
        </CardContent>
      </Card>
    </Link>
  );
}
