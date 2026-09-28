import type { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import type { RecordingSegmentUrls } from "@/lib/types/assessment-recordings";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  loadRecordingPlaybackRows,
  signRecordingSegments,
} from "@/server/services/assessment-recordings/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SignRecordingSegmentUrlsInput = {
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

// A long recording outlives its first batch of playback URLs, so the player
// swaps in a fresh batch before they expire.
/** Re-sign every uploaded segment of one kind of recording for a workspace member. */
export async function signRecordingSegmentUrls({
  organizationId,
  actorUserId,
  assessmentId,
  kind,
  now,
  database = dbRead,
}: SignRecordingSegmentUrlsInput): Promise<RecordingSegmentUrls> {
  const { segments } = await loadRecordingPlaybackRows({
    organizationId,
    actorUserId,
    assessmentId,
    kind,
    database,
  });
  return signRecordingSegments({ segments, now });
}
