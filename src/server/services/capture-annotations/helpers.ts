import {
  AssessmentRecordingKind,
  AssessmentRecordingSegmentStatus,
} from "@/lib/enums/assessment-recordings";
import { toAssessmentRecordingStream } from "@/lib/helpers/assessment-recordings/to-assessment-recording-enums";
import { buildObservationWindows } from "@/lib/helpers/recording-observations/build-observation-windows";
import type { MediaCoverageRow } from "@/lib/types/capture";
import type {
  RecordingObservationSegment,
  RecordingObservationWindow,
} from "@/lib/types/recording-observations";
import type { DbOrTransaction } from "@/server/db/client";
import { loadRecordingRows } from "@/server/services/assessment-recordings/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadObservationSegmentsInput = {
  assessmentId: string;
  database: DbOrTransaction;
};

type LoadObservationWindowsInput = {
  assessmentId: string;
  /** The record's frozen coverage rows; windows are cut inside its covered screen rows. */
  mediaCoverage: readonly MediaCoverageRow[];
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** An assessment's uploaded work-session segments, with the take each belongs to. */
export async function loadObservationSegments({
  assessmentId,
  database,
}: LoadObservationSegmentsInput): Promise<RecordingObservationSegment[]> {
  const { segments } = await loadRecordingRows({
    assessmentId,
    kind: AssessmentRecordingKind.WorkSession,
    database,
  });
  return segments.map((segment) => ({
    id: segment.id,
    recordingId: segment.recordingId,
    stream: toAssessmentRecordingStream(segment.stream),
    // loadRecordingRows reads uploaded segments only.
    status: AssessmentRecordingSegmentStatus.Uploaded,
    storageKey: segment.storageKey,
    mimeType: segment.mimeType,
    startedAt: segment.startedAt,
    endedAt: segment.endedAt,
  }));
}

/** A session record's covered screen footage cut into observation windows. */
export async function loadObservationWindows({
  assessmentId,
  mediaCoverage,
  database,
}: LoadObservationWindowsInput): Promise<RecordingObservationWindow[]> {
  return buildObservationWindows({
    mediaCoverage,
    segments: await loadObservationSegments({ assessmentId, database }),
  });
}
