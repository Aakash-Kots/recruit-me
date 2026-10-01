"use client";

import { type ReactNode, useEffect, useState } from "react";
import { RecordingSetupScreen } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/recording-setup-screen";
import { SimulationPreflight } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/simulation-preflight";
import { AssessmentRecordingSessionContext } from "@/hooks/use-assessment-recording-session";
import { useRecordingInterruptionAlerts } from "@/hooks/use-recording-interruption-alerts";
import {
  AssessmentRecordingEndReason,
  RecorderStatus,
  RecordingSetupMode,
} from "@/lib/enums/assessment-recordings";
import { AssessmentKind, AssessmentStatus } from "@/lib/enums/assessments";
import { resolveRecordingResumeReason } from "@/lib/helpers/assessment-recordings/resolve-recording-resume-reason";
import type { SegmentedRecorder } from "@/lib/types/assessment-recordings";
import { useAssessmentRecordingStore } from "@/stores/assessment-recording-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentRecordingHostProps = {
  assessmentId: string;
  /** Picks the resume gate: a simulation also re-shares its camera and call audio. */
  kind: AssessmentKind;
  status: AssessmentStatus;
  isRecordingRequired: boolean;
  /** When a running timed attempt's time is up; ignored before it starts. */
  dueAt: Date | null;
  /** The server's clock when it rendered, for the resume gate's time left. */
  serverNow: Date;
  /** The server's clock minus the browser's, read once when the page mounted. */
  serverClockOffsetMs: number;
  recorder: SegmentedRecorder;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RECORDING_STATUSES: readonly AssessmentStatus[] = [
  AssessmentStatus.Ready,
  AssessmentStatus.InProgress,
];

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Takes the recorder rather than building it, so the dev timed-assessment demo
// can drive the same time-up, stop, and resume gate with one that uploads nothing.
/** Ends the take when the attempt closes, guards leaving mid-take, and gates a lost take. */
export function AssessmentRecordingHost({
  assessmentId,
  kind,
  status,
  isRecordingRequired,
  dueAt,
  serverNow,
  serverClockOffsetMs,
  recorder,
  children,
}: AssessmentRecordingHostProps) {
  const [isTimeUp, setIsTimeUp] = useState(false);
  const { stop } = recorder;
  const isRecording = recorder.status === RecorderStatus.Recording;
  const isStopping = recorder.status === RecorderStatus.Stopping;
  const isAttemptOpen = RECORDING_STATUSES.includes(status) && !isTimeUp;
  const hasUnsavedRecording = isRecording || recorder.pendingUploadCount > 0;
  const timeUpAt = status === AssessmentStatus.InProgress ? dueAt : null;
  const timeUpAtMs = timeUpAt?.getTime() ?? null;
  const resumeReason = isTimeUp
    ? null
    : resolveRecordingResumeReason({
        assessmentStatus: status,
        isRecordingRequired,
        recorderStatus: recorder.status,
        lastEndReason: recorder.lastEndReason,
      });

  // A reload or a failed resume leaves the candidate on the gate already; only a
  // take cut short while they may be in another app calls them back.
  useRecordingInterruptionAlerts({
    assessmentId,
    interruption:
      recorder.status === RecorderStatus.Interrupted ? resumeReason : null,
  });

  // The external system is the wall clock: the take ends at time-up rather than
  // when the collection lands, so the final segment starts uploading at once.
  useEffect(() => {
    if (timeUpAtMs === null) return;
    const timeoutId = window.setTimeout(
      () => setIsTimeUp(true),
      Math.max(0, timeUpAtMs - (Date.now() + serverClockOffsetMs)),
    );
    return () => window.clearTimeout(timeoutId);
  }, [serverClockOffsetMs, timeUpAtMs]);

  // The external system is the capture: once the attempt can no longer record,
  // as at time-up or after submission, the take ends and the screen is let go.
  useEffect(() => {
    if (isAttemptOpen || isStopping) return;
    if (isRecording) {
      void stop(AssessmentRecordingEndReason.Completed);
      return;
    }
    useAssessmentRecordingStore.getState().releaseStreams();
  }, [isAttemptOpen, isRecording, isStopping, stop]);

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

  return (
    <AssessmentRecordingSessionContext
      value={isRecordingRequired ? recorder : null}
    >
      {children}
      {resumeReason === null ? null : kind === AssessmentKind.Simulation ? (
        <SimulationPreflight
          mode={RecordingSetupMode.Resume}
          reason={resumeReason}
          dueAt={timeUpAt}
          serverNow={serverNow}
        />
      ) : (
        <RecordingSetupScreen
          mode={RecordingSetupMode.Resume}
          reason={resumeReason}
          dueAt={timeUpAt}
          serverNow={serverNow}
        />
      )}
    </AssessmentRecordingSessionContext>
  );
}
