import Link from "next/link";
import { AssessmentListTiming } from "@/app/org/[orgSlug]/assessments/components/assessment-list-timing";
import {
  AssessmentFormat,
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { buildOrgAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type { AssessmentSummary } from "@/lib/types/assessments";
import { AssessmentStatusLabel } from "@/shared-components/assessment-status-label";
import { ListBoxRow } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentListRowProps = {
  orgSlug: string;
  assessment: AssessmentSummary;
  /** Off where every row is from the same brief, so the title would only repeat. */
  hasBriefTitle: boolean;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One issued assessment in a list box: the candidate, the brief and due date, and where it stands. */
export function AssessmentListRow({
  orgSlug,
  assessment,
  hasBriefTitle,
}: AssessmentListRowProps) {
  const isTimed = assessment.format === AssessmentFormat.Timed;
  // A timed row's due instant is its timing line's to show, with the time left.
  const deadline =
    assessment.status === AssessmentStatus.Ready && assessment.startBy !== null
      ? `start by ${formatCalendarDate(assessment.startBy)}`
      : assessment.dueAt === null || isTimed
        ? null
        : `due ${formatCalendarDate(assessment.dueAt)}`;
  const meta = [hasBriefTitle ? assessment.briefTitle : null, deadline].filter(
    (part) => part !== null,
  );

  return (
    <ListBoxRow isInteractive>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link
          href={buildOrgAssessmentRoute({
            slug: orgSlug,
            assessmentId: assessment.id,
          })}
          className="focus-visible:ring-ring/50 w-fit cursor-pointer rounded-sm font-semibold outline-none hover:underline focus-visible:ring-[3px]"
        >
          {assessment.candidateName}
        </Link>
        {meta.length === 0 ? null : (
          <span className="text-muted-foreground truncate font-mono text-xs">
            {meta.join(" · ")}
          </span>
        )}
        {isTimed ? <AssessmentListTiming assessment={assessment} /> : null}
      </div>
      <AssessmentStatusLabel
        status={assessment.status}
        isOverdue={assessment.isOverdue}
        audience={DashboardAudience.Business}
      />
    </ListBoxRow>
  );
}
