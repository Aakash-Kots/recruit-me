import { and, eq } from "drizzle-orm";
import {
  type AssessmentCollectionReason,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { CaptureScopeKind } from "@/lib/enums/capture";
import {
  AssessmentInvalidTransitionError,
  AssessmentNotFoundError,
} from "@/lib/errors/assessments";
import { resolveAssessmentTransition } from "@/lib/helpers/assessments/resolve-assessment-transition";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment } from "@/server/db/schema";
import type { Assessment } from "@/server/db/types";
import { endCaptureScope } from "@/server/services/capture/end-capture-scope";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// Extra columns some transitions set in the same atomic write: dueAt, startBy,
// both disclosure versions and any recording consent (stamped at the milestone
// instant) at accept, the head commit and who collected it at submit,
// provisioningError when a run gives up. Which milestone is stamped follows from
// `to`; only its instant may be passed in.
type TransitionAssessmentInput = {
  assessmentId: string;
  to: AssessmentStatus;
  expectedFrom: AssessmentStatus;
  dueAt?: Date | null;
  startBy?: Date;
  disclosureVersion?: number;
  recordingConsentVersion?: number;
  followUpDisclosureVersion?: number;
  submissionHeadSha?: string;
  collectionReason?: AssessmentCollectionReason;
  provisioningError?: string | null;
  /** The instant a decision was judged at; defaults to now. */
  milestoneAt?: Date;
  database?: DbOrTransaction;
};

type MilestoneColumn =
  | "acceptedAt"
  | "startedAt"
  | "submittedAt"
  | "completedAt"
  | "closedAt";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Which timestamp a move stamps. The three terminal branches all record the same
// closedAt; invited has no milestone of its own beyond the row's invitedAt.
const MILESTONE_BY_STATUS: Partial<Record<AssessmentStatus, MilestoneColumn>> =
  {
    [AssessmentStatus.Accepted]: "acceptedAt",
    [AssessmentStatus.InProgress]: "startedAt",
    [AssessmentStatus.Submitted]: "submittedAt",
    [AssessmentStatus.Completed]: "completedAt",
    [AssessmentStatus.Declined]: "closedAt",
    [AssessmentStatus.Expired]: "closedAt",
    [AssessmentStatus.Cancelled]: "closedAt",
  };

// The moves after which the candidate does no more work in the attempt, so its
// capture scope ends; Completed only follows Submitted, which already ended it.
const CAPTURE_ENDING_STATUSES: readonly AssessmentStatus[] = [
  AssessmentStatus.Submitted,
  AssessmentStatus.Declined,
  AssessmentStatus.Expired,
  AssessmentStatus.Cancelled,
];

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The one gate every lifecycle move passes through. Authorization is the
// caller's job — this service only enforces that the edge is legal and that the
// row is still where the caller last saw it, so two racing transitions cannot
// both win. Scoping the UPDATE to `status = expectedFrom` makes the check and
// the write one atomic step; a zero-row result means someone moved first.
/** Move an assessment to a new status, refusing illegal or already-taken moves. */
export async function transitionAssessment({
  assessmentId,
  to,
  expectedFrom,
  dueAt,
  startBy,
  disclosureVersion,
  recordingConsentVersion,
  followUpDisclosureVersion,
  submissionHeadSha,
  collectionReason,
  provisioningError,
  milestoneAt,
  database = db,
}: TransitionAssessmentInput): Promise<Assessment> {
  if (!resolveAssessmentTransition({ from: expectedFrom, to })) {
    throw new AssessmentInvalidTransitionError();
  }

  const stampedAt = milestoneAt ?? new Date();
  const milestone = MILESTONE_BY_STATUS[to];

  const [updated] = await database
    .update(assessment)
    .set({
      status: to,
      ...(milestone ? { [milestone]: stampedAt } : {}),
      ...(dueAt !== undefined ? { dueAt } : {}),
      ...(startBy !== undefined ? { startBy } : {}),
      ...(disclosureVersion !== undefined ? { disclosureVersion } : {}),
      ...(recordingConsentVersion !== undefined
        ? { recordingConsentVersion, recordingConsentedAt: stampedAt }
        : {}),
      ...(followUpDisclosureVersion !== undefined
        ? { followUpDisclosureVersion }
        : {}),
      ...(submissionHeadSha !== undefined ? { submissionHeadSha } : {}),
      ...(collectionReason !== undefined ? { collectionReason } : {}),
      ...(provisioningError !== undefined ? { provisioningError } : {}),
    })
    .where(
      and(eq(assessment.id, assessmentId), eq(assessment.status, expectedFrom)),
    )
    .returning();

  // Either the id is unknown or the row already left expectedFrom. Distinguish
  // the two only to give the caller the right error, with one extra read that
  // runs solely on the unhappy path.
  if (!updated) {
    const [current] = await database
      .select({ id: assessment.id })
      .from(assessment)
      .where(eq(assessment.id, assessmentId))
      .limit(1);
    if (!current) throw new AssessmentNotFoundError();
    throw new AssessmentInvalidTransitionError();
  }

  if (CAPTURE_ENDING_STATUSES.includes(to)) {
    await endCaptureScope({
      subject: { kind: CaptureScopeKind.Assessment, assessmentId },
      endedAt: stampedAt,
      database,
    });
  }

  return updated;
}
