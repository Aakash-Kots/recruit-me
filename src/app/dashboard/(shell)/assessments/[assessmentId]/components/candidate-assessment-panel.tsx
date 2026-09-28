import { notFound } from "next/navigation";
import { AssessmentAcceptance } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-acceptance";
import { AssessmentProgress } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress";
import { AssessmentStartScreen } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-start-screen";
import { FollowUpAcceptanceNotice } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/follow-up-acceptance-notice";
import { ASSESSMENT_MIRRORED_STATUSES } from "@/lib/constants/assessments";
import {
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { resolveFollowUpRefreshAt } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-refresh-at";
import { resolveNextRefreshAt } from "@/lib/helpers/assessments/resolve-next-refresh-at";
import type { AssessmentDashboard } from "@/lib/types/assessments";
import type { HarnessActivity } from "@/lib/types/harness";
import { requireUser } from "@/server/auth";
import { loadCandidateAssessmentDashboard } from "@/server/services/assessment-activity/load-assessment-dashboard";
import { loadCandidateAssessment } from "@/server/services/assessments/load-assessment";
import { loadHarnessActivity } from "@/server/services/harness/load-harness-activity";
import { AssessmentVisibilityDisclosure } from "@/shared-components/assessment-visibility-disclosure";
import { MarkdownContent } from "@/shared-components/markdown-content";
import { RefreshAtInstant } from "@/shared-components/refresh-at-instant";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateAssessmentPanelProps = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// An assessment belonging to another candidate and one that never existed are
// the same answer, so an id cannot be used to probe for other people's work.
/** Gates access, reads the assessment, and shows the screen for its status. */
export async function CandidateAssessmentPanel({
  assessmentId,
}: CandidateAssessmentPanelProps) {
  const user = await requireUser();
  const detail = await loadCandidateAssessment({
    userId: user.id,
    assessmentId,
  }).catch((error: unknown) => {
    if (error instanceof AssessmentNotFoundError) notFound();
    throw error;
  });
  const serverNow = new Date();
  // Mounted in every branch, so a ready row flips to expired, a running one to
  // its receipt, and an open follow-up to closed without a reload.
  const refreshAtInstant = (
    <RefreshAtInstant
      instant={
        resolveNextRefreshAt({ assessment: detail, now: serverNow }) ??
        resolveFollowUpRefreshAt({ followUp: detail.followUp, now: serverNow })
      }
      serverNow={serverNow}
    />
  );

  if (detail.status === AssessmentStatus.Invited) {
    return (
      <div className="flex w-full flex-col gap-6">
        {refreshAtInstant}
        <AssessmentAcceptance
          assessmentId={detail.id}
          workspaceName={detail.workspaceName}
          briefTitle={detail.briefTitle}
          expectedHours={detail.expectedHours}
          deadlineDays={detail.deadlineDays}
          timedFormat={
            detail.format === AssessmentFormat.Timed &&
            detail.timeLimitMinutes !== null
              ? {
                  timeLimitMinutes: detail.timeLimitMinutes,
                  startWindowHours: detail.startWindowHours,
                }
              : null
          }
          invitationExpiresAt={detail.invitationExpiresAt}
          dueAt={detail.dueAt}
          displayTimeZone={detail.displayTimeZone}
          hasLinkedGithub={detail.hasLinkedGithub}
          environment={detail.environment}
          briefBody={
            detail.briefBody.trim() === "" ? null : (
              <MarkdownContent content={detail.briefBody} />
            )
          }
          disclosure={
            <AssessmentVisibilityDisclosure
              workspaceName={detail.workspaceName}
              disclosure={detail.disclosure}
            />
          }
          recordingConsent={detail.recordingConsent}
          followUpNotice={
            detail.pinnedFollowUp === null ||
            detail.followUpDisclosure === null ? null : (
              <FollowUpAcceptanceNotice
                workspaceName={detail.workspaceName}
                pinnedFollowUp={detail.pinnedFollowUp}
                disclosure={detail.followUpDisclosure}
              />
            )
          }
        />
      </div>
    );
  }

  // A ready row is always timed; the limit check only narrows the type.
  if (
    detail.status === AssessmentStatus.Ready &&
    detail.timeLimitMinutes !== null
  ) {
    return (
      <div className="flex w-full flex-col gap-6">
        {refreshAtInstant}
        <AssessmentStartScreen
          assessmentId={detail.id}
          workspaceName={detail.workspaceName}
          briefTitle={detail.briefTitle}
          isOverdue={detail.isOverdue}
          timeLimitMinutes={detail.timeLimitMinutes}
          startBy={detail.startBy}
          displayTimeZone={detail.displayTimeZone}
          environment={detail.environment}
          repository={detail.repository}
          startEligibility={detail.startEligibility}
        />
      </div>
    );
  }

  // Nothing has been read from the repository before work starts, so the mirror
  // is absent rather than a card full of dashes.
  const dashboard: AssessmentDashboard | null =
    ASSESSMENT_MIRRORED_STATUSES.includes(detail.status)
      ? await loadCandidateAssessmentDashboard({
          userId: user.id,
          assessmentId,
        })
      : null;

  // Only own-harness assessments have a connect card, and only while in progress;
  // every other environment threads null so the card never renders.
  const harnessActivity: HarnessActivity | null =
    detail.environment === AssessmentEnvironment.OwnHarness &&
    detail.status === AssessmentStatus.InProgress
      ? await loadHarnessActivity({ assessmentId })
      : null;

  return (
    <div className="flex w-full flex-col gap-6">
      {refreshAtInstant}
      <AssessmentProgress
        detail={detail}
        dashboard={dashboard}
        harnessActivity={harnessActivity}
        serverNow={serverNow}
      />
    </div>
  );
}
