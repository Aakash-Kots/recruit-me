import Link from "next/link";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { buildOrgAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type { AssessmentSummary } from "@/lib/types/assessments";
import { Card, CardContent } from "@/shadcn-components/card";
import { AssessmentStatusBadge } from "@/shared-components/assessment-status-badge";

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
            <AssessmentStatusBadge
              status={assessment.status}
              isOverdue={assessment.isOverdue}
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
