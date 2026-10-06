import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AssessmentRecordingSession } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-recording-session";
import { CandidateAssessmentScreen } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/candidate-assessment-screen";
import { LiveAssessmentActivity } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/live-assessment-activity";
import { ASSESSMENT_MIRRORED_STATUSES } from "@/lib/constants/assessments";
import {
  AssessmentEnvironment,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { resolveFollowUpRefreshAt } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-refresh-at";
import { resolveNextRefreshAt } from "@/lib/helpers/assessments/resolve-next-refresh-at";
import type {
  AssessmentCandidateDetail,
  AssessmentDashboard,
} from "@/lib/types/assessments";
import type { HarnessActivity } from "@/lib/types/harness";
import { requireUser } from "@/server/auth";
import { loadCandidateAssessmentDashboard } from "@/server/services/assessment-activity/load-assessment-dashboard";
import { loadCandidateAssessment } from "@/server/services/assessments/load-assessment";
import { loadHarnessActivity } from "@/server/services/harness/load-harness-activity";
import { RefreshAtInstant } from "@/shared-components/refresh-at-instant";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateAssessmentPanelProps = {
  assessmentId: string;
};

type CandidateAssessmentBodyProps = {
  userId: string;
  detail: AssessmentCandidateDetail;
  serverNow: Date;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Invited and ready rows are neither mirrored nor connectable, so they read nothing more.
/** Reads what the working screen needs, then shows the screen for the status. */
async function CandidateAssessmentBody({
  userId,
  detail,
  serverNow,
}: CandidateAssessmentBodyProps): Promise<ReactNode> {
  // Nothing has been read from the repository before work starts, and a
  // simulation has no repository, so the mirror is absent rather than all dashes.
  const dashboard: AssessmentDashboard | null =
    detail.kind === AssessmentKind.Code &&
    ASSESSMENT_MIRRORED_STATUSES.includes(detail.status)
      ? await loadCandidateAssessmentDashboard({
          userId,
          assessmentId: detail.id,
        })
      : null;

  // Only own-harness assessments have a connect card, and only while in progress;
  // every other environment threads null so the card never renders.
  const harnessActivity: HarnessActivity | null =
    detail.environment === AssessmentEnvironment.OwnHarness &&
    detail.status === AssessmentStatus.InProgress
      ? await loadHarnessActivity({ assessmentId: detail.id })
      : null;

  // Only a running code attempt has numbers that move. Once a refresh brings back
  // another status, the live refresh unmounts and takes its stream with it.
  const isLive =
    detail.kind === AssessmentKind.Code &&
    detail.status === AssessmentStatus.InProgress;

  return (
    <>
      {isLive ? <LiveAssessmentActivity assessmentId={detail.id} /> : null}
      <CandidateAssessmentScreen
        detail={detail}
        dashboard={dashboard}
        harnessActivity={harnessActivity}
        serverNow={serverNow}
      />
    </>
  );
}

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

  // The recorder host and the refresh timer sit above every status screen, so a
  // ready row that starts keeps its capture, a running one reaches its receipt,
  // and an open follow-up flips to closed without a reload.
  return (
    <AssessmentRecordingSession
      assessmentId={detail.id}
      kind={detail.kind}
      status={detail.status}
      isRecordingRequired={detail.isScreenRecorded}
      dueAt={detail.dueAt}
      serverNow={serverNow}
    >
      <div className="flex w-full flex-1 flex-col gap-6">
        <RefreshAtInstant
          instant={
            resolveNextRefreshAt({ assessment: detail, now: serverNow }) ??
            resolveFollowUpRefreshAt({
              followUp: detail.followUp,
              now: serverNow,
            })
          }
          serverNow={serverNow}
        />
        <CandidateAssessmentBody
          userId={user.id}
          detail={detail}
          serverNow={serverNow}
        />
      </div>
    </AssessmentRecordingSession>
  );
}
