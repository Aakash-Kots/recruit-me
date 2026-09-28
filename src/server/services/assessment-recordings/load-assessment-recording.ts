import { min } from "date-fns";
import {
  type AssessmentRecordingKind,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import { resolveRecordingCoverage } from "@/lib/helpers/assessment-recordings/resolve-recording-coverage";
import {
  toAssessmentRecordingEndReason,
  toAssessmentRecordingStatus,
  toAssessmentRecordingStream,
} from "@/lib/helpers/assessment-recordings/to-assessment-recording-enums";
import type {
  AssessmentRecordingPlayback,
  RecordingPlaybackSegment,
} from "@/lib/types/assessment-recordings";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  loadRecordingPlaybackRows,
  signRecordingSegments,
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

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The clock runs from the start to the submission, or to now while the work is
// still live, so time not yet elapsed never reads as a gap. Coverage counts the
// screen alone: it is the stream a company is promised.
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

  const clockWindow = {
    startedAt: rows.assessment.startedAt ?? now,
    endedAt:
      rows.assessment.submittedAt ??
      min([rows.assessment.dueAt ?? now, now]),
  };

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

  return {
    kind,
    clockWindow,
    takes: rows.takes.map((take) => ({
      id: take.id,
      status: toAssessmentRecordingStatus(take.status),
      startedAt: take.startedAt,
      endedAt: take.endedAt,
      endReason: toAssessmentRecordingEndReason(take.endReason),
    })),
    screenSegments,
    cameraSegments: segments.filter(
      (segment) => segment.stream === AssessmentRecordingStream.Camera,
    ),
    urls: await signRecordingSegments({ segments: rows.segments, now }),
    coverage: resolveRecordingCoverage({ clockWindow, spans: screenSegments }),
  };
}
