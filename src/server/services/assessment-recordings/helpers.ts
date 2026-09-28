import { addSeconds } from "date-fns";
import { and, asc, desc, eq } from "drizzle-orm";
import {
  ASSESSMENT_RECORDING_SIGNED_URL_TTL_SECONDS,
  ASSESSMENT_RECORDING_STORAGE_PREFIX,
} from "@/lib/constants/assessment-recordings";
import {
  type AssessmentRecordingEndReason,
  type AssessmentRecordingKind,
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStatus,
  type AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import {
  AssessmentRecordingNotFoundError,
  AssessmentRecordingWindowClosedError,
} from "@/lib/errors/assessment-recordings";
import { isRecordingUploadWindowOpen } from "@/lib/helpers/assessment-recordings/is-recording-upload-window-open";
import {
  toAssessmentRecordingEndReason,
  toAssessmentRecordingStatus,
} from "@/lib/helpers/assessment-recordings/to-assessment-recording-enums";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import type {
  RecordingPlaybackTake,
  RecordingSegmentUrls,
} from "@/lib/types/assessment-recordings";
import type { DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentRecording,
  assessmentRecordingCoverage,
  assessmentRecordingSegment,
  candidateProfile,
} from "@/server/db/schema";
import type {
  Assessment,
  AssessmentRecording,
  AssessmentRecordingCoverage,
  AssessmentRecordingSegment,
} from "@/server/db/types";
import { findAssessmentForOrganization } from "@/server/services/assessments/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { createSignedUrls } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindRecordingForCandidateInput = {
  userId: string;
  assessmentId: string;
  recordingId: string;
  database: DbOrTransaction;
};

type OwnedRecording = {
  recording: AssessmentRecording;
  assessment: Assessment;
};

type FindLiveRecordingInput = {
  assessmentId: string;
  kind: AssessmentRecordingKind;
  database: DbOrTransaction;
};

type CloseLiveRecordingInput = {
  recording: AssessmentRecording;
  endReason: AssessmentRecordingEndReason;
  database: DbOrTransaction;
};

type FindRecordingCoverageStampInput = {
  assessmentId: string;
  kind: AssessmentRecordingKind;
  database: DbOrTransaction;
};

type AssertRecordingUploadWindowInput = {
  assessment: Assessment;
  now: Date;
};

type BuildRecordingSegmentStorageKeyInput = {
  assessmentId: string;
  recordingId: string;
  stream: AssessmentRecordingStream;
  ordinal: number;
  extension: string;
};

type LoadRecordingPlaybackRowsInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  kind: AssessmentRecordingKind;
  database: DbOrTransaction;
};

type RecordingPlaybackRows = {
  assessment: Assessment;
  takes: AssessmentRecording[];
  segments: AssessmentRecordingSegment[];
};

type SignRecordingSegmentsInput = {
  segments: readonly AssessmentRecordingSegment[];
  now: Date;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The join through candidateProfile.userId is the authorization, as for the
// assessment itself; a take id from another candidate reads as not found.
/** A candidate's take on one of their assessments, with that assessment. */
export async function findRecordingForCandidate({
  userId,
  assessmentId,
  recordingId,
  database,
}: FindRecordingForCandidateInput): Promise<OwnedRecording> {
  const [row] = await database
    .select({ recording: assessmentRecording, assessment })
    .from(assessmentRecording)
    .innerJoin(assessment, eq(assessment.id, assessmentRecording.assessmentId))
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, assessment.candidateProfileId),
    )
    .where(
      and(
        eq(assessmentRecording.id, recordingId),
        eq(assessment.id, assessmentId),
        eq(candidateProfile.userId, userId),
      ),
    )
    .limit(1);

  if (!row) throw new AssessmentRecordingNotFoundError();
  return row;
}

// The partial unique index on live takes allows at most one per kind.
/** The take of one kind still capturing on an assessment, or null when none is. */
export async function findLiveRecording({
  assessmentId,
  kind,
  database,
}: FindLiveRecordingInput): Promise<AssessmentRecording | null> {
  const [live] = await database
    .select()
    .from(assessmentRecording)
    .where(
      and(
        eq(assessmentRecording.assessmentId, assessmentId),
        eq(assessmentRecording.kind, kind),
        eq(assessmentRecording.status, AssessmentRecordingStatus.Recording),
      ),
    )
    .limit(1);
  return live ?? null;
}

// A take nobody ended is closed where its footage stops, at its last segment,
// so the stretch after it reads as a gap rather than as recorded time.
/** End a take left capturing, at its last segment's end, with the reason it was closed. */
export async function closeLiveRecording({
  recording,
  endReason,
  database,
}: CloseLiveRecordingInput): Promise<AssessmentRecording> {
  const [lastSegment] = await database
    .select({ endedAt: assessmentRecordingSegment.endedAt })
    .from(assessmentRecordingSegment)
    .where(eq(assessmentRecordingSegment.recordingId, recording.id))
    .orderBy(desc(assessmentRecordingSegment.endedAt))
    .limit(1);

  const [closed] = await database
    .update(assessmentRecording)
    .set({
      status: AssessmentRecordingStatus.Ended,
      endedAt: lastSegment?.endedAt ?? recording.startedAt,
      endReason,
    })
    .where(
      and(
        eq(assessmentRecording.id, recording.id),
        eq(assessmentRecording.status, AssessmentRecordingStatus.Recording),
      ),
    )
    .returning();
  return closed ?? recording;
}

/** One take as the player and the gap reasons read it. */
export function toRecordingPlaybackTake(
  take: AssessmentRecording,
): RecordingPlaybackTake {
  return {
    id: take.id,
    status: toAssessmentRecordingStatus(take.status),
    startedAt: take.startedAt,
    endedAt: take.endedAt,
    endReason: toAssessmentRecordingEndReason(take.endReason),
  };
}

/** The coverage stamped for one kind of recording on an assessment, or null before it is finalized. */
export async function findRecordingCoverageStamp({
  assessmentId,
  kind,
  database,
}: FindRecordingCoverageStampInput): Promise<AssessmentRecordingCoverage | null> {
  const [stamp] = await database
    .select()
    .from(assessmentRecordingCoverage)
    .where(
      and(
        eq(assessmentRecordingCoverage.assessmentId, assessmentId),
        eq(assessmentRecordingCoverage.kind, kind),
      ),
    )
    .limit(1);
  return stamp ?? null;
}

/** Throw unless the assessment still accepts recording uploads at `now`. */
export function assertRecordingUploadWindow({
  assessment: row,
  now,
}: AssertRecordingUploadWindowInput): void {
  const isOpen = isRecordingUploadWindowOpen({
    assessmentStatus: toAssessmentStatus(row.status),
    submittedAt: row.submittedAt,
    now,
  });
  if (!isOpen) throw new AssessmentRecordingWindowClosedError();
}

// Built from server-held ids and a whitelisted extension only, so no client
// value decides where the bytes land.
/** The bucket key one segment of one take is stored under. */
export function buildRecordingSegmentStorageKey({
  assessmentId,
  recordingId,
  stream,
  ordinal,
  extension,
}: BuildRecordingSegmentStorageKeyInput): string {
  return `${ASSESSMENT_RECORDING_STORAGE_PREFIX}/${assessmentId}/${recordingId}/${stream}/${ordinal}.${extension}`;
}

/** A workspace member's view of an assessment's takes and uploaded segments of one kind. */
export async function loadRecordingPlaybackRows({
  organizationId,
  actorUserId,
  assessmentId,
  kind,
  database,
}: LoadRecordingPlaybackRowsInput): Promise<RecordingPlaybackRows> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const row = await findAssessmentForOrganization({
    organizationId,
    assessmentId,
    database,
  });
  if (!row) throw new AssessmentNotFoundError();

  const takes = await database
    .select()
    .from(assessmentRecording)
    .where(
      and(
        eq(assessmentRecording.assessmentId, assessmentId),
        eq(assessmentRecording.kind, kind),
      ),
    )
    .orderBy(asc(assessmentRecording.startedAt));

  const segmentRows = await database
    .select({ segment: assessmentRecordingSegment })
    .from(assessmentRecordingSegment)
    .innerJoin(
      assessmentRecording,
      eq(assessmentRecording.id, assessmentRecordingSegment.recordingId),
    )
    .where(
      and(
        eq(assessmentRecording.assessmentId, assessmentId),
        eq(assessmentRecording.kind, kind),
        eq(
          assessmentRecordingSegment.status,
          AssessmentRecordingSegmentStatus.Uploaded,
        ),
      ),
    )
    .orderBy(asc(assessmentRecordingSegment.startedAt));

  return {
    assessment: row,
    takes,
    segments: segmentRows.map(({ segment }) => segment),
  };
}

/** Sign every segment for playback in one request, keyed by segment id. */
export async function signRecordingSegments({
  segments,
  now,
}: SignRecordingSegmentsInput): Promise<RecordingSegmentUrls> {
  const urlsByKey = await createSignedUrls(
    segments.map((segment) => segment.storageKey),
    ASSESSMENT_RECORDING_SIGNED_URL_TTL_SECONDS,
  );

  return {
    signedUrls: Object.fromEntries(
      segments.flatMap((segment) => {
        const url = urlsByKey[segment.storageKey];
        return url === undefined ? [] : [[segment.id, url]];
      }),
    ),
    expiresAt: addSeconds(now, ASSESSMENT_RECORDING_SIGNED_URL_TTL_SECONDS),
  };
}
