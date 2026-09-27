import {
  AssessmentCollectionReason,
  AssessmentDeadlineJobDecision,
} from "@/lib/enums/assessments";
import {
  AssessmentDeadlineJobEarlyError,
  AssessmentInvalidTransitionError,
  AssessmentNotFoundError,
} from "@/lib/errors/assessments";
import { resolveDeadlineCollection } from "@/lib/helpers/assessments/resolve-deadline-collection";
import { toAssessmentCollectionReason } from "@/lib/helpers/assessments/to-assessment-collection-reason";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { db, type DbOrTransaction } from "@/server/db/client";
import { collectAssessment } from "@/server/services/assessments/collect-assessment";
import { findAssessmentById } from "@/server/services/assessments/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EnforceAssessmentDeadlineInput = {
  assessmentId: string;
  /** The due date the job was scheduled for; a row whose date moved is stale. */
  dueAt: Date;
  now: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The job re-reads the row rather than trusting its event, so a submit, cancel or
// re-issued clock that landed while it slept turns the wake into a no-op. A cancel
// that wins the race against collect is settled, not a failure.
/** Collect a timed assessment whose time is up, reporting what the job decided. */
export async function enforceAssessmentDeadline({
  assessmentId,
  dueAt,
  now,
  database = db,
}: EnforceAssessmentDeadlineInput): Promise<AssessmentDeadlineJobDecision> {
  const found = await findAssessmentById({ assessmentId, database });
  if (!found) throw new AssessmentNotFoundError();

  const decision = resolveDeadlineCollection({
    status: toAssessmentStatus(found.status),
    format: toAssessmentFormat(found.format),
    collectionReason:
      found.collectionReason === null
        ? null
        : toAssessmentCollectionReason(found.collectionReason),
    rowDueAt: found.dueAt,
    eventDueAt: dueAt,
    now,
  });
  if (decision === AssessmentDeadlineJobDecision.NotYetDue) {
    throw new AssessmentDeadlineJobEarlyError();
  }
  if (decision !== AssessmentDeadlineJobDecision.Act) return decision;

  try {
    await collectAssessment({
      assessmentId,
      reason: AssessmentCollectionReason.TimeExpired,
      database,
    });
  } catch (error) {
    if (!(error instanceof AssessmentInvalidTransitionError)) throw error;
    return AssessmentDeadlineJobDecision.AlreadySettled;
  }
  return decision;
}
