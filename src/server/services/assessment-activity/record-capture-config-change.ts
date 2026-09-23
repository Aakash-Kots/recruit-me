import { and, eq, isNull, lt, or } from "drizzle-orm";
import type { CaptureConfigChange } from "@/lib/types/harness";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentRepository } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordCaptureConfigChangeInput = {
  assessmentRepositoryId: string;
  change: CaptureConfigChange;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Each ref is walked separately, so the write only ever moves forward: a branch
// with an older config change never overwrites a newer one another branch found.
/** Record a post-baseline capture config change if it is the newest seen so far. */
export async function recordCaptureConfigChange({
  assessmentRepositoryId,
  change,
  database = db,
}: RecordCaptureConfigChangeInput): Promise<void> {
  await database
    .update(assessmentRepository)
    .set({
      captureConfigModifiedSha: change.sha,
      captureConfigModifiedAt: change.modifiedAt,
    })
    .where(
      and(
        eq(assessmentRepository.id, assessmentRepositoryId),
        or(
          isNull(assessmentRepository.captureConfigModifiedAt),
          lt(assessmentRepository.captureConfigModifiedAt, change.modifiedAt),
        ),
      ),
    );
}
