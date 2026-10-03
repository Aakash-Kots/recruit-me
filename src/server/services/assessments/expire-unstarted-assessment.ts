import { INNGEST_EVENT_ASSESSMENT_FREEZE } from "@/lib/constants/inngest-events";
import {
  AssessmentDeadlineJobDecision,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  AssessmentDeadlineJobEarlyError,
  AssessmentInvalidTransitionError,
  AssessmentNotFoundError,
} from "@/lib/errors/assessments";
import { resolveUnstartedExpiry } from "@/lib/helpers/assessments/resolve-unstarted-expiry";
import { toAssessmentKindFields } from "@/lib/helpers/assessments/to-assessment-kind-fields";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { db, type DbOrTransaction } from "@/server/db/client";
import { findAssessmentById } from "@/server/services/assessments/helpers";
import { transitionAssessment } from "@/server/services/assessments/transition-assessment";
import { inngest } from "@/server/inngest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ExpireUnstartedAssessmentInput = {
  assessmentId: string;
  /** The start-by the job was scheduled for; a row whose date moved is stale. */
  startBy: Date;
  now: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The transition expects the status the row was read in, so a Start or cancel
// that lands in between wins and the job settles. The freeze takes a `ready`
// row's write access back; for an `accepted` row it finds no repository and does
// nothing. A job simulation has no repository, so it skips the freeze.
/** Expire a timed assessment nobody started in its window, reporting what the job decided. */
export async function expireUnstartedAssessment({
  assessmentId,
  startBy,
  now,
  database = db,
}: ExpireUnstartedAssessmentInput): Promise<AssessmentDeadlineJobDecision> {
  const found = await findAssessmentById({ assessmentId, database });
  if (!found) throw new AssessmentNotFoundError();

  const status = toAssessmentStatus(found.status);
  const decision = resolveUnstartedExpiry({
    status,
    format: toAssessmentFormat(found.format),
    rowStartBy: found.startBy,
    eventStartBy: startBy,
    now,
  });
  if (decision === AssessmentDeadlineJobDecision.NotYetDue) {
    throw new AssessmentDeadlineJobEarlyError();
  }
  if (decision !== AssessmentDeadlineJobDecision.Act) return decision;

  // One transaction, so the status and the capture scope's end land together.
  try {
    await database.transaction((transaction) =>
      transitionAssessment({
        assessmentId,
        to: AssessmentStatus.Expired,
        expectedFrom: status,
        milestoneAt: now,
        database: transaction,
      }),
    );
  } catch (error) {
    if (!(error instanceof AssessmentInvalidTransitionError)) throw error;
    return AssessmentDeadlineJobDecision.AlreadySettled;
  }

  if (toAssessmentKindFields(found).kind === AssessmentKind.Simulation) {
    return decision;
  }
  await inngest.send({
    id: `assessment-freeze-${assessmentId}`,
    name: INNGEST_EVENT_ASSESSMENT_FREEZE,
    data: { assessmentId },
  });
  return decision;
}
