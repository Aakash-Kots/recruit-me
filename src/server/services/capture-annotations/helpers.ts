import {
  AssessmentRecordingKind,
  AssessmentRecordingSegmentStatus,
} from "@/lib/enums/assessment-recordings";
import { toAssessmentRecordingStream } from "@/lib/helpers/assessment-recordings/to-assessment-recording-enums";
import { buildObservationWindows } from "@/lib/helpers/recording-observations/build-observation-windows";
import type { MediaCoverageRow } from "@/lib/types/capture";
import type { RecordingObservationWindow } from "@/lib/types/recording-observations";
import type { DbOrTransaction } from "@/server/db/client";
import { loadRecordingRows } from "@/server/services/assessment-recordings/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadObservationWindowsInput = {
  assessmentId: string;
  /** The record's frozen coverage rows; windows are cut inside its covered screen rows. */
  mediaCoverage: readonly MediaCoverageRow[];
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A session record's covered screen footage cut into observation windows. */
export async function loadObservationWindows({
  assessmentId,
  mediaCoverage,
  database,
}: LoadObservationWindowsInput): Promise<RecordingObservationWindow[]> {
  const { segments } = await loadRecordingRows({
    assessmentId,
    kind: AssessmentRecordingKind.WorkSession,
    database,
  });
  return buildObservationWindows({
    mediaCoverage,
    segments: segments.map((segment) => ({
      id: segment.id,
      recordingId: segment.recordingId,
      stream: toAssessmentRecordingStream(segment.stream),
      // loadRecordingRows reads uploaded segments only.
      status: AssessmentRecordingSegmentStatus.Uploaded,
      storageKey: segment.storageKey,
      mimeType: segment.mimeType,
      startedAt: segment.startedAt,
      endedAt: segment.endedAt,
    })),
  });
}
