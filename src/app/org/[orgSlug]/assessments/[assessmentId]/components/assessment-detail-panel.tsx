import { Warning } from "@phosphor-icons/react/ssr";
import { notFound } from "next/navigation";
import Link from "next/link";
import { CancelAssessmentButton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/cancel-assessment-button";
import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { buildOrgLeadRoute } from "@/lib/helpers/routes/build-org-route";
import type { AssessmentBusinessDetail } from "@/lib/types/assessments";
import { Alert, AlertDescription, AlertTitle } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import { requireWorkspace } from "@/server/organizations";
import { loadBusinessAssessment } from "@/server/services/assessments/load-assessment";
import { AssessmentMilestones } from "@/shared-components/assessment-milestones";
import { AssessmentRepositoryLink } from "@/shared-components/assessment-repository-link";
import { AssessmentStatusBadge } from "@/shared-components/assessment-status-badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentDetailPanelProps = {
  orgSlug: string;
  assessmentId: string;
};

type SubmissionRowProps = {
  detail: AssessmentBusinessDetail;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Links straight into the repository's pull request rather than restating its
// contents: the workspace reads the work on GitHub, and 07 adds the metrics.
function SubmissionRow({ detail }: SubmissionRowProps) {
  if (detail.submissionPullRequestNumber === null || detail.repository === null) {
    return null;
  }

  return (
    <Button asChild variant="outline" className="w-fit cursor-pointer">
      <a
        href={`${detail.repository.htmlUrl}/pull/${detail.submissionPullRequestNumber}`}
        target="_blank"
        rel="noreferrer"
      >
        Submitted pull request #{detail.submissionPullRequestNumber}
      </a>
    </Button>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates access, reads the assessment, and lays out its milestones and links. */
export async function AssessmentDetailPanel({
  orgSlug,
  assessmentId,
}: AssessmentDetailPanelProps) {
  const workspace = await requireWorkspace(orgSlug);

  const detail = await loadBusinessAssessment({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
    assessmentId,
  }).catch((error: unknown) => {
    if (error instanceof AssessmentNotFoundError) notFound();
    throw error;
  });

  const isManager = ORGANIZATION_MANAGER_ROLES.includes(workspace.role);
  const isTerminal = ASSESSMENT_TERMINAL_STATUSES.includes(detail.status);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">
            {detail.candidateName}
          </h1>
          <AssessmentStatusBadge
            status={detail.status}
            isOverdue={detail.isOverdue}
          />
        </div>
        <span className="text-muted-foreground text-sm">
          {detail.briefTitle} · brief v{detail.briefVersion}
        </span>
        <Link
          href={buildOrgLeadRoute({ slug: orgSlug, leadId: detail.leadId })}
          className="text-primary w-fit cursor-pointer text-sm hover:underline"
        >
          View the lead
        </Link>
      </div>

      {detail.provisioningError === null ? null : (
        <Alert variant="destructive">
          <Warning />
          <AlertTitle>Provisioning failed</AlertTitle>
          <AlertDescription>{detail.provisioningError}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-sm font-medium">Timeline</h2>
          <AssessmentMilestones milestones={detail.milestones} />
          {detail.dueAt === null ? null : (
            <span className="text-muted-foreground font-mono text-xs">
              Due {formatCalendarDate(detail.dueAt)}
            </span>
          )}
        </CardContent>
      </Card>

      {detail.repository === null ? null : (
        <Card>
          <CardContent className="flex flex-col gap-3">
            <h2 className="text-sm font-medium">Repository</h2>
            <AssessmentRepositoryLink repository={detail.repository} />
            <SubmissionRow detail={detail} />
          </CardContent>
        </Card>
      )}

      {isManager && !isTerminal ? (
        <CancelAssessmentButton
          organizationId={workspace.organizationId}
          assessmentId={detail.id}
        />
      ) : null}
    </div>
  );
}
