"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { finishAssessmentFollowUp } from "@/app/dashboard/actions";
import { useRecordingInterruptionAlerts } from "@/hooks/use-recording-interruption-alerts";
import { useSegmentedRecorder } from "@/hooks/use-segmented-recorder";
import { useWorkbenchSandbox } from "@/hooks/use-workbench-sandbox";
import { ACTION_FALLBACK_ERROR_MESSAGE } from "@/lib/constants/errors";
import {
  AssessmentFollowUpStatus,
  FollowUpQuestionState,
  FollowUpSessionPhase,
} from "@/lib/enums/assessment-follow-ups";
import {
  AssessmentRecordingEndReason,
  AssessmentRecordingKind,
  RecorderStatus,
  RecordingSetupMode,
} from "@/lib/enums/assessment-recordings";
import { SandboxPurpose } from "@/lib/enums/workbench";
import { buildCandidateAssessmentRoute } from "@/lib/helpers/routes/build-candidate-assessment-route";
import type { FollowUpWorkbenchView } from "@/lib/types/assessment-follow-ups";
import { useAssessmentRecordingStore } from "@/stores/assessment-recording-store";
import { FollowUpFinishDialog } from "./follow-up-finish-dialog";
import { FollowUpHeader } from "./follow-up-header";
import { FollowUpPreflightScreen } from "./follow-up-preflight-screen";
import { FollowUpQuestionPanel } from "./follow-up-question-panel";
import { FollowUpStatusOverlay } from "./follow-up-status-overlay";
import { FollowUpWorkbenchShell } from "./follow-up-workbench-shell";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpSessionProps = {
  view: FollowUpWorkbenchView;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CAPTURING_STATUSES: readonly RecorderStatus[] = [
  RecorderStatus.Recording,
  RecorderStatus.Stopping,
];

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The workspace mounts from the first paint, beneath the pre-flight, so the
// sandbox boots while the candidate is still sharing their camera and tab.
/** Holds the follow-up's recorder and sandbox, and layers each phase's screen over the panes. */
export function FollowUpSession({ view }: FollowUpSessionProps) {
  const { assessmentId, followUp } = view;
  const router = useRouter();
  // Read once: a later refresh's server clock would shift the spans mid-take.
  const [serverClockOffsetMs] = useState(() => view.serverNow.getTime() - Date.now());
  const [isFinishDialogOpen, setIsFinishDialogOpen] = useState(false);
  const [isFinishing, setIsFinishing] = useState(false);
  const [finishErrorMessage, setFinishErrorMessage] = useState<string | null>(null);
  const [isTimeUp, setIsTimeUp] = useState(false);

  const recorder = useSegmentedRecorder({
    assessmentId,
    kind: AssessmentRecordingKind.FollowUp,
    serverClockOffsetMs,
  });
  const sandbox = useWorkbenchSandbox({ assessmentId, purpose: SandboxPurpose.FollowUp });

  const { stop } = recorder;
  const isRecording = recorder.status === RecorderStatus.Recording;
  const isStopping = recorder.status === RecorderStatus.Stopping;
  const isInProgress = followUp.status === AssessmentFollowUpStatus.InProgress;
  const hasUnsavedRecording = isRecording || recorder.pendingUploadCount > 0;
  const timeUpAtMs = isInProgress ? followUp.expiresAt.getTime() : null;
  // A finish already in flight at time-up is let run, since it may still land.
  const isFinishInFlight = isFinishing && finishErrorMessage === null;
  const phase =
    isTimeUp && !isFinishInFlight
      ? FollowUpSessionPhase.TimeUp
      : isFinishing
        ? FollowUpSessionPhase.Finishing
        : isInProgress && CAPTURING_STATUSES.includes(recorder.status)
          ? FollowUpSessionPhase.Live
          : FollowUpSessionPhase.Preflight;
  const unreachedCount = view.questions.filter(
    (question) => question.state === FollowUpQuestionState.Upcoming,
  ).length;

  // A reload leaves the candidate on the pre-flight already; only a take cut
  // short while they may be in another app calls them back.
  useRecordingInterruptionAlerts({
    assessmentId,
    interruption:
      isInProgress && recorder.status === RecorderStatus.Interrupted
        ? (recorder.lastEndReason ?? AssessmentRecordingEndReason.PageClosed)
        : null,
  });

  // The external system is the wall clock: the server closes the follow-up at
  // its expiry, so the take ends then rather than when that job lands.
  useEffect(() => {
    if (timeUpAtMs === null) return;
    const timeoutId = window.setTimeout(
      () => setIsTimeUp(true),
      Math.max(0, timeUpAtMs - (Date.now() + serverClockOffsetMs)),
    );
    return () => window.clearTimeout(timeoutId);
  }, [serverClockOffsetMs, timeUpAtMs]);

  // The external system is the capture: at time-up the take ends and the
  // camera and tab are let go, while buffered segments keep uploading.
  useEffect(() => {
    if (!isTimeUp || isStopping) return;
    if (isRecording) {
      void stop(AssessmentRecordingEndReason.Completed);
      return;
    }
    useAssessmentRecordingStore.getState().releaseStreams();
  }, [isRecording, isStopping, isTimeUp, stop]);

  // The external system is the page lifecycle: leaving mid-take or with segments
  // still buffered loses them until the next visit, so the browser asks first.
  useEffect(() => {
    if (!hasUnsavedRecording) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedRecording]);

  // The external system is the camera, mic and tab share, which would otherwise
  // stay live after the candidate navigates away.
  useEffect(() => () => useAssessmentRecordingStore.getState().releaseStreams(), []);

  // Every segment is saved before the follow-up completes: completing closes
  // the sandbox and starts the review, which should see the whole take.
  async function handleFinish() {
    setIsFinishDialogOpen(false);
    setIsFinishing(true);
    setFinishErrorMessage(null);
    if (recorder.status === RecorderStatus.Recording) {
      await recorder.stop(AssessmentRecordingEndReason.Completed);
    }
    await recorder.flush();
    useAssessmentRecordingStore.getState().releaseStreams();
    // A dropped connection rejects instead of returning a failed result.
    const result = await finishAssessmentFollowUp({ assessmentId }).catch(() => null);
    if (result === null || !result.ok) {
      setFinishErrorMessage(
        result === null ? ACTION_FALLBACK_ERROR_MESSAGE : result.error.message,
      );
      return;
    }
    router.replace(buildCandidateAssessmentRoute({ assessmentId }));
  }

  return (
    <>
      <FollowUpHeader
        view={view}
        recordingStartedAt={isRecording ? recorder.takeStartedAt : null}
        canFinish={phase === FollowUpSessionPhase.Live}
        onFinish={() => setIsFinishDialogOpen(true)}
      />
      <FollowUpWorkbenchShell
        sandbox={sandbox}
        questionPanel={
          <FollowUpQuestionPanel
            assessmentId={assessmentId}
            questions={view.questions}
            currentQuestionId={view.currentQuestionId}
            serverNow={view.serverNow}
            isLive={phase === FollowUpSessionPhase.Live}
            onFinish={() => setIsFinishDialogOpen(true)}
          />
        }
      />

      <FollowUpFinishDialog
        isOpen={isFinishDialogOpen && phase === FollowUpSessionPhase.Live}
        onOpenChange={setIsFinishDialogOpen}
        unreachedCount={unreachedCount}
        onConfirm={() => void handleFinish()}
      />

      {phase === FollowUpSessionPhase.Preflight ? (
        isInProgress ? (
          <FollowUpPreflightScreen
            mode={RecordingSetupMode.Resume}
            reason={recorder.lastEndReason ?? AssessmentRecordingEndReason.PageClosed}
            assessmentId={assessmentId}
            recorder={recorder}
            onRetryWorkspace={() => void sandbox.openSandbox()}
            isRetryingWorkspace={sandbox.isOpening}
          />
        ) : (
          <FollowUpPreflightScreen
            mode={RecordingSetupMode.Start}
            questionCount={followUp.questionCount}
            totalSuggestedMinutes={followUp.totalSuggestedMinutes}
            assessmentId={assessmentId}
            recorder={recorder}
            onRetryWorkspace={() => void sandbox.openSandbox()}
            isRetryingWorkspace={sandbox.isOpening}
          />
        )
      ) : phase === FollowUpSessionPhase.Finishing ? (
        <FollowUpStatusOverlay
          phase={FollowUpSessionPhase.Finishing}
          pendingUploadCount={recorder.pendingUploadCount}
          errorMessage={finishErrorMessage}
          onRetry={() => void handleFinish()}
        />
      ) : phase === FollowUpSessionPhase.TimeUp ? (
        <FollowUpStatusOverlay
          phase={FollowUpSessionPhase.TimeUp}
          assessmentId={assessmentId}
          pendingUploadCount={recorder.pendingUploadCount}
        />
      ) : null}
    </>
  );
}
