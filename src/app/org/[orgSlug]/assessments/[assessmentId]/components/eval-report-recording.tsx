"use client";

import { useCallback, useEffect, useRef } from "react";
import { signAssessmentRecordingSegmentUrls } from "@/app/org/[orgSlug]/actions";
import { useRecordingSeek } from "@/hooks/use-recording-seek";
import { ASSESSMENT_RECORDING_GAP_JUMP_LEAD_MS } from "@/lib/constants/assessment-recordings";
import {
  AssessmentRecordingKind,
  RecordingPlayerMode,
} from "@/lib/enums/assessment-recordings";
import type { AssessmentRecordingPlayback } from "@/lib/types/assessment-recordings";
import { RecordingPlayer } from "@/shared-components/recording-player";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalReportRecordingProps = {
  organizationId: string;
  assessmentId: string;
  playback: AssessmentRecordingPlayback;
  momentAt: Date;
};

type SeekToMomentProps = {
  clockWindowStartedAt: Date;
  momentAt: Date;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The player's seek is rebuilt every render, so the ref, not a dependency list,
// keeps one selection from seeking again on every playhead tick.
function SeekToMoment({ clockWindowStartedAt, momentAt }: SeekToMomentProps) {
  const seekTo = useRecordingSeek();
  const seekedAtMsRef = useRef<number | null>(null);

  useEffect(() => {
    if (seekedAtMsRef.current === momentAt.getTime()) return;
    seekedAtMsRef.current = momentAt.getTime();
    seekTo(
      Math.max(
        clockWindowStartedAt.getTime(),
        momentAt.getTime() - ASSESSMENT_RECORDING_GAP_JUMP_LEAD_MS,
      ),
    );
  });

  return null;
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Kept mounted while the reviewer moves between moments, so each one seeks the
// loaded video rather than starting a new player.
/** The work-session recording in an eval report's evidence pane, playing from just before a moment. */
export function EvalReportRecording({
  organizationId,
  assessmentId,
  playback,
  momentAt,
}: EvalReportRecordingProps) {
  const signSegmentUrls = useCallback(
    () =>
      signAssessmentRecordingSegmentUrls({
        organizationId,
        assessmentId,
        kind: AssessmentRecordingKind.WorkSession,
      }),
    [organizationId, assessmentId],
  );

  return (
    <RecordingPlayer
      playback={playback}
      mode={
        playback.cameraSegments.length > 0
          ? RecordingPlayerMode.ScreenWithCamera
          : RecordingPlayerMode.Screen
      }
      signSegmentUrls={signSegmentUrls}
    >
      <SeekToMoment
        clockWindowStartedAt={playback.clockWindow.startedAt}
        momentAt={momentAt}
      />
    </RecordingPlayer>
  );
}
