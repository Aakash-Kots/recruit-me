import { and, eq } from "drizzle-orm";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { CaptureScopeKind } from "@/lib/enums/capture";
import {
  AssessmentFollowUpInvalidTransitionError,
  AssessmentFollowUpNotFoundError,
} from "@/lib/errors/assessment-follow-ups";
import { resolveFollowUpTransition } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-transition";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentFollowUp } from "@/server/db/schema";
import type { AssessmentFollowUp } from "@/server/db/types";
import { endCaptureScope } from "@/server/services/capture/end-capture-scope";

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

/** The moves after which the take records no more work, so its capture scope ends. */
const CAPTURE_ENDING_STATUSES: readonly AssessmentFollowUpStatus[] = [
  AssessmentFollowUpStatus.Completed,
  AssessmentFollowUpStatus.Expired,
];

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

  const stampedAt = milestoneAt ?? new Date();
  const milestone = MILESTONE_BY_STATUS[to];
  const [updated] = await database
    .update(assessmentFollowUp)
    .set({
      status: to,
      ...(milestone ? { [milestone]: stampedAt } : {}),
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

  if (CAPTURE_ENDING_STATUSES.includes(to)) {
    await endCaptureScope({
      subject: { kind: CaptureScopeKind.FollowUp, followUpId },
      endedAt: stampedAt,
      database,
    });
  }

  return updated;
}
