import { and, eq } from "drizzle-orm";
import { AssessmentRecordingStatus } from "@/lib/enums/assessment-recordings";
import type { EndAssessmentRecordingInput } from "@/lib/schemas";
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
// whichever reason landed first.
/** End a candidate's live take with the reason the browser reported. */
export async function endRecording({
  userId,
  assessmentId,
  recordingId,
  endReason,
  now,
  database = db,
}: EndRecordingInput): Promise<void> {
  await findRecordingForCandidate({
    userId,
    assessmentId,
    recordingId,
    database,
  });

  await database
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
    );
}
