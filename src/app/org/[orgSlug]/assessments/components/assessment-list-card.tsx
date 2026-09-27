import Link from "next/link";
import type { ReactNode } from "react";
import { AssessmentListTiming } from "@/app/org/[orgSlug]/assessments/components/assessment-list-timing";
import {
  AssessmentFormat,
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { buildOrgAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type { AssessmentSummary } from "@/lib/types/assessments";
import { Card } from "@/shadcn-components/card";
import { AssessmentStatusLabel } from "@/shared-components/assessment-status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentListCardProps = {
  orgSlug: string;
  assessment: AssessmentSummary;
  /** Off where every card is from the same brief, so the title would only repeat. */
  hasBriefTitle: boolean;
};

type AssessmentListCardsProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One issued assessment as a card linking to it: the candidate, the brief and due date, and where it stands. */
export function AssessmentListCard({
  orgSlug,
  assessment,
  hasBriefTitle,
}: AssessmentListCardProps) {
  const isTimed = assessment.format === AssessmentFormat.Timed;
  // A timed card's due instant is its timing line's to show, with the time left.
  const deadline =
    assessment.status === AssessmentStatus.Ready && assessment.startBy !== null
      ? `start by ${formatCalendarDate(assessment.startBy)}`
      : assessment.dueAt === null || isTimed
        ? null
        : `due ${formatCalendarDate(assessment.dueAt)}`;

  return (
    <Link
      href={buildOrgAssessmentRoute({
        slug: orgSlug,
        assessmentId: assessment.id,
      })}
      className="focus-visible:ring-ring/50 cursor-pointer rounded-xl outline-none focus-visible:ring-[3px]"
    >
      <Card className="hover:border-primary/40 h-full gap-1.5 p-4 transition-colors">
        <div className="flex items-start justify-between gap-3">
          <span className="min-w-0 truncate text-sm font-semibold">
            {assessment.candidateName}
          </span>
          <AssessmentStatusLabel
            status={assessment.status}
            isOverdue={assessment.isOverdue}
            audience={DashboardAudience.Business}
          />
        </div>
        {hasBriefTitle ? (
          <span className="truncate text-sm">{assessment.briefTitle}</span>
        ) : null}
        {deadline === null ? null : (
          <span className="text-muted-foreground font-mono text-xs">{deadline}</span>
        )}
        {isTimed ? <AssessmentListTiming assessment={assessment} /> : null}
      </Card>
    </Link>
  );
}

/** The wrapping grid a list of assessment cards sits in. */
export function AssessmentListCards({ children }: AssessmentListCardsProps) {
  return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{children}</div>;
}
