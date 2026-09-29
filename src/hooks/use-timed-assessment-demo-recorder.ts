"use client";

import { useCallback, useState } from "react";
import { useStopRecordingOnCaptureEnd } from "@/hooks/use-stop-recording-on-capture-end";
import {
  AssessmentRecordingEndReason,
  RecorderStatus,
} from "@/lib/enums/assessment-recordings";
import type { EndAssessmentRecordingInput } from "@/lib/schemas";
import type { SegmentedRecorder } from "@/lib/types/assessment-recordings";
import { useAssessmentRecordingStore } from "@/stores/assessment-recording-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseTimedAssessmentDemoRecorderInput = {
  /** Server clock minus local clock, so the take's start lands on the server's clock. */
  serverClockOffsetMs: number;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Holds the shared screen like the real recorder but records and uploads nothing,
// so the dev demo walks the same gates, interruptions, and resume screen.
/** A stand-in segmented recorder for the dev timed-assessment demo. */
export function useTimedAssessmentDemoRecorder({
  serverClockOffsetMs,
}: UseTimedAssessmentDemoRecorderInput): SegmentedRecorder {
  const [status, setStatus] = useState(RecorderStatus.Idle);
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [takeStartedAt, setTakeStartedAt] = useState<Date | null>(null);
  const [lastEndReason, setLastEndReason] =
    useState<AssessmentRecordingEndReason | null>(null);

  const start = useCallback<SegmentedRecorder["start"]>(async () => {
    if (useAssessmentRecordingStore.getState().screenStream === null) {
      setStatus(RecorderStatus.Failed);
      return { ok: false, message: "Share your screen and microphone first" };
    }
    setRecordingId(crypto.randomUUID());
    setTakeStartedAt(new Date(Date.now() + serverClockOffsetMs));
    setLastEndReason(null);
    setStatus(RecorderStatus.Recording);
    return { ok: true };
  }, [serverClockOffsetMs]);

  const stop = useCallback<SegmentedRecorder["stop"]>(
    async (endReason: EndAssessmentRecordingInput["endReason"]) => {
      if (recordingId === null) return;
      setRecordingId(null);
      setTakeStartedAt(null);
      setLastEndReason(endReason);
      setStatus(
        endReason === AssessmentRecordingEndReason.Completed
          ? RecorderStatus.Finished
          : RecorderStatus.Interrupted,
      );
    },
    [recordingId],
  );

  const flush = useCallback<SegmentedRecorder["flush"]>(async () => {}, []);

  useStopRecordingOnCaptureEnd({
    isRecording: status === RecorderStatus.Recording,
    stop,
  });

  return {
    status,
    recordingId,
    takeStartedAt,
    lastEndReason,
    pendingUploadCount: 0,
    start,
    stop,
    flush,
  };
}
