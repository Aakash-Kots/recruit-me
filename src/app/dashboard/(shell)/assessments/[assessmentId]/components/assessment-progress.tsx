import { GitCommit, GithubLogo } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { AiKeyCard } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/ai-key-card";
import { AssessmentCountdown } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-countdown";
import { FollowUpCard } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/follow-up-card";
import { OwnHarnessSection } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/own-harness-section";
import { RetryProvisioningButton } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/retry-provisioning-button";
import { SubmitAssessmentForm } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/submit-assessment-form";
import { TimedSubmissionReceipt } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/timed-submission-receipt";
import { SHORT_SHA_LENGTH } from "@/lib/constants/github";
import {
  AssessmentDisclosureVersion,
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentRepositoryStatus,
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { WorkbenchDisclosureKind } from "@/lib/enums/workbench";
import { describeAssessmentHeaderStatus } from "@/lib/helpers/assessments/describe-assessment-header-status";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { buildWorkbenchRoute } from "@/lib/helpers/routes/build-workbench-route";
import type {
  AssessmentCandidateDetail,
  AssessmentDashboard,
} from "@/lib/types/assessments";
import type { HarnessActivity } from "@/lib/types/harness";
import { Alert, AlertDescription, AlertTitle } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import { AssessmentMetricTiles } from "@/shared-components/assessment-metric-tiles";
import { AssessmentRepositoryLink } from "@/shared-components/assessment-repository-link";
import { AssessmentSizeDistribution } from "@/shared-components/assessment-size-distribution";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { StatusDot } from "@/shared-components/status-dot";
import { WorkbenchCoverageNote } from "@/shared-components/workbench-coverage-note";
import { WorkbenchMetricsPanel } from "@/shared-components/workbench-metrics-panel";
import { WorkbenchPromptTimeline } from "@/shared-components/workbench-prompt-timeline";
import { WorkbenchTerminalCommandLog } from "@/shared-components/workbench-terminal-command-log";
import { WorkbenchTranscriptViewer } from "@/shared-components/workbench-transcript-viewer";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentProgressProps = {
  detail: AssessmentCandidateDetail;
  /** Null before any work could have been read from the repository. */
  dashboard: AssessmentDashboard | null;
  /** Non-null only for an own-harness assessment the candidate can connect to. */
  harnessActivity: HarnessActivity | null;
  /** The server's clock when it rendered, which a timed countdown counts against. */
  serverNow: Date;
};

type AssessmentProgressHeaderProps = {
  detail: AssessmentCandidateDetail;
};

type CandidateWorkbenchSectionProps = {
  assessmentId: string;
  dashboard: AssessmentDashboard | null;
};

type CandidateFollowUpSectionProps = {
  detail: AssessmentCandidateDetail;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// A timed row's end is the countdown's to show, so only a take-home keeps the due date here.
function AssessmentProgressHeader({ detail }: AssessmentProgressHeaderProps) {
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
        {detail.dueAt === null || detail.format === AssessmentFormat.Timed ? null : (
          <>
            <span aria-hidden>·</span>
            <span>Due {formatCalendarDate(detail.dueAt)}</span>
          </>
        )}
      </div>
    </div>
  );
}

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

// An attempt with no follow-up pinned, or not yet submitted, shows nothing.
function CandidateFollowUpSection({ detail }: CandidateFollowUpSectionProps) {
  if (detail.followUp === null || detail.followUpDisclosure === null) return null;
  return (
    <FollowUpCard
      assessmentId={detail.id}
      workspaceName={detail.workspaceName}
      followUp={detail.followUp}
      disclosure={detail.followUpDisclosure}
      displayTimeZone={detail.displayTimeZone}
    />
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Everything after acceptance: waiting on the repository, working in it, and
// submitting. The candidate never sees the workspace side of the assessment.
/** The working screen for an assessment past its invitation. */
export function AssessmentProgress({
  detail,
  dashboard,
  harnessActivity,
  serverNow,
}: AssessmentProgressProps) {
  const isTimed = detail.format === AssessmentFormat.Timed;

  // A collected timed assessment shows only its receipt: no tiles or commit card.
  if (
    isTimed &&
    detail.collectionReason !== null &&
    detail.submittedAt !== null
  ) {
    return (
      <div className="flex flex-col gap-6">
        <AssessmentProgressHeader detail={detail} />
        <TimedSubmissionReceipt
          collectionReason={detail.collectionReason}
          submittedAt={detail.submittedAt}
          submissionHeadSha={detail.submissionHeadSha}
          repositoryHtmlUrl={detail.repository?.htmlUrl ?? null}
          displayTimeZone={detail.displayTimeZone}
        />
        <CandidateFollowUpSection detail={detail} />
      </div>
    );
  }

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
      {isTimed &&
      detail.status === AssessmentStatus.InProgress &&
      detail.dueAt !== null ? (
        <AssessmentCountdown
          dueAt={detail.dueAt}
          serverNow={serverNow}
          displayTimeZone={detail.displayTimeZone}
        />
      ) : null}

      <AssessmentProgressHeader detail={detail} />

      <CandidateFollowUpSection detail={detail} />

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
          <PrimaryCtaButton asChild className="cursor-pointer">
            {/* The recorder lives on this page, so a recorded attempt keeps it
                capturing by opening the workbench beside it. */}
            <Link
              href={buildWorkbenchRoute({ assessmentId: detail.id })}
              {...(detail.recordingConsent === null
                ? {}
                : { target: "_blank", rel: "noreferrer" })}
            >
              Open workbench
            </Link>
          </PrimaryCtaButton>
        </div>
      ) : null}

      {isHarnessConnectable && harnessActivity !== null ? (
        <OwnHarnessSection assessmentId={detail.id} activity={harnessActivity} />
      ) : null}

      {detail.aiKey === null ? null : (
        <AiKeyCard
          aiKey={detail.aiKey}
          workspaceName={detail.workspaceName}
          displayTimeZone={detail.displayTimeZone}
        />
      )}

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
            <SubmitAssessmentForm assessmentId={detail.id} />
          </CardContent>
        </Card>
      ) : null}

      {detail.repository !== null && detail.submissionHeadSha !== null ? (
        <Card>
          <CardContent className="flex flex-col gap-3">
            <h2 className="text-sm font-medium">Submitted work</h2>
            <Button variant="outline" asChild className="w-fit cursor-pointer">
              <a
                href={`${detail.repository.htmlUrl}/commit/${detail.submissionHeadSha}`}
                target="_blank"
                rel="noreferrer"
              >
                <GitCommit aria-hidden />
                Commit{" "}
                <span className="font-mono">
                  {detail.submissionHeadSha.slice(0, SHORT_SHA_LENGTH)}
                </span>
              </a>
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
