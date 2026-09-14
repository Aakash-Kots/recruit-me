import { PaperPlaneTilt } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import { DashboardAudience } from "@/lib/enums/assessments";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { buildOrgAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type { AssessmentSummary } from "@/lib/types/assessments";
import { Card, CardContent } from "@/shadcn-components/card";
import { requireWorkspace } from "@/server/organizations";
import { listOrganizationAssessments } from "@/server/services/assessments/list-organization-assessments";
import { AssessmentStatusLabel } from "@/shared-components/assessment-status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentsPanelProps = {
  orgSlug: string;
};

type AssessmentCardProps = {
  orgSlug: string;
  assessment: AssessmentSummary;
};

type AssessmentGroupProps = {
  orgSlug: string;
  title: string;
  assessments: AssessmentSummary[];
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function AssessmentRow({ orgSlug, assessment }: AssessmentCardProps) {
  return (
    <Link
      href={buildOrgAssessmentRoute({ slug: orgSlug, assessmentId: assessment.id })}
      className="cursor-pointer"
    >
      <Card className="hover:border-primary/40 transition-colors">
        <CardContent className="flex flex-col gap-1.5">
          <div className="flex items-start justify-between gap-3">
            <span className="font-medium">{assessment.candidateName}</span>
            <AssessmentStatusLabel
              status={assessment.status}
              isOverdue={assessment.isOverdue}
              audience={DashboardAudience.Business}
            />
          </div>
          <span className="text-muted-foreground text-sm">
            {assessment.briefTitle}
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

function AssessmentGroup({ orgSlug, title, assessments }: AssessmentGroupProps) {
  if (assessments.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-muted-foreground text-sm font-medium">{title}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {assessments.map((assessment) => (
          <AssessmentRow
            key={assessment.id}
            orgSlug={orgSlug}
            assessment={assessment}
          />
        ))}
      </div>
    </section>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace's assessments, the live ones ahead of the closed ones. */
export async function AssessmentsPanel({ orgSlug }: AssessmentsPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const assessments = await listOrganizationAssessments({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  });

  const live = assessments.filter(
    (assessment) => !ASSESSMENT_TERMINAL_STATUSES.includes(assessment.status),
  );
  const closed = assessments.filter((assessment) =>
    ASSESSMENT_TERMINAL_STATUSES.includes(assessment.status),
  );

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Assessments</h1>

      {assessments.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
            <PaperPlaneTilt aria-hidden className="text-muted-foreground size-6" />
            <p className="text-sm font-medium">No assessments yet</p>
            <p className="text-muted-foreground max-w-sm text-sm text-pretty">
              Issue a brief to a lead from their page to invite them to an
              assessment. It will appear here once you do.
            </p>
          </CardContent>
        </Card>
      ) : null}

      <AssessmentGroup orgSlug={orgSlug} title="Live" assessments={live} />
      <AssessmentGroup orgSlug={orgSlug} title="Closed" assessments={closed} />
    </div>
  );
}
