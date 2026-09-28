import { addSeconds } from "date-fns";
import { and, asc, eq } from "drizzle-orm";
import { ASSESSMENT_RECORDING_SIGNED_URL_TTL_SECONDS } from "@/lib/constants/assessment-recordings";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import {
  AssessmentRecordingKind,
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStatus,
  type AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import {
  AssessmentRecordingNotFoundError,
  AssessmentRecordingWindowClosedError,
} from "@/lib/errors/assessment-recordings";
import { resolveFollowUpExpiresAt } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-expires-at";
import { sumFollowUpSuggestedMinutes } from "@/lib/helpers/assessment-follow-ups/summarize-pinned-follow-up";
import { toAssessmentFollowUpStatus } from "@/lib/helpers/assessment-follow-ups/to-assessment-follow-up-status";
import { isRecordingUploadWindowOpen } from "@/lib/helpers/assessment-recordings/is-recording-upload-window-open";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import type { RecordingSegmentUrls } from "@/lib/types/assessment-recordings";
import type { DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentRecording,
  assessmentRecordingSegment,
  candidateProfile,
} from "@/server/db/schema";
import type {
  Assessment,
  AssessmentRecording,
  AssessmentRecordingSegment,
} from "@/server/db/types";
import { findFollowUpByAssessmentId } from "@/server/services/assessment-follow-ups/helpers";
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

type AssertRecordingUploadWindowInput = {
  assessment: Assessment;
  kind: AssessmentRecordingKind;
  now: Date;
  database: DbOrTransaction;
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

// An expired follow-up is judged from when it was due to close in progress; one
// a company closed early only keeps its window a little longer than it needs.
/** Throw unless a take of this kind on the assessment still accepts uploads at `now`. */
export async function assertRecordingUploadWindow({
  assessment: row,
  kind,
  now,
  database,
}: AssertRecordingUploadWindowInput): Promise<void> {
  if (kind === AssessmentRecordingKind.WorkSession) {
    const isOpen = isRecordingUploadWindowOpen({
      kind,
      assessmentStatus: toAssessmentStatus(row.status),
      submittedAt: row.submittedAt,
      now,
    });
    if (!isOpen) throw new AssessmentRecordingWindowClosedError();
    return;
  }

  const followUp = await findFollowUpByAssessmentId({
    assessmentId: row.id,
    database,
  });
  const followUpStatus =
    followUp === null ? null : toAssessmentFollowUpStatus(followUp.status);
  const closedAt =
    followUp === null
      ? null
      : followUpStatus === AssessmentFollowUpStatus.Completed
        ? followUp.completedAt
        : resolveFollowUpExpiresAt({
            status: AssessmentFollowUpStatus.InProgress,
            dueAt: followUp.dueAt,
            startedAt: followUp.startedAt,
            totalSuggestedMinutes: sumFollowUpSuggestedMinutes(
              row.followUpQuestions ?? [],
            ),
          });
  const isOpen = isRecordingUploadWindowOpen({
    kind,
    followUpStatus,
    closedAt,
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
  return `assessment-recordings/${assessmentId}/${recordingId}/${stream}/${ordinal}.${extension}`;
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
