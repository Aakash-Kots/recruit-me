import { and, eq } from "drizzle-orm";
import { ReasoningSnapshotStatus } from "@/lib/enums/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentReasoningSnapshot } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FailReasoningSnapshotInput = {
  assessmentId: string;
  error: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Scoped on the pending status so a late onFailure cannot reopen a row a
// completed run already settled; the assessment's singleton means at most one
// pending row exists, so the assessment id is enough to find it.
/** Settle a run's pending reasoning snapshot as failed after the worker gave up. */
export async function failReasoningSnapshot({
  assessmentId,
  error,
  database = db,
}: FailReasoningSnapshotInput): Promise<void> {
  await database
    .update(assessmentReasoningSnapshot)
    .set({
      status: ReasoningSnapshotStatus.Failed,
      error,
      completedAt: new Date(),
    })
    .where(
      and(
        eq(assessmentReasoningSnapshot.assessmentId, assessmentId),
        eq(assessmentReasoningSnapshot.status, ReasoningSnapshotStatus.Pending),
      ),
    );
}
