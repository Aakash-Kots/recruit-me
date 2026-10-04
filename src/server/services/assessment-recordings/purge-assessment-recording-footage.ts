import { and, eq, inArray } from "drizzle-orm";
import { ASSESSMENT_RECORDING_STORAGE_PREFIX } from "@/lib/constants/assessment-recordings";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import { CaptureScopeKind } from "@/lib/enums/capture";
import type { PurgedRecordingFootage } from "@/lib/types/assessment-recordings";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentRecording,
  assessmentRecordingCoverage,
  assessmentRecordingSegment,
} from "@/server/db/schema";
import { finalizeAssessmentRecording } from "@/server/services/assessment-recordings/finalize-assessment-recording";
import { findRecordingCoverageStamp } from "@/server/services/assessment-recordings/helpers";
import { sendAttemptCaptureScopeAppended } from "@/server/services/capture/send-attempt-capture-scope-appended";
import { listObjectPaths, removeObjects } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PurgeAssessmentRecordingFootageInput = {
  assessmentId: string;
  now: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A cancelled or expired attempt never went through the finalize job, so it is
// stamped here first: the coverage must outlive the footage. The whole folder
// goes, so an upload that landed after its row was dropped goes with it. Takes
// stay as the record of when the candidate was recorded.
/** Delete an assessment's recording footage and segment rows, keeping its stamped coverage. */
export async function purgeAssessmentRecordingFootage({
  assessmentId,
  now,
  database = db,
}: PurgeAssessmentRecordingFootageInput): Promise<PurgedRecordingFootage> {
  const kind = AssessmentRecordingKind.WorkSession;
  const stamp = await findRecordingCoverageStamp({
    assessmentId,
    kind,
    database,
  });
  if (stamp?.footageDeletedAt) return { removedObjectCount: 0 };
  if (!stamp) {
    await finalizeAssessmentRecording({ assessmentId, now, database });
  }

  const objectPaths = await listObjectPaths(
    `${ASSESSMENT_RECORDING_STORAGE_PREFIX}/${assessmentId}`,
  );
  await removeObjects(objectPaths);

  await database
    .delete(assessmentRecordingSegment)
    .where(
      inArray(
        assessmentRecordingSegment.recordingId,
        database
          .select({ id: assessmentRecording.id })
          .from(assessmentRecording)
          .where(eq(assessmentRecording.assessmentId, assessmentId)),
      ),
    );

  await database
    .update(assessmentRecordingCoverage)
    .set({ footageDeletedAt: now })
    .where(
      and(
        eq(assessmentRecordingCoverage.assessmentId, assessmentId),
        eq(assessmentRecordingCoverage.kind, kind),
      ),
    );
  // Every take's segments went, the follow-up's too, so both scopes re-project.
  await Promise.all(
    [CaptureScopeKind.Assessment, CaptureScopeKind.FollowUp].map((scopeKind) =>
      sendAttemptCaptureScopeAppended({ assessmentId, scopeKind, database }),
    ),
  );

  return { removedObjectCount: objectPaths.length };
}
