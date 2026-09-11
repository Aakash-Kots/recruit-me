import { and, eq, inArray } from "drizzle-orm";
import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import { LIVE_SANDBOX_STATUSES } from "@/lib/constants/workbench";
import { SandboxTerminationReason } from "@/lib/enums/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment, assessmentSandbox } from "@/server/db/schema";
import { terminateSandbox } from "@/server/services/workbench/terminate-sandbox";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TerminateEndedSandboxesInput = {
  database?: DbOrTransaction;
};

type TerminateEndedSandboxesResult = {
  terminatedCount: number;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The freeze workflow kills a sandbox on submit and cancel; this is the backstop
// for an assessment that ended some other way, such as expiring.
/** Kill every live sandbox whose assessment is over. */
export async function terminateEndedSandboxes({
  database = db,
}: TerminateEndedSandboxesInput): Promise<TerminateEndedSandboxesResult> {
  const rows = await database
    .select({ assessmentId: assessmentSandbox.assessmentId })
    .from(assessmentSandbox)
    .innerJoin(assessment, eq(assessment.id, assessmentSandbox.assessmentId))
    .where(
      and(
        inArray(assessmentSandbox.status, [...LIVE_SANDBOX_STATUSES]),
        inArray(assessment.status, [...ASSESSMENT_TERMINAL_STATUSES]),
      ),
    );

  let terminatedCount = 0;
  for (const row of rows) {
    try {
      await terminateSandbox({
        assessmentId: row.assessmentId,
        reason: SandboxTerminationReason.AssessmentClosed,
        database,
      });
      terminatedCount += 1;
    } catch {
      // Left live for the next tick rather than failing the whole sweep.
    }
  }

  return { terminatedCount };
}
