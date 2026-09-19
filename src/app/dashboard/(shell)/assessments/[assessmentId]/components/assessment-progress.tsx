import { ArrowSquareOut, GithubLogo } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { OwnHarnessSection } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/own-harness-section";
import { RetryProvisioningButton } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/retry-provisioning-button";
import { SubmitAssessmentForm } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/submit-assessment-form";
import {
  AssessmentDisclosureVersion,
  AssessmentEnvironment,
  AssessmentRepositoryStatus,
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { WorkbenchDisclosureKind } from "@/lib/enums/workbench";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { buildWorkbenchRoute } from "@/lib/helpers/routes/build-workbench-route";
import type {
  AssessmentCandidateDetail,
  AssessmentDashboard,
  AssessmentPullRequestOption,
} from "@/lib/types/assessments";
import type { HarnessActivity } from "@/lib/types/harness";
import { Alert, AlertDescription, AlertTitle } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import { AssessmentMetricTiles } from "@/shared-components/assessment-metric-tiles";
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

type AssessmentProgressProps = {
  detail: AssessmentCandidateDetail;
  pullRequests: AssessmentPullRequestOption[];
  /** Null before any work could have been read from the repository. */
  dashboard: AssessmentDashboard | null;
  /** Non-null only for an own-harness assessment the candidate can connect to. */
  harnessActivity: HarnessActivity | null;
};

type CandidateWorkbenchSectionProps = {
  assessmentId: string;
  dashboard: AssessmentDashboard | null;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The candidate sees the same panel as the workspace, but only once the work is
// out of their hands: before submission the resolver returns PendingSubmission,
// so live dwell timers can never be gamed against a target they can watch.
function CandidateWorkbenchSection({
  assessmentId,
  dashboard,
}: CandidateWorkbenchSectionProps) {
  if (
    dashboard === null ||
    dashboard.disclosureVersion === AssessmentDisclosureVersion.V1
  ) {
    return null;
  }

  switch (dashboard.workbench.kind) {
    case WorkbenchDisclosureKind.NoActivity:
      return null;
    case WorkbenchDisclosureKind.PendingSubmission:
      return (
        <Card>
          <CardContent className="flex flex-col gap-2">
            <h2 className="text-sm font-medium">How you worked</h2>
            <p className="text-muted-foreground text-sm text-pretty">
              Your workbench activity will be shown here after you submit.
            </p>
          </CardContent>
        </Card>
      );
    case WorkbenchDisclosureKind.Available:
      return (
        <Card>
          <CardContent className="flex flex-col gap-4">
            <h2 className="text-sm font-medium">How you worked</h2>
            <WorkbenchMetricsPanel metrics={dashboard.workbench.metrics} />
            <WorkbenchCoverageNote coverage={dashboard.workbench.coverage} />
            {dashboard.workbench.reasoning === null ? null : (
              <WorkbenchReasoningGraph
                reasoning={dashboard.workbench.reasoning}
              />
            )}
            <WorkbenchPromptTimeline prompts={dashboard.workbench.prompts} />
            <WorkbenchTranscriptViewer
              audience={DashboardAudience.Candidate}
              sessions={dashboard.workbench.sessions}
            />
            <WorkbenchTerminalCommandLog
              audience={DashboardAudience.Candidate}
              assessmentId={assessmentId}
            />
          </CardContent>
        </Card>
      );
  }
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Everything after acceptance: waiting on the repository, working in it, and
// submitting. The candidate never sees the workspace side of the assessment.
/** The working screen for an assessment past its invitation. */
export function AssessmentProgress({
  detail,
  pullRequests,
  dashboard,
  harnessActivity,
}: AssessmentProgressProps) {
  const isAwaitingRepository =
    detail.status === AssessmentStatus.Accepted && detail.repository === null;
  const isAwaitingInvite =
    detail.repository !== null &&
    detail.repository.status === AssessmentRepositoryStatus.Provisioned;
  const isWorkbenchOpenable =
    detail.status === AssessmentStatus.InProgress &&
    detail.environment === AssessmentEnvironment.Workbench;
  const isHarnessConnectable =
    detail.status === AssessmentStatus.InProgress &&
    detail.environment === AssessmentEnvironment.OwnHarness;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground text-xs">
          {detail.workspaceName}
        </span>
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">
            {detail.briefTitle}
          </h1>
          <AssessmentStatusLabel
            status={detail.status}
            isOverdue={detail.isOverdue}
            audience={DashboardAudience.Candidate}
          />
        </div>
        {detail.dueAt === null ? null : (
          <span className="text-muted-foreground font-mono text-xs">
            Due {formatCalendarDate(detail.dueAt)}
          </span>
        )}
      </div>

      {isAwaitingRepository ? (
        <Alert>
          <GithubLogo />
          <AlertTitle>Setting up your repository</AlertTitle>
          <AlertDescription className="flex flex-col gap-3">
            We are creating your private repository and inviting you to it. This
            usually takes a moment — refresh to check.
            <RetryProvisioningButton assessmentId={detail.id} />
          </AlertDescription>
        </Alert>
      ) : null}

      {isWorkbenchOpenable ? (
        <div className="flex">
          <Button asChild className="cursor-pointer">
            <Link href={buildWorkbenchRoute({ assessmentId: detail.id })}>
              Open workbench
            </Link>
          </Button>
        </div>
      ) : null}

      {isHarnessConnectable && harnessActivity !== null ? (
        <OwnHarnessSection assessmentId={detail.id} activity={harnessActivity} />
      ) : null}

      {detail.repository === null ? null : (
        <Card>
          <CardContent className="flex flex-col gap-3">
            <h2 className="text-sm font-medium">Your repository</h2>
            <AssessmentRepositoryLink repository={detail.repository} />
            {isAwaitingInvite ? (
              <p className="text-muted-foreground text-sm text-pretty">
                Accept the invitation on GitHub to start working. Check your
                email or the repository page for the invite.
              </p>
            ) : null}
          </CardContent>
        </Card>
      )}

      {dashboard === null ? null : (
        <Card>
          <CardContent className="flex flex-col gap-4">
            <h2 className="text-sm font-medium">
              What {detail.workspaceName} can see right now
            </h2>
            <AssessmentMetricTiles metrics={dashboard.metrics} />
            <AssessmentSizeDistribution metrics={dashboard.metrics} />
          </CardContent>
        </Card>
      )}

      <CandidateWorkbenchSection
        assessmentId={detail.id}
        dashboard={dashboard}
      />

      {detail.status === AssessmentStatus.InProgress ? (
        <Card>
          <CardContent className="flex flex-col gap-3">
            <h2 className="text-sm font-medium">Submit your work</h2>
            <SubmitAssessmentForm
              assessmentId={detail.id}
              pullRequests={pullRequests}
            />
          </CardContent>
        </Card>
      ) : null}

      {detail.repository !== null &&
      detail.submissionPullRequestNumber !== null ? (
        <Card>
          <CardContent className="flex flex-col gap-3">
            <h2 className="text-sm font-medium">Submitted work</h2>
            <Button variant="outline" asChild className="w-fit cursor-pointer">
              <a
                href={`${detail.repository.htmlUrl}/pull/${detail.submissionPullRequestNumber}`}
                target="_blank"
                rel="noreferrer"
              >
                <ArrowSquareOut aria-hidden />
                Pull request #{detail.submissionPullRequestNumber}
              </a>
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
