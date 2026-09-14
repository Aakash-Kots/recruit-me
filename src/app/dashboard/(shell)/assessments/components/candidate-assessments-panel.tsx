import { PaperPlaneTilt } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import { DashboardAudience } from "@/lib/enums/assessments";
import { AppRoute } from "@/lib/enums/routes";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import type { AssessmentCandidateSummary } from "@/lib/types/assessments";
import { Card, CardContent } from "@/shadcn-components/card";
import { requireUser } from "@/server/auth";
import { listCandidateAssessments } from "@/server/services/assessments/list-candidate-assessments";
import { AssessmentStatusLabel } from "@/shared-components/assessment-status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentRowProps = {
  assessment: AssessmentCandidateSummary;
};

type AssessmentGroupProps = {
  title: string;
  assessments: AssessmentCandidateSummary[];
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function AssessmentRow({ assessment }: AssessmentRowProps) {
  return (
    <Link
      href={`${AppRoute.Assessments}/${assessment.id}`}
      className="cursor-pointer"
    >
      <Card className="hover:border-primary/40 transition-colors">
        <CardContent className="flex flex-col gap-1.5">
          <div className="flex items-start justify-between gap-3">
            <span className="font-medium">{assessment.briefTitle}</span>
            <AssessmentStatusLabel
              status={assessment.status}
              isOverdue={assessment.isOverdue}
              audience={DashboardAudience.Candidate}
            />
          </div>
          <span className="text-muted-foreground text-sm">
            {assessment.workspaceName}
          </span>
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

function AssessmentGroup({ title, assessments }: AssessmentGroupProps) {
  if (assessments.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-muted-foreground text-sm font-medium">{title}</h2>
      <div className="flex flex-col gap-3">
        {assessments.map((assessment) => (
          <AssessmentRow key={assessment.id} assessment={assessment} />
        ))}
      </div>
    </section>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Everything a candidate is allowed to know about their own assessments and
// nothing from the workspace side: no lead, no stage, no score.
/** The assessments you have been invited to, the open ones first. */
export async function CandidateAssessmentsPanel() {
  const user = await requireUser();
  const assessments = await listCandidateAssessments({ userId: user.id });

  const open = assessments.filter(
    (assessment) => !ASSESSMENT_TERMINAL_STATUSES.includes(assessment.status),
  );
  const closed = assessments.filter((assessment) =>
    ASSESSMENT_TERMINAL_STATUSES.includes(assessment.status),
  );

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Assessments</h1>
        <p className="text-muted-foreground text-sm">
          When a business invites you to build a take-home, it shows up here.
        </p>
      </div>

      {assessments.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
            <PaperPlaneTilt aria-hidden className="text-muted-foreground size-6" />
            <p className="text-sm font-medium">No assessments yet</p>
            <p className="text-muted-foreground max-w-sm text-sm text-pretty">
              Invitations from businesses will appear here, with the brief and
              what you will be building.
            </p>
          </CardContent>
        </Card>
      ) : null}

      <AssessmentGroup title="Open" assessments={open} />
      <AssessmentGroup title="Closed" assessments={closed} />
    </div>
  );
}
