import { and, eq, inArray, isNotNull, lt, or } from "drizzle-orm";
import { CLOSED_FOLLOW_UP_STATUSES } from "@/lib/constants/assessment-follow-ups";
import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import {
  LIVE_SANDBOX_STATUSES,
  WORKBENCH_FOLLOW_UP_TEARDOWN_GRACE_MS,
} from "@/lib/constants/workbench";
import {
  SandboxPurpose,
  SandboxTerminationReason,
} from "@/lib/enums/workbench";
import { toSandboxPurpose } from "@/lib/helpers/workbench/to-sandbox-purpose";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentFollowUp,
  assessmentSandbox,
} from "@/server/db/schema";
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

// The freeze workflow kills a work box on submit and cancel, and the follow-up
// close workflow kills a follow-up box once its diff is saved; this is the
// backstop for both. A closed follow-up's box is spared for a grace period so
// the sweep never kills it before the close workflow has captured the diff.
/** Kill every live sandbox whose assessment or follow-up is over. */
export async function terminateEndedSandboxes({
  now,
  database = db,
}: TerminateEndedSandboxesInput): Promise<TerminateEndedSandboxesResult> {
  const closedBefore = new Date(
    now.getTime() - WORKBENCH_FOLLOW_UP_TEARDOWN_GRACE_MS,
  );

  const rows = await database
    .select({
      assessmentId: assessmentSandbox.assessmentId,
      purpose: assessmentSandbox.purpose,
    })
    .from(assessmentSandbox)
    .innerJoin(assessment, eq(assessment.id, assessmentSandbox.assessmentId))
    .leftJoin(
      assessmentFollowUp,
      eq(assessmentFollowUp.assessmentId, assessmentSandbox.assessmentId),
    )
    .where(
      and(
        inArray(assessmentSandbox.status, [...LIVE_SANDBOX_STATUSES]),
        or(
          and(
            eq(assessmentSandbox.purpose, SandboxPurpose.Work),
            inArray(assessment.status, [...ASSESSMENT_TERMINAL_STATUSES]),
          ),
          and(
            eq(assessmentSandbox.purpose, SandboxPurpose.FollowUp),
            inArray(assessmentFollowUp.status, [...CLOSED_FOLLOW_UP_STATUSES]),
            or(
              isNotNull(assessmentFollowUp.finalDiffStorageKey),
              lt(assessmentFollowUp.updatedAt, closedBefore),
            ),
          ),
        ),
      ),
    );

  let terminatedCount = 0;
  for (const row of rows) {
    const purpose = toSandboxPurpose(row.purpose);
    try {
      await terminateSandbox({
        assessmentId: row.assessmentId,
        purpose,
        reason:
          purpose === SandboxPurpose.FollowUp
            ? SandboxTerminationReason.FollowUpClosed
            : SandboxTerminationReason.AssessmentClosed,
        database,
      });
      terminatedCount += 1;
    } catch {
      // Left live for the next tick rather than failing the whole sweep.
    }
  }

  return { terminatedCount };
}
