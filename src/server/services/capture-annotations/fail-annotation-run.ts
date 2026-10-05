import { and, eq } from "drizzle-orm";
import { CAPTURE_ANNOTATION_VERSIONS } from "@/lib/constants/capture";
import { CaptureAnnotationRunStatus } from "@/lib/enums/capture";
import type { CaptureAnnotationRequestedEvent } from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import { captureAnnotationRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FailAnnotationRunInput = CaptureAnnotationRequestedEvent & {
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Keyed like the claim, since a failed run's handler sees only its event.
// Guarded on running, so a late failure never undoes a completed run.
/** Mark a labelling run failed, so the next request reopens it. */
export async function failAnnotationRun({
  sessionRecordId,
  kind,
  database = db,
}: FailAnnotationRunInput): Promise<void> {
  await database
    .update(captureAnnotationRun)
    .set({ status: CaptureAnnotationRunStatus.Failed })
    .where(
      and(
        eq(captureAnnotationRun.sessionRecordId, sessionRecordId),
        eq(captureAnnotationRun.kind, kind),
        eq(captureAnnotationRun.version, CAPTURE_ANNOTATION_VERSIONS[kind]),
        eq(captureAnnotationRun.status, CaptureAnnotationRunStatus.Running),
      ),
    );
}
