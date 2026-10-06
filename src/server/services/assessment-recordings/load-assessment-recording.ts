import { and, eq } from "drizzle-orm";
import {
  AssessmentRecordingKind,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import { CaptureMetricName, CaptureScopeKind } from "@/lib/enums/capture";
import { resolveRecordingClockWindow } from "@/lib/helpers/assessment-recordings/resolve-recording-clock-window";
import { resolveRecordingCoverage } from "@/lib/helpers/assessment-recordings/resolve-recording-coverage";
import { toAssessmentRecordingStream } from "@/lib/helpers/assessment-recordings/to-assessment-recording-enums";
import type {
  AssessmentRecordingPlayback,
  RecordingCoverage,
  RecordingCoverageStamp,
  RecordingPlaybackSegment,
  RecordingSpan,
  UnrecordedAgentActivity,
} from "@/lib/types/assessment-recordings";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { captureScope } from "@/server/db/schema";
import type { AssessmentRecordingCoverage } from "@/server/db/types";
import {
  findRecordingCoverageStamp,
  loadRecordingPlaybackRows,
  readRecordingClock,
  signRecordingSegments,
  toRecordingPlaybackTake,
} from "@/server/services/assessment-recordings/helpers";
import { findLatestReadyRecord } from "@/server/services/capture-query/find-latest-ready-record";
import { loadRecordMetrics } from "@/server/services/capture-query/load-record-metrics";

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

type LoadUnrecordedActivityInput = {
  assessmentId: string;
  database: DbOrTransaction;
};

type ToStampedPlaybackInput = {
  row: AssessmentRecordingCoverage;
  unrecordedActivity: UnrecordedAgentActivity | null;
};

type MeasuredPlayback = {
  clockWindow: RecordingSpan;
  coverage: RecordingCoverage;
  stamp: RecordingCoverageStamp | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The counts are rule metrics frozen with the attempt's newest ready record,
// so they stay null until that record exists and both counts could be made.
/** The agent activity that fell in the work session's recording gaps. */
async function loadUnrecordedActivity({
  assessmentId,
  database,
}: LoadUnrecordedActivityInput): Promise<UnrecordedAgentActivity | null> {
  const [scope] = await database
    .select({ id: captureScope.id })
    .from(captureScope)
    .where(
      and(
        eq(captureScope.assessmentId, assessmentId),
        eq(captureScope.kind, CaptureScopeKind.Assessment),
      ),
    )
    .limit(1);
  if (!scope) return null;
  const record = await findLatestReadyRecord({ scopeId: scope.id, database });
  if (!record) return null;

  const metrics = await loadRecordMetrics({
    sessionRecordId: record.id,
    database,
  });
  const promptCount = metrics[CaptureMetricName.UnrecordedPromptCount];
  const editCount = metrics[CaptureMetricName.UnrecordedEditCount];
  return typeof promptCount === "number" && typeof editCount === "number"
    ? { promptCount, editCount }
    : null;
}

function toStampedPlayback({
  row,
  unrecordedActivity,
}: ToStampedPlaybackInput): MeasuredPlayback {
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
      unrecordedActivity,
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

  const segments: RecordingPlaybackSegment[] = rows.segments.map((segment) => ({
    id: segment.id,
    recordingId: segment.recordingId,
    stream: toAssessmentRecordingStream(segment.stream),
    startedAt: segment.startedAt,
    endedAt: segment.endedAt,
    mimeType: segment.mimeType,
  }));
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
    ? toStampedPlayback({
        row: stampRow,
        unrecordedActivity:
          kind === AssessmentRecordingKind.WorkSession
            ? await loadUnrecordedActivity({ assessmentId, database })
            : null,
      })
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
