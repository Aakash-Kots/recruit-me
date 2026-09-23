import { Pulse, Warning } from "@phosphor-icons/react/ssr";
import { notFound } from "next/navigation";
import Link from "next/link";
import { AssessmentBriefPanel } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-brief-panel";
import { CancelAssessmentButton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/cancel-assessment-button";
import { CompleteAssessmentForm } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/complete-assessment-form";
import { HumanReviewForm } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/human-review-form";
import { HumanReviewSummary } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/human-review-summary";
import { PullRequestTable } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/pull-request-table";
import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import {
  AssessmentDisclosureVersion,
  AssessmentStatus,
  AssessmentView,
} from "@/lib/enums/assessments";
import { DashboardAudience } from "@/lib/enums/assessments";
import { WorkbenchDisclosureKind } from "@/lib/enums/workbench";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { isInstrumentedEnvironment } from "@/lib/helpers/assessments/is-instrumented-environment";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import {
  buildOrgAssessmentRoute,
  buildOrgBriefRoute,
  buildOrgLeadRoute,
} from "@/lib/helpers/routes/build-org-route";
import type {
  AssessmentBusinessDetail,
  AssessmentDashboard,
  AssessmentHumanReviewBoard,
  AssessmentPullRequestView,
} from "@/lib/types/assessments";
import { Alert, AlertDescription, AlertTitle } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import { requireWorkspace } from "@/server/organizations";
import { loadBrief } from "@/server/services/assessment-briefs/load-brief";
import { loadBusinessAssessmentDashboard } from "@/server/services/assessment-activity/load-assessment-dashboard";
import { listAssessmentPullRequestViews } from "@/server/services/assessment-activity/list-pull-requests";
import { loadBusinessAssessment } from "@/server/services/assessments/load-assessment";
import { loadAssessmentHumanReview } from "@/server/services/assessments/load-human-review";
import { AssessmentMetricTiles } from "@/shared-components/assessment-metric-tiles";
import { AssessmentMilestones } from "@/shared-components/assessment-milestones";
import { AssessmentRepositoryLink } from "@/shared-components/assessment-repository-link";
import { AssessmentSizeDistribution } from "@/shared-components/assessment-size-distribution";
import { AssessmentStatusLabel } from "@/shared-components/assessment-status-label";
import { WorkbenchCoverageNote } from "@/shared-components/workbench-coverage-note";
import { WorkbenchMetricsPanel } from "@/shared-components/workbench-metrics-panel";
import { WorkbenchPromptTimeline } from "@/shared-components/workbench-prompt-timeline";
import { WorkbenchReasoningGraph } from "@/shared-components/workbench-reasoning-graph";
import { WorkbenchTerminalCommandLog } from "@/shared-components/workbench-terminal-command-log";
import { WorkbenchTranscriptViewer } from "@/shared-components/workbench-transcript-viewer";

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

type ActivitySectionProps = {
  dashboard: AssessmentDashboard;
  pullRequests: AssessmentPullRequestView[];
};

type WorkbenchSectionProps = {
  organizationId: string;
  assessmentId: string;
  dashboard: AssessmentDashboard;
};

type ReviewSectionProps = {
  organizationId: string;
  detail: AssessmentBusinessDetail;
  board: AssessmentHumanReviewBoard;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Links straight into the submission rather than restating it: the metrics below
// say what was built, and the diff itself is only readable on GitHub.
function SubmissionRow({ detail }: SubmissionRowProps) {
  if (
    detail.submissionPullRequestNumber === null ||
    detail.repository === null
  ) {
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

// The tiles and the distribution are rendered even before any work lands: the
// dashes are the honest reading of an empty repository, and a missing section
// would read as a page that has not loaded.
function ActivitySection({ dashboard, pullRequests }: ActivitySectionProps) {
  return (
    <>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-sm font-medium">What they built</h2>
          <AssessmentMetricTiles metrics={dashboard.metrics} />
          <AssessmentSizeDistribution metrics={dashboard.metrics} />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-sm font-medium">Pull requests</h2>
          <PullRequestTable pullRequests={pullRequests} />
        </CardContent>
      </Card>
    </>
  );
}

// Every behavioral disclosure (V2 workbench, V3 own-harness) carries the mirror,
// and only its Available branch has numbers to show; V1 renders nothing.
function WorkbenchSection({
  organizationId,
  assessmentId,
  dashboard,
}: WorkbenchSectionProps) {
  if (
    dashboard.disclosureVersion === AssessmentDisclosureVersion.V1 ||
    dashboard.workbench.kind !== WorkbenchDisclosureKind.Available
  ) {
    return null;
  }

  const { workbench } = dashboard;
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <h2 className="text-sm font-medium">How they worked</h2>
        <WorkbenchMetricsPanel metrics={workbench.metrics} />
        <WorkbenchCoverageNote coverage={workbench.coverage} />
        {workbench.reasoning === null ? null : (
          <WorkbenchReasoningGraph reasoning={workbench.reasoning} />
        )}
        <WorkbenchPromptTimeline prompts={workbench.prompts} />
        <WorkbenchTranscriptViewer
          audience={DashboardAudience.Business}
          organizationId={organizationId}
          assessmentId={assessmentId}
          sessions={workbench.sessions}
        />
        <WorkbenchTerminalCommandLog
          audience={DashboardAudience.Business}
          organizationId={organizationId}
          assessmentId={assessmentId}
        />
      </CardContent>
    </Card>
  );
}

// Scoring stops at completion, so the form is gone once the decision is made and
// only the sheets that produced it remain.
function ReviewSection({ organizationId, detail, board }: ReviewSectionProps) {
  return (
    <>
      {detail.status === AssessmentStatus.Submitted ? (
        <Card>
          <CardContent className="flex flex-col gap-4">
            <h2 className="text-sm font-medium">Your scores</h2>
            <HumanReviewForm
              organizationId={organizationId}
              assessmentId={detail.id}
              board={board}
            />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-sm font-medium">Review</h2>
          <HumanReviewSummary board={board} />
        </CardContent>
      </Card>

      {detail.status === AssessmentStatus.Submitted ? (
        <Card>
          <CardContent className="flex flex-col gap-4">
            <h2 className="text-sm font-medium">Complete</h2>
            <CompleteAssessmentForm
              organizationId={organizationId}
              assessmentId={detail.id}
              stages={detail.stages}
              hasCompleteScoreSet={board.hasCompleteScoreSet}
            />
          </CardContent>
        </Card>
      ) : null}
    </>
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

  const [dashboard, pullRequests, board, brief] = await Promise.all([
    loadBusinessAssessmentDashboard({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
      assessmentId,
    }),
    listAssessmentPullRequestViews({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
      assessmentId,
    }),
    loadAssessmentHumanReview({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
      assessmentId,
    }),
    loadBrief({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
      briefId: detail.briefId,
    }),
  ]);

  const isManager = ORGANIZATION_MANAGER_ROLES.includes(workspace.role);
  const isTerminal = ASSESSMENT_TERMINAL_STATUSES.includes(detail.status);

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">
            {detail.candidateName}
          </h1>
          <AssessmentStatusLabel
            status={detail.status}
            isOverdue={detail.isOverdue}
            audience={DashboardAudience.Business}
          />
        </div>
        <span className="text-muted-foreground text-sm">
          {isManager ? (
            <Link
              href={buildOrgBriefRoute({ slug: orgSlug, briefId: detail.briefId })}
              className="text-primary cursor-pointer hover:underline"
            >
              {detail.briefTitle}
            </Link>
          ) : (
            detail.briefTitle
          )}{" "}
          · brief v{detail.briefVersion}
        </span>
        <Link
          href={buildOrgLeadRoute({ slug: orgSlug, leadId: detail.leadId })}
          className="text-primary w-fit cursor-pointer text-sm hover:underline"
        >
          View the lead
        </Link>
        {isInstrumentedEnvironment(detail.environment) ? (
          <Link
            href={buildOrgAssessmentRoute({
              slug: orgSlug,
              assessmentId: detail.id,
              view: AssessmentView.Events,
            })}
            className="text-primary flex w-fit cursor-pointer items-center gap-1.5 text-sm hover:underline"
          >
            <Pulse aria-hidden className="size-3.5" />
            Workbench events
          </Link>
        ) : null}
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
          {detail.status === AssessmentStatus.Invited &&
          detail.invitation !== null ? (
            <span className="text-muted-foreground font-mono text-xs">
              Invitation expires{" "}
              {formatDateTime({
                value: detail.invitation.expiresAt,
                timeZone: detail.invitation.timeZone,
              })}
            </span>
          ) : null}
          {detail.dueAt === null ? null : (
            <span className="text-muted-foreground font-mono text-xs">
              Due{" "}
              {formatDateTime({
                value: detail.dueAt,
                timeZone: detail.displayTimeZone,
              })}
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

      <AssessmentBriefPanel
        briefTitle={detail.briefTitle}
        briefVersion={detail.briefVersion}
        body={brief.body}
      />

      {detail.repository === null ? null : (
        <ActivitySection dashboard={dashboard} pullRequests={pullRequests} />
      )}

      <WorkbenchSection
        organizationId={workspace.organizationId}
        assessmentId={detail.id}
        dashboard={dashboard}
      />

      {detail.status === AssessmentStatus.Submitted ||
      detail.status === AssessmentStatus.Completed ? (
        <ReviewSection
          organizationId={workspace.organizationId}
          detail={detail}
          board={board}
        />
      ) : null}

      {isManager && !isTerminal ? (
        <CancelAssessmentButton
          organizationId={workspace.organizationId}
          assessmentId={detail.id}
        />
      ) : null}
    </div>
  );
}
