import { and, eq } from "drizzle-orm";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import {
  AssessmentFollowUpInvalidTransitionError,
  AssessmentFollowUpNotFoundError,
} from "@/lib/errors/assessment-follow-ups";
import { resolveFollowUpTransition } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-transition";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentFollowUp } from "@/server/db/schema";
import type { AssessmentFollowUp } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TransitionFollowUpInput = {
  followUpId: string;
  to: AssessmentFollowUpStatus;
  expectedFrom: AssessmentFollowUpStatus;
  /** The instant a decision was judged at; defaults to now. */
  milestoneAt?: Date;
  database?: DbOrTransaction;
};

type MilestoneColumn = "startedAt" | "completedAt";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Expired stamps nothing: the due date or the take limit already says when.
const MILESTONE_BY_STATUS: Partial<
  Record<AssessmentFollowUpStatus, MilestoneColumn>
> = {
  [AssessmentFollowUpStatus.InProgress]: "startedAt",
  [AssessmentFollowUpStatus.Completed]: "completedAt",
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Scoped to `status = expectedFrom`, so the check and the write are one atomic
// step and two racing moves cannot both win. Authorization is the caller's job.
/** Move a follow-up to a new status, refusing illegal or already-taken moves. */
export async function transitionFollowUp({
  followUpId,
  to,
  expectedFrom,
  milestoneAt,
  database = db,
}: TransitionFollowUpInput): Promise<AssessmentFollowUp> {
  if (!resolveFollowUpTransition({ from: expectedFrom, to })) {
    throw new AssessmentFollowUpInvalidTransitionError();
  }

  const milestone = MILESTONE_BY_STATUS[to];
  const [updated] = await database
    .update(assessmentFollowUp)
    .set({
      status: to,
      ...(milestone ? { [milestone]: milestoneAt ?? new Date() } : {}),
    })
    .where(
      and(
        eq(assessmentFollowUp.id, followUpId),
        eq(assessmentFollowUp.status, expectedFrom),
      ),
    )
    .returning();

  if (!updated) {
    const [current] = await database
      .select({ id: assessmentFollowUp.id })
      .from(assessmentFollowUp)
      .where(eq(assessmentFollowUp.id, followUpId))
      .limit(1);
    if (!current) throw new AssessmentFollowUpNotFoundError();
    throw new AssessmentFollowUpInvalidTransitionError();
  }

  return updated;
}
