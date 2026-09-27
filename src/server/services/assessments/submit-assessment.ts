import { addMilliseconds } from "date-fns";
import { ASSESSMENT_DEADLINE_GRACE_MS } from "@/lib/constants/assessments";
import {
  AssessmentCollectionReason,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  AssessmentDeadlinePassedError,
  AssessmentInvalidTransitionError,
  AssessmentNotFoundError,
} from "@/lib/errors/assessments";
import { isDeadlinePassed } from "@/lib/helpers/assessments/is-deadline-passed";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import type { SubmittedAssessment } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { collectAssessment } from "@/server/services/assessments/collect-assessment";
import { findAssessmentForCandidate } from "@/server/services/assessments/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SubmitAssessmentInput = {
  userId: string;
  assessmentId: string;
  /** Server receipt time of the request; a timed deadline is judged here. */
  requestedAt: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The candidate's gate onto the shared collect path: ownership, the status, and a
// timed deadline are all refused before any GitHub read. A take-home's deadline
// is not enforced. The grace is also when the deadline job fires, so a submit and
// the job never both run past it.
/** Submit the assessment as done, recording its final commit and freezing it. */
export async function submitAssessment({
  userId,
  assessmentId,
  requestedAt,
  database = db,
}: SubmitAssessmentInput): Promise<SubmittedAssessment> {
  const found = await findAssessmentForCandidate({
    userId,
    assessmentId,
    database,
  });
  if (!found) throw new AssessmentNotFoundError();
  if (found.status !== AssessmentStatus.InProgress) {
    throw new AssessmentInvalidTransitionError();
  }

  if (
    toAssessmentFormat(found.format) === AssessmentFormat.Timed &&
    found.dueAt !== null &&
    isDeadlinePassed({
      deadline: addMilliseconds(found.dueAt, ASSESSMENT_DEADLINE_GRACE_MS),
      now: requestedAt,
    })
  ) {
    throw new AssessmentDeadlinePassedError();
  }

  return collectAssessment({
    assessmentId,
    reason: AssessmentCollectionReason.Submitted,
    database,
  });
}
