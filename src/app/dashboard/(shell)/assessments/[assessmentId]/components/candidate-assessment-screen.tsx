import { AssessmentAcceptance } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-acceptance";
import { AssessmentProgress } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress";
import { AssessmentStartScreen } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-start-screen";
import { AssessmentWorkBar } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-work-bar";
import type { ReactNode } from "react";
import { AssessmentFormat, AssessmentStatus } from "@/lib/enums/assessments";
import { AppRoute } from "@/lib/enums/routes";
import type {
  AssessmentCandidateDetail,
  AssessmentDashboard,
} from "@/lib/types/assessments";
import type { HarnessActivity } from "@/lib/types/harness";
import { FullScreenFrame } from "@/shared-components/full-screen-frame";
import { MarkdownContent } from "@/shared-components/markdown-content";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateAssessmentScreenProps = {
  detail: AssessmentCandidateDetail;
  /** Null before any work could have been read from the repository. */
  dashboard: AssessmentDashboard | null;
  /** Non-null only for an own-harness assessment the candidate can connect to. */
  harnessActivity: HarnessActivity | null;
  /** The server's clock when it rendered, which a timed countdown counts against. */
  serverNow: Date;
};

type CandidateAssessmentFrameProps = {
  /** False once submitted, where the receipt's own button is the way out. */
  hasBackArrow?: boolean;
  /** A pinned toolbar in the frame's header; only the working screen has one. */
  headerContent?: ReactNode;
  /** Widens the column past the default for a screen that splits it. */
  columnClassName?: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// An assessment is the candidate's focus from invitation to receipt, so every
// status gets the whole screen rather than sitting beside the dashboard's sidebar.
function CandidateAssessmentFrame({
  hasBackArrow = true,
  headerContent,
  columnClassName = "max-w-5xl",
  children,
}: CandidateAssessmentFrameProps) {
  return (
    <FullScreenFrame
      back={
        hasBackArrow
          ? { href: AppRoute.Assessments, label: "Assessments" }
          : null
      }
      headerContent={headerContent}
      columnClassName={columnClassName}
    >
      {children}
    </FullScreenFrame>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Takes everything already read, so the dev timed-assessment demo renders the
// same screens from fixtures that the real page renders from the database.
/** The screen for the assessment's status. */
export function CandidateAssessmentScreen({
  detail,
  dashboard,
  harnessActivity,
  serverNow,
}: CandidateAssessmentScreenProps) {
  if (detail.status === AssessmentStatus.Invited) {
    return (
      <CandidateAssessmentFrame>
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
          aiKeyProviders={detail.aiKeyProviders}
          briefBody={
            detail.briefBody.trim() === "" ? null : (
              <MarkdownContent content={detail.briefBody} />
            )
          }
          disclosure={detail.disclosure}
          recordingConsent={detail.recordingConsent}
          followUp={
            detail.pinnedFollowUp === null || detail.followUpDisclosure === null
              ? null
              : {
                  pinnedFollowUp: detail.pinnedFollowUp,
                  disclosure: detail.followUpDisclosure,
                }
          }
        />
      </CandidateAssessmentFrame>
    );
  }

  // A ready row is always timed; the limit check only narrows the type.
  if (
    detail.status === AssessmentStatus.Ready &&
    detail.timeLimitMinutes !== null
  ) {
    return (
      <CandidateAssessmentFrame>
        <AssessmentStartScreen
          assessmentId={detail.id}
          workspaceName={detail.workspaceName}
          briefTitle={detail.briefTitle}
          isOverdue={detail.isOverdue}
          timeLimitMinutes={detail.timeLimitMinutes}
          startBy={detail.startBy}
          displayTimeZone={detail.displayTimeZone}
          environment={detail.environment}
          aiKeyProviders={detail.aiKeyProviders}
          repository={detail.repository}
          startEligibility={detail.startEligibility}
        />
      </CandidateAssessmentFrame>
    );
  }

  const isWorking = detail.status === AssessmentStatus.InProgress;

  return (
    <CandidateAssessmentFrame
      hasBackArrow={detail.submittedAt === null}
      headerContent={
        isWorking ? (
          <AssessmentWorkBar
            timedDueAt={
              detail.format === AssessmentFormat.Timed ? detail.dueAt : null
            }
            serverNow={serverNow}
            displayTimeZone={detail.displayTimeZone}
          />
        ) : undefined
      }
      columnClassName={isWorking ? "max-w-6xl" : undefined}
    >
      <AssessmentProgress
        detail={detail}
        dashboard={dashboard}
        harnessActivity={harnessActivity}
        serverNow={serverNow}
      />
    </CandidateAssessmentFrame>
  );
}
