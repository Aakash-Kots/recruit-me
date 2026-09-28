import { addHours } from "date-fns";
import type { PinnedFollowUp } from "@/lib/types/assessments";
import type { DbOrTransaction } from "@/server/db/client";
import { assessmentFollowUp } from "@/server/db/schema";
import type { AssessmentFollowUp } from "@/server/db/types";
import { findFollowUpByAssessmentId } from "@/server/services/assessment-follow-ups/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OpenFollowUpInput = {
  assessmentId: string;
  pinned: PinnedFollowUp;
  /** The submission instant the window is counted from. */
  openedAt: Date;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Runs inside the submit transition. A second call for the same assessment finds
// the row the first one opened rather than moving its due date.
/** Open the pending follow-up an attempt was issued with, or return null when it has none. */
export async function openFollowUp({
  assessmentId,
  pinned,
  openedAt,
  database,
}: OpenFollowUpInput): Promise<AssessmentFollowUp | null> {
  if (
    pinned.followUpQuestions === null ||
    pinned.followUpWindowHours === null
  ) {
    return null;
  }

  const [inserted] = await database
    .insert(assessmentFollowUp)
    .values({
      assessmentId,
      dueAt: addHours(openedAt, pinned.followUpWindowHours),
    })
    .onConflictDoNothing({ target: assessmentFollowUp.assessmentId })
    .returning();

  return inserted ?? findFollowUpByAssessmentId({ assessmentId, database });
}
