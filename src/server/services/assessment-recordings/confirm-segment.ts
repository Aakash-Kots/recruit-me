import { and, eq } from "drizzle-orm";
import { ASSESSMENT_RECORDING_SEGMENT_MAX_BYTES } from "@/lib/constants/assessment-recordings";
import {
  AssessmentRecordingKind,
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import { CaptureScopeKind } from "@/lib/enums/capture";
import {
  AssessmentRecordingNotFoundError,
  AssessmentRecordingSegmentIncompleteError,
} from "@/lib/errors/assessment-recordings";
import {
  toAssessmentRecordingKind,
  toAssessmentRecordingStream,
} from "@/lib/helpers/assessment-recordings/to-assessment-recording-enums";
import { markWorkSessionRecordingLive } from "@/server/cache/work-session-recording-live";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentRecording,
  assessmentRecordingSegment,
  candidateProfile,
} from "@/server/db/schema";
import { assertRecordingUploadWindow } from "@/server/services/assessment-recordings/helpers";
import { sendAttemptCaptureScopeAppended } from "@/server/services/capture/send-attempt-capture-scope-appended";
import { getObjectByteSize } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ConfirmSegmentInput = {
  userId: string;
  assessmentId: string;
  segmentId: string;
  /** Server receipt time of the request; the upload window is judged here. */
  now: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Verify a segment's bytes landed at their declared size, then mark it uploaded.
 * Size is re-read from storage because the browser declared the original. A
 * work session's screen segment also keeps its live-recording flag fresh.
 */
export async function confirmSegment({
  userId,
  assessmentId,
  segmentId,
  now,
  database = db,
}: ConfirmSegmentInput): Promise<void> {
  const [owned] = await database
    .select({
      segment: assessmentRecordingSegment,
      kind: assessmentRecording.kind,
      assessment,
    })
    .from(assessmentRecordingSegment)
    .innerJoin(
      assessmentRecording,
      eq(assessmentRecording.id, assessmentRecordingSegment.recordingId),
    )
    .innerJoin(assessment, eq(assessment.id, assessmentRecording.assessmentId))
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, assessment.candidateProfileId),
    )
    .where(
      and(
        eq(assessmentRecordingSegment.id, segmentId),
        eq(assessment.id, assessmentId),
        eq(candidateProfile.userId, userId),
      ),
    )
    .limit(1);

  if (!owned) throw new AssessmentRecordingNotFoundError();
  if (owned.segment.status === AssessmentRecordingSegmentStatus.Uploaded) {
    return;
  }
  const kind = toAssessmentRecordingKind(owned.kind);
  await assertRecordingUploadWindow({
    assessment: owned.assessment,
    kind,
    now,
    database,
  });

  const storedByteSize = await getObjectByteSize(owned.segment.storageKey);
  if (
    storedByteSize !== owned.segment.byteSize ||
    storedByteSize > ASSESSMENT_RECORDING_SEGMENT_MAX_BYTES
  ) {
    throw new AssessmentRecordingSegmentIncompleteError(
      `Uploaded ${storedByteSize} bytes for segment ${segmentId}, expected ${owned.segment.byteSize}`,
    );
  }

  await database
    .update(assessmentRecordingSegment)
    .set({
      status: AssessmentRecordingSegmentStatus.Uploaded,
      uploadedAt: now,
    })
    .where(eq(assessmentRecordingSegment.id, segmentId));
  await sendAttemptCaptureScopeAppended({
    assessmentId,
    scopeKind:
      kind === AssessmentRecordingKind.FollowUp
        ? CaptureScopeKind.FollowUp
        : CaptureScopeKind.Assessment,
    database,
  });
  if (
    kind === AssessmentRecordingKind.WorkSession &&
    toAssessmentRecordingStream(owned.segment.stream) ===
      AssessmentRecordingStream.Screen
  ) {
    await markWorkSessionRecordingLive(assessmentId);
  }
}
