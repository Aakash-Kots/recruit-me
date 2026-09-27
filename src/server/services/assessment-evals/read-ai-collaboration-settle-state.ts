import { and, eq, ne } from "drizzle-orm";
import { WORKBENCH_TELEMETRY_LATE_GRACE_MS } from "@/lib/constants/workbench";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import {
  ReasoningSnapshotStatus,
  ReasoningSnapshotTrigger,
} from "@/lib/enums/workbench";
import type { AiCollaborationSettleState } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment, assessmentReasoningSnapshot } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadAiCollaborationSettleStateInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The judge reads telemetry that keeps landing after submit and a narrative the
// final reasoning run writes later still, so the pipeline waits on both. A run
// with no submit time has nothing late to wait for.
/** When an assessment's late telemetry has settled, and whether its final reasoning run has finished. */
export async function readAiCollaborationSettleState({
  assessmentId,
  database = db,
}: ReadAiCollaborationSettleStateInput): Promise<AiCollaborationSettleState> {
  const [[row], [finalSnapshot]] = await Promise.all([
    database
      .select({ submittedAt: assessment.submittedAt })
      .from(assessment)
      .where(eq(assessment.id, assessmentId))
      .limit(1),
    database
      .select({ id: assessmentReasoningSnapshot.id })
      .from(assessmentReasoningSnapshot)
      .where(
        and(
          eq(assessmentReasoningSnapshot.assessmentId, assessmentId),
          eq(assessmentReasoningSnapshot.trigger, ReasoningSnapshotTrigger.Final),
          ne(assessmentReasoningSnapshot.status, ReasoningSnapshotStatus.Pending),
        ),
      )
      .limit(1),
  ]);

  if (row === undefined) throw new AssessmentNotFoundError();
  const settleAt =
    row.submittedAt === null
      ? new Date()
      : new Date(row.submittedAt.getTime() + WORKBENCH_TELEMETRY_LATE_GRACE_MS);

  return {
    settleAt: settleAt.toISOString(),
    isFinalSnapshotSettled: finalSnapshot !== undefined,
  };
}
