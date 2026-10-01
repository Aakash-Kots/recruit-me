import { eq } from "drizzle-orm";
import { ASSESSMENT_KIND_POLICIES } from "@/lib/constants/assessment-kinds";
import {
  ASSESSMENT_RECORDING_CONTAINER_EXTENSIONS,
  ASSESSMENT_RECORDING_MAX_SEGMENTS_PER_STREAM,
  ASSESSMENT_RECORDING_SEGMENT_MAX_BYTES,
  ASSESSMENT_RECORDING_SEGMENT_MS,
  ASSESSMENT_RECORDING_SEGMENT_SLACK_MS,
} from "@/lib/constants/assessment-recordings";
import {
  AssessmentRecordingKind,
  AssessmentRecordingSegmentStatus,
  type AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import { AssessmentRecordingSegmentRejectedError } from "@/lib/errors/assessment-recordings";
import { toAssessmentRecordingKind } from "@/lib/helpers/assessment-recordings/to-assessment-recording-enums";
import { toAssessmentKindFields } from "@/lib/helpers/assessments/to-assessment-kind-fields";
import { toBaseMimeType } from "@/lib/helpers/common/to-base-mime-type";
import type { RecordingSegmentUploadTicket } from "@/lib/types/assessment-recordings";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentRecordingSegment } from "@/server/db/schema";
import {
  assertRecordingUploadWindow,
  buildRecordingSegmentStorageKey,
  findRecordingForCandidate,
} from "@/server/services/assessment-recordings/helpers";
import { createSignedUploadUrl } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateSegmentUploadInput = {
  userId: string;
  assessmentId: string;
  recordingId: string;
  stream: AssessmentRecordingStream;
  ordinal: number;
  mimeType: string;
  startedAt: Date;
  endedAt: Date;
  byteSize: number;
  /** Server receipt time of the request; the upload window is judged here. */
  now: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// An ended take still accepts segments while the window is open: the final
// rotation flushes after the take ends. A retry of a pending ordinal refreshes
// its row and URL; an ordinal already verified is never overwritten. A
// work-session take only stores the streams its assessment kind records.
/** Validate one finished segment and mint the URL its bytes are PUT to. */
export async function createSegmentUpload({
  userId,
  assessmentId,
  recordingId,
  stream,
  ordinal,
  mimeType,
  startedAt,
  endedAt,
  byteSize,
  now,
  database = db,
}: CreateSegmentUploadInput): Promise<RecordingSegmentUploadTicket> {
  const owned = await findRecordingForCandidate({
    userId,
    assessmentId,
    recordingId,
    database,
  });
  const recordingKind = toAssessmentRecordingKind(owned.recording.kind);
  await assertRecordingUploadWindow({
    assessment: owned.assessment,
    kind: recordingKind,
    now,
    database,
  });

  const { workSessionStreams } =
    ASSESSMENT_KIND_POLICIES[toAssessmentKindFields(owned.assessment).kind];
  const extension =
    ASSESSMENT_RECORDING_CONTAINER_EXTENSIONS[toBaseMimeType(mimeType)];
  const durationMs = endedAt.getTime() - startedAt.getTime();
  if (
    (recordingKind === AssessmentRecordingKind.WorkSession &&
      !workSessionStreams.includes(stream)) ||
    extension === undefined ||
    byteSize > ASSESSMENT_RECORDING_SEGMENT_MAX_BYTES ||
    ordinal >= ASSESSMENT_RECORDING_MAX_SEGMENTS_PER_STREAM ||
    durationMs <= 0 ||
    durationMs >
      ASSESSMENT_RECORDING_SEGMENT_MS + ASSESSMENT_RECORDING_SEGMENT_SLACK_MS
  ) {
    throw new AssessmentRecordingSegmentRejectedError();
  }

  const storageKey = buildRecordingSegmentStorageKey({
    assessmentId,
    recordingId,
    stream,
    ordinal,
    extension,
  });
  const metadata = { storageKey, mimeType, startedAt, endedAt, byteSize };

  const [segment] = await database
    .insert(assessmentRecordingSegment)
    .values({ recordingId, stream, ordinal, ...metadata })
    .onConflictDoUpdate({
      target: [
        assessmentRecordingSegment.recordingId,
        assessmentRecordingSegment.stream,
        assessmentRecordingSegment.ordinal,
      ],
      set: metadata,
      setWhere: eq(
        assessmentRecordingSegment.status,
        AssessmentRecordingSegmentStatus.Pending,
      ),
    })
    .returning({ id: assessmentRecordingSegment.id });
  if (!segment) throw new AssessmentRecordingSegmentRejectedError();

  const { uploadUrl } = await createSignedUploadUrl(storageKey, {
    upsert: true,
  });
  return { segmentId: segment.id, uploadUrl };
}
