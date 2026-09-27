import { eq } from "drizzle-orm";
import { WORKBENCH_TELEMETRY_LATE_GRACE_MS } from "@/lib/constants/workbench";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import type { AiCollaborationSettleState } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment } from "@/server/db/schema";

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

// The judge reads telemetry that keeps landing after submit, so the pipeline
// waits it out. A run with no submit time has nothing late to wait for.
/** When an assessment's late telemetry has settled. */
export async function readAiCollaborationSettleState({
  assessmentId,
  database = db,
}: ReadAiCollaborationSettleStateInput): Promise<AiCollaborationSettleState> {
  const [row] = await database
    .select({ submittedAt: assessment.submittedAt })
    .from(assessment)
    .where(eq(assessment.id, assessmentId))
    .limit(1);

  if (row === undefined) throw new AssessmentNotFoundError();
  const settleAt =
    row.submittedAt === null
      ? new Date()
      : new Date(row.submittedAt.getTime() + WORKBENCH_TELEMETRY_LATE_GRACE_MS);

  return { settleAt: settleAt.toISOString() };
}
