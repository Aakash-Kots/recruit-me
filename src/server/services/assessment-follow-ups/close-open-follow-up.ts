import { and, eq, inArray } from "drizzle-orm";
import { OPEN_FOLLOW_UP_STATUSES } from "@/lib/constants/assessment-follow-ups";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { CaptureScopeKind } from "@/lib/enums/capture";
import type { DbOrTransaction } from "@/server/db/client";
import { assessmentFollowUp } from "@/server/db/schema";
import { endCaptureScope } from "@/server/services/capture/end-capture-scope";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CloseOpenFollowUpInput = {
  assessmentId: string;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Both open states may legally move to expired, so one guarded write covers
// either without reading the row first.
/** Close an assessment's follow-up if it is still open, returning whether one was closed. */
export async function closeOpenFollowUp({
  assessmentId,
  database,
}: CloseOpenFollowUpInput): Promise<boolean> {
  const closedAt = new Date();
  const closed = await database
    .update(assessmentFollowUp)
    .set({ status: AssessmentFollowUpStatus.Expired })
    .where(
      and(
        eq(assessmentFollowUp.assessmentId, assessmentId),
        inArray(assessmentFollowUp.status, [...OPEN_FOLLOW_UP_STATUSES]),
      ),
    )
    .returning({ id: assessmentFollowUp.id });

  // A follow-up never started has no scope, and the end is then a no-op.
  await Promise.all(
    closed.map(({ id }) =>
      endCaptureScope({
        subject: { kind: CaptureScopeKind.FollowUp, followUpId: id },
        endedAt: closedAt,
        database,
      }),
    ),
  );
  return closed.length > 0;
}
