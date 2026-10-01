"use client";

import { useEffect, useRef } from "react";
import { AssessmentRecordingEndReason } from "@/lib/enums/assessment-recordings";
import type { SegmentedRecorder } from "@/lib/types/assessment-recordings";
import { useAssessmentRecordingStore } from "@/stores/assessment-recording-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseStopRecordingOnCaptureEndInput = {
  isRecording: boolean;
  stop: SegmentedRecorder["stop"];
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

/** Ends the live take when the shared screen or a capture device stops. */
export function useStopRecordingOnCaptureEnd({
  isRecording,
  stop,
}: UseStopRecordingOnCaptureEndInput): void {
  const stopRef = useRef(stop);

  useEffect(() => {
    stopRef.current = stop;
  }, [stop]);

  // The external system is the capture itself: the browser's own "Stop sharing"
  // ends the screen track, and an unplugged device ends a camera or mic track. A
  // mixed audio track never ends, so the mic feeding the mix is watched instead.
  useEffect(() => {
    if (!isRecording) return;
    const { screenStream, cameraStream, microphoneStream } =
      useAssessmentRecordingStore.getState();
    const [screenTrack, ...otherScreenTracks] =
      screenStream?.getVideoTracks() ?? [];
    const deviceTracks = [
      ...otherScreenTracks,
      ...(screenStream?.getAudioTracks() ?? []),
      ...(cameraStream?.getTracks() ?? []),
      ...(microphoneStream?.getTracks() ?? []),
    ];
    const handleShareStopped = () =>
      void stopRef.current(AssessmentRecordingEndReason.ShareStopped);
    const handleDeviceLost = () =>
      void stopRef.current(AssessmentRecordingEndReason.DeviceLost);

    screenTrack?.addEventListener("ended", handleShareStopped);
    deviceTracks.forEach((track) =>
      track.addEventListener("ended", handleDeviceLost),
    );
    return () => {
      screenTrack?.removeEventListener("ended", handleShareStopped);
      deviceTracks.forEach((track) =>
        track.removeEventListener("ended", handleDeviceLost),
      );
    };
  }, [isRecording]);
}
