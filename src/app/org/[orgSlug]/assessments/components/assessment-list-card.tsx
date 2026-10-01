import { AssessmentListTiming } from "@/app/org/[orgSlug]/assessments/components/assessment-list-timing";
import { ASSESSMENT_KIND_POLICIES } from "@/lib/constants/assessment-kinds";
import {
  AssessmentFormat,
  AssessmentKind,
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { buildOrgAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type { AssessmentSummary } from "@/lib/types/assessments";
import { AssessmentCard } from "@/shared-components/assessment-card";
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

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Coding tasks are the default, so only a simulation names its kind.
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
    <AssessmentCard
      href={buildOrgAssessmentRoute({
        slug: orgSlug,
        assessmentId: assessment.id,
      })}
      title={assessment.candidateName}
      status={
        <AssessmentStatusLabel
          status={assessment.status}
          isOverdue={assessment.isOverdue}
          audience={DashboardAudience.Business}
        />
      }
    >
      {hasBriefTitle ? (
        <span className="truncate text-sm">{assessment.briefTitle}</span>
      ) : null}
      {assessment.kind === AssessmentKind.Simulation ? (
        <span className="text-muted-foreground text-xs">
          {ASSESSMENT_KIND_POLICIES[assessment.kind].label}
        </span>
      ) : null}
      {deadline === null ? null : (
        <span className="text-muted-foreground font-mono text-xs">
          {deadline}
        </span>
      )}
      {isTimed ? <AssessmentListTiming assessment={assessment} /> : null}
    </AssessmentCard>
  );
}
