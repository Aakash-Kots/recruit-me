import { AssessmentFormat, DashboardAudience } from "@/lib/enums/assessments";
import { describeAssessmentHeaderStatus } from "@/lib/helpers/assessments/describe-assessment-header-status";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import type { AssessmentCandidateDetail } from "@/lib/types/assessments";
import { StatusDot } from "@/shared-components/status-dot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentProgressHeaderProps = {
  detail: AssessmentCandidateDetail;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A timed row's end is the countdown's to show, so only a take-home keeps the due date here.
/** The candidate's assessment heading: workspace, brief title, status, and a take-home's due date. */
export function AssessmentProgressHeader({
  detail,
}: AssessmentProgressHeaderProps) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted-foreground text-xs">
        {detail.workspaceName}
      </span>
      <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight">
        {detail.briefTitle}
      </h1>
      <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <StatusDot
          {...describeAssessmentHeaderStatus({
            status: detail.status,
            isOverdue: detail.isOverdue,
            audience: DashboardAudience.Candidate,
          })}
        />
        {detail.dueAt === null ||
        detail.format === AssessmentFormat.Timed ? null : (
          <>
            <span aria-hidden>·</span>
            <span>Due {formatCalendarDate(detail.dueAt)}</span>
          </>
        )}
      </div>
    </div>
  );
}
