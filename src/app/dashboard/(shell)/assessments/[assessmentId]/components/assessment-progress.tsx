import { AssessmentProgressHeader } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress-header";
import { AssessmentWorkScreen } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-work-screen";
import { CandidateWorkbenchSection } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/candidate-workbench-section";
import { FollowUpCard } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/follow-up-card";
import { RepositorySetupProgress } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/repository-setup-progress";
import { SubmissionReceipt } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/submission-receipt";
import {
  AssessmentRepositoryStatus,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import type {
  AssessmentDashboard,
  CodeAssessmentCandidateDetail,
} from "@/lib/types/assessments";
import type { HarnessActivity } from "@/lib/types/harness";
import { Card, CardContent } from "@/shadcn-components/card";
import { AssessmentMetricTiles } from "@/shared-components/assessment-metric-tiles";
import { AssessmentRepositoryLink } from "@/shared-components/assessment-repository-link";
import { AssessmentSizeDistribution } from "@/shared-components/assessment-size-distribution";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentProgressProps = {
  detail: CodeAssessmentCandidateDetail;
  /** Null before any work could have been read from the repository. */
  dashboard: AssessmentDashboard | null;
  /** Non-null only for an own-harness assessment the candidate can connect to. */
  harnessActivity: HarnessActivity | null;
  /** The server's clock when it rendered, which a timed countdown counts against. */
  serverNow: Date;
};

type CandidateFollowUpSectionProps = {
  detail: CodeAssessmentCandidateDetail;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// An attempt with no follow-up pinned, or not yet submitted, shows nothing.
function CandidateFollowUpSection({ detail }: CandidateFollowUpSectionProps) {
  if (detail.followUp === null || detail.followUpDisclosure === null)
    return null;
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

// Everything after acceptance: waiting on the repository, the working screen,
// and the submitted record. The candidate never sees the workspace side.
/** The screen for an assessment past its invitation. */
export function AssessmentProgress({
  detail,
  dashboard,
  harnessActivity,
  serverNow,
}: AssessmentProgressProps) {
  if (detail.status === AssessmentStatus.InProgress) {
    return (
      <AssessmentWorkScreen
        detail={detail}
        dashboard={dashboard}
        harnessActivity={harnessActivity}
        serverNow={serverNow}
      />
    );
  }

  // A submitted attempt is out of the candidate's hands, so it shows only its receipt.
  if (detail.submittedAt !== null) {
    return (
      <div className="flex flex-1 flex-col gap-6">
        <SubmissionReceipt
          kind={detail.kind}
          workspaceName={detail.workspaceName}
          briefTitle={detail.briefTitle}
          collectionReason={detail.collectionReason}
          submittedAt={detail.submittedAt}
          submissionHeadSha={detail.submissionHeadSha}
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

  return (
    <div className="flex flex-col gap-6">
      <AssessmentProgressHeader detail={detail} />

      {isAwaitingRepository ? (
        <RepositorySetupProgress
          assessmentId={detail.id}
          environment={detail.environment}
          hasFailed={detail.hasProvisioningFailed}
        />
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
    </div>
  );
}
