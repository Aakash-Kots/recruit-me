"use client";

import { type ReactNode, useState } from "react";
import { AssessmentRecordingHost } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-recording-host";
import { useSegmentedRecorder } from "@/hooks/use-segmented-recorder";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import type { AssessmentKind, AssessmentStatus } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentRecordingSessionProps = {
  assessmentId: string;
  kind: AssessmentKind;
  status: AssessmentStatus;
  isRecordingRequired: boolean;
  /** When a running timed attempt's time is up; ignored before it starts. */
  dueAt: Date | null;
  /** The server's clock when it rendered, so segment spans land on it. */
  serverNow: Date;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Rendered at the same place for every status, so the refresh after Start swaps
// the screens beneath it while its recorder keeps capturing, and the uploads
// left after submission keep draining beneath the receipt.
/** Holds the assessment's work-session recorder above the screen for its status, and gates a lost take. */
export function AssessmentRecordingSession({
  assessmentId,
  kind,
  status,
  isRecordingRequired,
  dueAt,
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

  return (
    <AssessmentRecordingHost
      assessmentId={assessmentId}
      kind={kind}
      status={status}
      isRecordingRequired={isRecordingRequired}
      dueAt={dueAt}
      serverNow={serverNow}
      serverClockOffsetMs={serverClockOffsetMs}
      recorder={recorder}
    >
      {children}
    </AssessmentRecordingHost>
  );
}
