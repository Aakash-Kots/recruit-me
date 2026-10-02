import { and, eq } from "drizzle-orm";
import {
  AssessmentRecordingKind,
  AssessmentRecordingStatus,
} from "@/lib/enums/assessment-recordings";
import { toAssessmentRecordingKind } from "@/lib/helpers/assessment-recordings/to-assessment-recording-enums";
import type { EndAssessmentRecordingInput } from "@/lib/schemas";
import { clearWorkSessionRecordingLive } from "@/server/cache/work-session-recording-live";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentRecording } from "@/server/db/schema";
import { findRecordingForCandidate } from "@/server/services/assessment-recordings/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EndRecordingInput = {
  userId: string;
  assessmentId: string;
  recordingId: string;
  endReason: EndAssessmentRecordingInput["endReason"];
  /** Server receipt time of the request; the take ends here. */
  now: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Ending an ended take is a no-op, so a stop racing a lost-device stop keeps
// whichever reason landed first, and a late stop never clears a newer take's flag.
/** End a candidate's live take with the reason the browser reported. */
export async function endRecording({
  userId,
  assessmentId,
  recordingId,
  endReason,
  now,
  database = db,
}: EndRecordingInput): Promise<void> {
  const { recording } = await findRecordingForCandidate({
    userId,
    assessmentId,
    recordingId,
    database,
  });

  const ended = await database
    .update(assessmentRecording)
    .set({
      status: AssessmentRecordingStatus.Ended,
      endedAt: now,
      endReason,
    })
    .where(
      and(
        eq(assessmentRecording.id, recordingId),
        eq(assessmentRecording.status, AssessmentRecordingStatus.Recording),
      ),
    )
    .returning({ id: assessmentRecording.id });
  if (
    ended.length > 0 &&
    toAssessmentRecordingKind(recording.kind) ===
      AssessmentRecordingKind.WorkSession
  ) {
    await clearWorkSessionRecordingLive(assessmentId);
  }
}
