import { AssessmentAcceptance } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-acceptance";
import { AssessmentProgress } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress";
import { AssessmentProgressHeader } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress-header";
import { AssessmentStartScreen } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-start-screen";
import { AssessmentWorkBar } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-work-bar";
import { SimulationWorkspace } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/simulation-workspace";
import { SubmissionReceipt } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/submission-receipt";
import type { ReactNode } from "react";
import {
  AssessmentFormat,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { AppRoute } from "@/lib/enums/routes";
import type {
  AssessmentCandidateDetail,
  AssessmentDashboard,
  CodeAssessmentCandidateDetail,
  SimulationAssessmentCandidateDetail,
} from "@/lib/types/assessments";
import type { HarnessActivity } from "@/lib/types/harness";
import { FullScreenFrame } from "@/shared-components/full-screen-frame";
import { MarkdownContent } from "@/shared-components/markdown-content";
import { SuccessCriteriaChecklist } from "@/shared-components/success-criteria-checklist";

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

type CodeAssessmentScreenProps = Omit<
  CandidateAssessmentScreenProps,
  "detail"
> & {
  detail: CodeAssessmentCandidateDetail;
};

type SimulationAssessmentScreenProps = {
  detail: SimulationAssessmentCandidateDetail;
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

function CodeAssessmentScreen({
  detail,
  dashboard,
  harnessActivity,
  serverNow,
}: CodeAssessmentScreenProps) {
  if (detail.status === AssessmentStatus.Invited) {
    const hasBrief = detail.briefBody.trim() !== "";
    return (
      <CandidateAssessmentFrame>
        <AssessmentAcceptance
          assessmentId={detail.id}
          workspaceName={detail.workspaceName}
          briefTitle={detail.briefTitle}
          invitationExpiresAt={detail.invitationExpiresAt}
          displayTimeZone={detail.displayTimeZone}
          terms={{
            kind: AssessmentKind.Code,
            expectedHours: detail.expectedHours,
            deadlineDays: detail.deadlineDays,
            timedFormat:
              detail.format === AssessmentFormat.Timed &&
              detail.timeLimitMinutes !== null
                ? {
                    timeLimitMinutes: detail.timeLimitMinutes,
                    startWindowHours: detail.startWindowHours,
                  }
                : null,
            dueAt: detail.dueAt,
            hasLinkedGithub: detail.hasLinkedGithub,
            environment: detail.environment,
            aiKeyProviders: detail.aiKeyProviders,
            briefBody:
              !hasBrief && detail.successCriteria.length === 0 ? null : (
                <div className="flex flex-col gap-6">
                  {!hasBrief ? null : (
                    <MarkdownContent content={detail.briefBody} />
                  )}
                  <SuccessCriteriaChecklist criteria={detail.successCriteria} />
                </div>
              ),
            disclosure: detail.disclosure,
            recordingConsent: detail.recordingConsent,
            followUp:
              detail.pinnedFollowUp === null ||
              detail.followUpDisclosure === null
                ? null
                : {
                    pinnedFollowUp: detail.pinnedFollowUp,
                    disclosure: detail.followUpDisclosure,
                  },
          }}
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
          startEligibility={detail.startEligibility}
          start={{
            kind: AssessmentKind.Code,
            environment: detail.environment,
            aiKeyProviders: detail.aiKeyProviders,
            repository: detail.repository,
          }}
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

// A simulation is always timed, so the limit checks below only narrow the type.
function SimulationAssessmentScreen({
  detail,
  serverNow,
}: SimulationAssessmentScreenProps) {
  if (
    detail.status === AssessmentStatus.Invited &&
    detail.timeLimitMinutes !== null
  ) {
    return (
      <CandidateAssessmentFrame>
        <AssessmentAcceptance
          assessmentId={detail.id}
          workspaceName={detail.workspaceName}
          briefTitle={detail.briefTitle}
          invitationExpiresAt={detail.invitationExpiresAt}
          displayTimeZone={detail.displayTimeZone}
          terms={{
            kind: AssessmentKind.Simulation,
            timedFormat: {
              timeLimitMinutes: detail.timeLimitMinutes,
              startWindowHours: detail.startWindowHours,
            },
            maxCallMinutes: detail.simulation.maxCallMinutes,
            disclosure: detail.disclosure,
            recordingConsent: detail.recordingConsent,
          }}
        />
      </CandidateAssessmentFrame>
    );
  }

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
          startEligibility={detail.startEligibility}
          start={{
            kind: AssessmentKind.Simulation,
            simulation: detail.simulation,
          }}
        />
      </CandidateAssessmentFrame>
    );
  }

  if (detail.status === AssessmentStatus.InProgress && detail.dueAt !== null) {
    return (
      <CandidateAssessmentFrame
        headerContent={
          <AssessmentWorkBar
            timedDueAt={detail.dueAt}
            serverNow={serverNow}
            displayTimeZone={detail.displayTimeZone}
          />
        }
        columnClassName="max-w-6xl"
      >
        <SimulationWorkspace
          assessmentId={detail.id}
          workspaceName={detail.workspaceName}
          exercise={detail.simulation}
          dueAt={detail.dueAt}
          serverNow={serverNow}
        />
      </CandidateAssessmentFrame>
    );
  }

  if (detail.submittedAt !== null) {
    return (
      <CandidateAssessmentFrame hasBackArrow={false}>
        <SubmissionReceipt
          kind={detail.kind}
          workspaceName={detail.workspaceName}
          briefTitle={detail.briefTitle}
          collectionReason={detail.collectionReason}
          submittedAt={detail.submittedAt}
          submissionHeadSha={null}
          displayTimeZone={detail.displayTimeZone}
        />
      </CandidateAssessmentFrame>
    );
  }

  // Declined, expired and cancelled attempts have nothing left to do.
  return (
    <CandidateAssessmentFrame>
      <AssessmentProgressHeader detail={detail} />
    </CandidateAssessmentFrame>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Takes everything already read, so the dev demos render the same screens from
// fixtures that the real page renders from the database.
/** The screen for the assessment's kind and status. */
export function CandidateAssessmentScreen({
  detail,
  dashboard,
  harnessActivity,
  serverNow,
}: CandidateAssessmentScreenProps) {
  switch (detail.kind) {
    case AssessmentKind.Code:
      return (
        <CodeAssessmentScreen
          detail={detail}
          dashboard={dashboard}
          harnessActivity={harnessActivity}
          serverNow={serverNow}
        />
      );
    case AssessmentKind.Simulation:
      return (
        <SimulationAssessmentScreen detail={detail} serverNow={serverNow} />
      );
    default: {
      const unhandled: never = detail;
      throw new Error(
        `Unhandled assessment kind: ${JSON.stringify(unhandled)}`,
      );
    }
  }
}
