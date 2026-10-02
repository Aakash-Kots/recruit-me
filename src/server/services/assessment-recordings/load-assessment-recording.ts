import {
  type AssessmentRecordingKind,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import { resolveRecordingClockWindow } from "@/lib/helpers/assessment-recordings/resolve-recording-clock-window";
import { resolveRecordingCoverage } from "@/lib/helpers/assessment-recordings/resolve-recording-coverage";
import { toAssessmentRecordingStream } from "@/lib/helpers/assessment-recordings/to-assessment-recording-enums";
import type {
  AssessmentRecordingPlayback,
  RecordingCoverage,
  RecordingCoverageStamp,
  RecordingPlaybackSegment,
  RecordingSpan,
} from "@/lib/types/assessment-recordings";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import type { AssessmentRecordingCoverage } from "@/server/db/types";
import {
  findRecordingCoverageStamp,
  loadRecordingPlaybackRows,
  readRecordingClock,
  signRecordingSegments,
  toRecordingPlaybackTake,
} from "@/server/services/assessment-recordings/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadAssessmentRecordingInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  kind: AssessmentRecordingKind;
  now: Date;
  database?: DbOrTransaction;
};

type MeasuredPlayback = {
  clockWindow: RecordingSpan;
  coverage: RecordingCoverage;
  stamp: RecordingCoverageStamp | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toStampedPlayback(row: AssessmentRecordingCoverage): MeasuredPlayback {
  const clockWindow = {
    startedAt: row.windowStartedAt,
    endedAt: row.windowEndedAt,
  };
  const gaps = row.gaps.map((gap) => {
    const startedAt = new Date(gap.startedAt);
    const endedAt = new Date(gap.endedAt);
    return {
      startedAt,
      endedAt,
      durationMs: endedAt.getTime() - startedAt.getTime(),
      reason: gap.reason,
    };
  });

  return {
    clockWindow,
    coverage: {
      windowMs: Math.max(
        0,
        clockWindow.endedAt.getTime() - clockWindow.startedAt.getTime(),
      ),
      coveredMs: row.coveredMs,
      coverageRatio: row.coverageRatio,
      gaps: gaps.map(({ startedAt, endedAt }) => ({ startedAt, endedAt })),
    },
    stamp: {
      gaps,
      unrecordedActivity:
        row.unrecordedPromptCount === null || row.unrecordedEditCount === null
          ? null
          : {
              promptCount: row.unrecordedPromptCount,
              editCount: row.unrecordedEditCount,
            },
      finalizedAt: row.finalizedAt,
      footageDeletedAt: row.footageDeletedAt,
    },
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Once finalized the stamp is the answer, since retention may since have
// deleted the segments it was measured from; before then coverage is read live.
// Coverage counts the screen alone: it is the stream a company is promised.
/** Everything a workspace member's player needs to replay one kind of recording. */
export async function loadAssessmentRecording({
  organizationId,
  actorUserId,
  assessmentId,
  kind,
  now,
  database = dbRead,
}: LoadAssessmentRecordingInput): Promise<AssessmentRecordingPlayback> {
  const rows = await loadRecordingPlaybackRows({
    organizationId,
    actorUserId,
    assessmentId,
    kind,
    database,
  });
  const stampRow = await findRecordingCoverageStamp({
    assessmentId,
    kind,
    database,
  });

  const segments: RecordingPlaybackSegment[] = rows.segments.map(
    (segment) => ({
      id: segment.id,
      recordingId: segment.recordingId,
      stream: toAssessmentRecordingStream(segment.stream),
      startedAt: segment.startedAt,
      endedAt: segment.endedAt,
      mimeType: segment.mimeType,
    }),
  );
  const screenSegments = segments.filter(
    (segment) => segment.stream === AssessmentRecordingStream.Screen,
  );

  const clock = await readRecordingClock({
    assessment: rows.assessment,
    kind,
    database,
  });
  const liveClockWindow = resolveRecordingClockWindow({ ...clock, now });
  const measured: MeasuredPlayback = stampRow
    ? toStampedPlayback(stampRow)
    : {
        clockWindow: liveClockWindow,
        coverage: resolveRecordingCoverage({
          clockWindow: liveClockWindow,
          spans: screenSegments,
        }),
        stamp: null,
      };

  return {
    kind,
    clockWindow: measured.clockWindow,
    takes: rows.takes.map(toRecordingPlaybackTake),
    screenSegments,
    cameraSegments: segments.filter(
      (segment) => segment.stream === AssessmentRecordingStream.Camera,
    ),
    urls: await signRecordingSegments({ segments: rows.segments, now }),
    coverage: measured.coverage,
    stamp: measured.stamp,
  };
}
