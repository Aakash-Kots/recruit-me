"use client";

import { type ReactNode, useEffect, useState } from "react";
import { AssessmentRecordingSessionContext } from "@/hooks/use-assessment-recording-session";
import { useSegmentedRecorder } from "@/hooks/use-segmented-recorder";
import {
  AssessmentRecordingEndReason,
  AssessmentRecordingKind,
  RecorderStatus,
} from "@/lib/enums/assessment-recordings";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { useAssessmentRecordingStore } from "@/stores/assessment-recording-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentRecordingSessionProps = {
  assessmentId: string;
  status: AssessmentStatus;
  isRecordingRequired: boolean;
  /** The server's clock when it rendered, so segment spans land on it. */
  serverNow: Date;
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

// Rendered at the same place for every status, so the refresh after Start swaps
// the screens beneath it while its recorder keeps capturing.
/** Holds the assessment's work-session recorder above the screen for its status. */
export function AssessmentRecordingSession({
  assessmentId,
  status,
  isRecordingRequired,
  serverNow,
  children,
}: AssessmentRecordingSessionProps) {
  // Read once: a later refresh's server clock would shift the spans mid-take.
  const [serverClockOffsetMs] = useState(
    () => serverNow.getTime() - Date.now(),
  );
  const recorder = useSegmentedRecorder({
    assessmentId,
    kind: AssessmentRecordingKind.WorkSession,
    serverClockOffsetMs,
  });
  const isRecording = recorder.status === RecorderStatus.Recording;
  const { stop } = recorder;

  // The external system is the capture: once the attempt can no longer record,
  // as when its start window closes around a live take, the screen is let go.
  useEffect(() => {
    if (!isRecording || RECORDING_STATUSES.includes(status)) return;
    void stop(AssessmentRecordingEndReason.Completed).then(() =>
      useAssessmentRecordingStore.getState().releaseStreams(),
    );
  }, [isRecording, status, stop]);

  return (
    <AssessmentRecordingSessionContext value={isRecordingRequired ? recorder : null}>
      {children}
    </AssessmentRecordingSessionContext>
  );
}
