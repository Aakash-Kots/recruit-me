import { and, eq, inArray, isNotNull, lt, or } from "drizzle-orm";
import { CLOSED_FOLLOW_UP_STATUSES } from "@/lib/constants/assessment-follow-ups";
import {
  LIVE_SANDBOX_STATUSES,
  WORKBENCH_FOLLOW_UP_TEARDOWN_GRACE_MS,
} from "@/lib/constants/workbench";
import { SandboxTerminationReason } from "@/lib/enums/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentFollowUp, assessmentSandbox } from "@/server/db/schema";
import { terminateSandbox } from "@/server/services/workbench/terminate-sandbox";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TerminateEndedSandboxesInput = {
  now: Date;
  database?: DbOrTransaction;
};

type TerminateEndedSandboxesResult = {
  terminatedCount: number;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The follow-up close workflow kills a box once its diff is saved; this is the
// backstop. A closed follow-up's box is spared for a grace period so the sweep
// never kills it before the close workflow has captured the diff.
/** Kill every live sandbox whose follow-up is over. */
export async function terminateEndedSandboxes({
  now,
  database = db,
}: TerminateEndedSandboxesInput): Promise<TerminateEndedSandboxesResult> {
  const closedBefore = new Date(
    now.getTime() - WORKBENCH_FOLLOW_UP_TEARDOWN_GRACE_MS,
  );

  const rows = await database
    .select({ assessmentId: assessmentSandbox.assessmentId })
    .from(assessmentSandbox)
    .innerJoin(
      assessmentFollowUp,
      eq(assessmentFollowUp.assessmentId, assessmentSandbox.assessmentId),
    )
    .where(
      and(
        inArray(assessmentSandbox.status, [...LIVE_SANDBOX_STATUSES]),
        inArray(assessmentFollowUp.status, [...CLOSED_FOLLOW_UP_STATUSES]),
        or(
          isNotNull(assessmentFollowUp.finalDiffStorageKey),
          lt(assessmentFollowUp.updatedAt, closedBefore),
        ),
      ),
    );

  let terminatedCount = 0;
  for (const row of rows) {
    try {
      await terminateSandbox({
        assessmentId: row.assessmentId,
        reason: SandboxTerminationReason.FollowUpClosed,
        database,
      });
      terminatedCount += 1;
    } catch {
      // Left live for the next tick rather than failing the whole sweep.
    }
  }

  return { terminatedCount };
}
